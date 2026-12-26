package dev.uzair.adblocal.scrcpy

import android.content.Context
import android.view.Surface
import dev.uzair.adblocal.core.AdbClient
import dev.uzair.adblocal.core.RunningProcess
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.EOFException
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import kotlin.random.Random
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

enum class ScrcpyPhase {
  IDLE,
  STARTING,
  MIRRORING,
  STOPPED,
  FAILED,
}

data class ScrcpyState(
  val phase: ScrcpyPhase = ScrcpyPhase.IDLE,
  val status: String = "Ready to mirror",
  val error: String? = null,
  val deviceName: String? = null,
  val frameWidth: Int = 0,
  val frameHeight: Int = 0,
)

/**
 * One scrcpy session against a remote device, speaking the v5.2 server
 * protocol: push the bundled server, open a reverse (or forward) tunnel,
 * start `app_process`, read the 64-byte device name and codec id, configure
 * an H.264 decoder on the Surface, and write control messages back.
 *
 * Audio forwarding is intentionally off; only H.264 video and input are
 * implemented for this release.
 */
class ScrcpySession(
  context: Context,
  private val adb: AdbClient,
  private val serial: String,
) {
  private val appContext = context.applicationContext
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val _state = MutableStateFlow(ScrcpyState())
  val state: StateFlow<ScrcpyState> = _state.asStateFlow()

  @Volatile private var running = false
  @Volatile private var surface: Surface? = null
  @Volatile private var frameWidth = 0
  @Volatile private var frameHeight = 0
  @Volatile private var controlOut: OutputStream? = null
  @Volatile private var decoder: H264Decoder? = null
  private var job: Job? = null

  private var serverProcess: RunningProcess? = null
  private var serverSocket: ServerSocket? = null
  private var videoSocket: Socket? = null
  private var controlSocket: Socket? = null
  private val controlLock = Any()
  private val logLock = Any()
  private val serverLog = ArrayDeque<String>()
  private var scidHex = ""
  private var socketName = ""
  private var reverseSet = false
  private var forwardSet = false
  private var forwardPort = 0

  fun start(surface: Surface) {
    if (running) return
    running = true
    this.surface = surface
    _state.value = ScrcpyState(phase = ScrcpyPhase.STARTING, status = "Preparing scrcpy-server")
    job =
      scope.launch {
        try {
          runSession()
        } catch (_: CancellationException) {
          // stop() already reset the state; nothing to report.
        } catch (e: Exception) {
          if (running) fail("Mirroring failed: ${e.message ?: e.javaClass.simpleName}")
        } finally {
          if (running) {
            // The stream loop returned without an explicit failure.
            fail("Mirroring ended unexpectedly.")
          }
        }
      }
  }

  fun stop() {
    val wasActive = running || job != null
    running = false
    job?.cancel()
    job = null
    closeResources()
    scheduleTunnelCleanup()
    if (wasActive && _state.value.phase != ScrcpyPhase.FAILED) {
      _state.value = _state.value.copy(phase = ScrcpyPhase.STOPPED, status = "Stopped")
    }
  }

  fun close() {
    stop()
    scope.cancel()
  }

  private suspend fun runSession() {
    val context = currentCoroutineContext()
    _state.value = _state.value.copy(status = "Copying bundled scrcpy-server")
    val assetFile = File(appContext.cacheDir, "scrcpy-server-${ScrcpyProtocol.VERSION}.jar")
    if (!assetFile.isFile || assetFile.length() == 0L) {
      appContext.assets.open("scrcpy-server").use { input ->
        assetFile.outputStream().use { output -> input.copyTo(output) }
      }
    }
    context.ensureActive()
    _state.value = _state.value.copy(status = "Pushing scrcpy-server to $serial")
    val push = adb.push(serial, assetFile.absolutePath, REMOTE_PATH)
    if (!push.ok) {
      fail("Could not copy scrcpy-server to the device: ${push.failureText()}")
      return
    }
    context.ensureActive()

    val scid = Random.nextInt(0, 0x7fffffff)
    scidHex = "%08x".format(scid)
    socketName = "scrcpy_$scidHex"

    var ok = openAndStream(useForward = false)
    if (!ok && running) {
      runCatching { adb.reverseRemove(serial, "localabstract:$socketName") }
      reverseSet = false
      context.ensureActive()
      _state.value = _state.value.copy(status = "Reverse tunnel failed. Trying forward tunnel")
      ok = openAndStream(useForward = true)
    }
    if (!ok && running && _state.value.phase != ScrcpyPhase.FAILED) {
      fail("The device ended the mirroring session.")
    }
  }

  private suspend fun openAndStream(useForward: Boolean): Boolean {
    val context = currentCoroutineContext()
    val video: Socket
    val control: Socket
    if (!useForward) {
      val listening =
        try {
          ServerSocket(0, 2, InetAddress.getByName("127.0.0.1")).apply { soTimeout = ACCEPT_TIMEOUT_MS }
        } catch (e: IOException) {
          addLog("Could not open a local port: ${e.message}")
          return false
        }
      serverSocket = listening
      val port = listening.localPort
      val reverseResult = adb.reverse(serial, "localabstract:$socketName", "tcp:$port")
      if (!reverseResult.ok) {
        addLog("adb reverse failed: ${reverseResult.failureText()}")
        closeResources()
        return false
      }
      reverseSet = true
      context.ensureActive()
      if (!startServer(useForward = false)) return false
      _state.value = _state.value.copy(status = "Waiting for the device video stream")
      video = acceptVideo(listening) ?: return false
      control = acceptControl(listening) ?: return false
      videoSocket = video
      controlSocket = control
    } else {
      val port = findFreePort()
      forwardPort = port
      val forwardResult = adb.forward(serial, "tcp:$port", "localabstract:$socketName")
      if (!forwardResult.ok) {
        addLog("adb forward failed: ${forwardResult.failureText()}")
        return false
      }
      forwardSet = true
      context.ensureActive()
      if (!startServer(useForward = true)) return false
      _state.value = _state.value.copy(status = "Waiting for the device video stream")
      video = connectWithRetry(port) ?: return false
      control = connectWithRetry(port) ?: return false
      videoSocket = video
      controlSocket = control
    }
    return stream(video, control)
  }

  private suspend fun startServer(useForward: Boolean): Boolean {
    val args =
      listOf(
        "shell",
        "CLASSPATH=$REMOTE_PATH",
        "app_process",
        "/",
        "com.genymobile.scrcpy.Server",
        ScrcpyProtocol.VERSION,
        "scid=$scidHex",
        "log_level=info",
        "video=true",
        "audio=false",
        "control=true",
        "video_codec=h264",
        "tunnel_forward=$useForward",
        "send_device_meta=true",
        "send_frame_meta=true",
        "send_stream_meta=true",
        "send_dummy_byte=false",
        "clipboard_autosync=false",
      )
    val process =
      try {
        adb.startProcess(args, serial = serial)
      } catch (e: Exception) {
        addLog("Could not start scrcpy-server: ${e.message}")
        return false
      }
    serverProcess = process
    pumpLogs(process)
    return true
  }

  private fun pumpLogs(process: RunningProcess) {
    fun pump(stream: InputStream) {
      val thread =
        Thread {
          try {
            stream.bufferedReader().use { reader ->
              while (true) {
                val line = reader.readLine() ?: break
                addLog(line)
              }
            }
          } catch (_: IOException) {
            // Process closed.
          }
        }
      thread.isDaemon = true
      thread.name = "scrcpy-server-log"
      thread.start()
    }
    pump(process.stdout)
    pump(process.stderr)
  }

  private fun addLog(line: String) {
    val trimmed = line.trim()
    if (trimmed.isEmpty()) return
    synchronized(logLock) {
      if (serverLog.size >= 20) serverLog.removeFirst()
      serverLog.addLast(trimmed)
    }
  }

  private fun logTail(): String =
    synchronized(logLock) {
      serverLog.filter { it.isNotBlank() }.takeLast(3).joinToString(" | ")
    }

  private fun acceptVideo(listening: ServerSocket): Socket? {
    return try {
      listening.accept().apply { tcpNoDelay = true }
    } catch (e: SocketTimeoutException) {
      if (running) {
        val tail = logTail()
        fail("Mirroring did not start: the device did not open the video stream." + if (tail.isNotEmpty()) " $tail" else "")
      }
      null
    } catch (e: IOException) {
      if (running) addLog("Video accept failed: ${e.message}")
      null
    }
  }

  private fun acceptControl(listening: ServerSocket): Socket? {
    return try {
      listening.accept().apply { tcpNoDelay = true }
    } catch (e: SocketTimeoutException) {
      if (running) {
        val tail = logTail()
        fail("Mirroring did not start: the device did not open the control stream." + if (tail.isNotEmpty()) " $tail" else "")
      }
      null
    } catch (e: IOException) {
      if (running) addLog("Control accept failed: ${e.message}")
      null
    }
  }

  private fun connectWithRetry(port: Int): Socket? {
    val deadline = System.currentTimeMillis() + ACCEPT_TIMEOUT_MS
    while (running && System.currentTimeMillis() < deadline) {
      try {
        val socket = Socket()
        socket.connect(InetSocketAddress("127.0.0.1", port), 500)
        socket.tcpNoDelay = true
        return socket
      } catch (_: IOException) {
        try {
          Thread.sleep(100)
        } catch (_: InterruptedException) {
          Thread.currentThread().interrupt()
          return null
        }
      }
    }
    if (running) {
      val tail = logTail()
      fail("Mirroring did not start: could not reach the scrcpy-server tunnel." + if (tail.isNotEmpty()) " $tail" else "")
    }
    return null
  }

  private fun findFreePort(): Int {
    return ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
  }

  private fun stream(video: Socket, control: Socket): Boolean {
    val input = DataInputStream(BufferedInputStream(video.getInputStream()))
    controlOut = BufferedOutputStream(control.getOutputStream())

    val nameBytes = ByteArray(ScrcpyProtocol.DEVICE_NAME_FIELD_LENGTH)
    input.readFully(nameBytes)
    val deviceName = ScrcpyProtocol.parseDeviceName(nameBytes)
    val codecBytes = ByteArray(4)
    input.readFully(codecBytes)
    val codec = ScrcpyProtocol.parseCodecId(codecBytes)
    if (codec == DISABLED_CODEC) {
      fail("The device disabled the video stream.")
      return false
    }
    if (codec == ERROR_CODEC) {
      val tail = logTail()
      fail("The device rejected the mirroring parameters." + if (tail.isNotEmpty()) " $tail" else "")
      return false
    }
    if (codec != "h264") {
      fail("Unsupported video codec \"$codec\". Only H.264 is supported.")
      return false
    }
    val targetSurface = surface
    if (targetSurface == null) {
      fail("The video surface is not ready.")
      return false
    }
    val h264 = H264Decoder(targetSurface)
    decoder = h264
    _state.value =
      _state.value.copy(
        phase = ScrcpyPhase.MIRRORING,
        status = "Mirroring $serial",
        error = null,
        deviceName = deviceName.ifBlank { null },
        frameWidth = frameWidth,
        frameHeight = frameHeight,
      )
    try {
      while (running) {
        val header = ByteArray(ScrcpyProtocol.HEADER_LENGTH)
        input.readFully(header)
        when (val parsed = ScrcpyProtocol.parseVideoHeader(header)) {
          is ScrcpyProtocol.VideoHeader.Session -> {
            frameWidth = parsed.width
            frameHeight = parsed.height
            h264.setDimensions(parsed.width, parsed.height)
            _state.value =
              _state.value.copy(frameWidth = parsed.width, frameHeight = parsed.height)
          }
          is ScrcpyProtocol.VideoHeader.Media -> {
            val payload = ByteArray(parsed.size)
            input.readFully(payload)
            if (!running) break
            h264.submit(payload, parsed.pts, parsed.config)
          }
        }
      }
      return true
    } catch (e: EOFException) {
      if (running) fail("The device ended the mirroring session.")
      return false
    } catch (e: IOException) {
      if (running) fail("The mirroring stream closed: ${e.message ?: "connection lost"}")
      return false
    } catch (e: Exception) {
      if (running) fail("Decoding failed: ${e.message ?: e.javaClass.simpleName}")
      return false
    } finally {
      if (decoder === h264) {
        h264.release()
        decoder = null
      }
      controlOut = null
    }
  }

  private fun fail(message: String) {
    if (_state.value.phase == ScrcpyPhase.FAILED) return
    running = false
    closeResources()
    scheduleTunnelCleanup()
    _state.value =
      _state.value.copy(phase = ScrcpyPhase.FAILED, status = message, error = message)
  }

  private fun closeResources() {
    controlOut = null
    val srv = serverSocket
    serverSocket = null
    runCatching { srv?.close() }
    val video = videoSocket
    videoSocket = null
    runCatching { video?.close() }
    val control = controlSocket
    controlSocket = null
    runCatching { control?.close() }
    val process = serverProcess
    serverProcess = null
    runCatching { process?.destroy() }
    val dec = decoder
    decoder = null
    runCatching { dec?.release() }
  }

  private fun scheduleTunnelCleanup() {
    val removeReverse = reverseSet
    val removeForward = forwardSet
    val forward = forwardPort
    val name = socketName
    reverseSet = false
    forwardSet = false
    forwardPort = 0
    if (!removeReverse && !removeForward) return
    CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
      withTimeoutOrNull(5_000) {
        if (removeReverse && name.isNotEmpty()) {
          runCatching { adb.reverseRemove(serial, "localabstract:$name") }
        }
        if (removeForward && forward > 0) {
          runCatching { adb.forwardRemove(serial, "tcp:$forward") }
        }
      }
    }
  }

  /* ------------------------------------------------------------- controls */

  private fun send(bytes: ByteArray): Boolean {
    val out = controlOut ?: return false
    return try {
      synchronized(controlLock) {
        out.write(bytes)
        out.flush()
      }
      true
    } catch (_: IOException) {
      false
    }
  }

  fun injectTouch(action: Int, pointerId: Long, x: Int, y: Int, pressure: Float) {
    val width = frameWidth
    val height = frameHeight
    if (width <= 0 || height <= 0) return
    send(
      ScrcpyControls.touch(
        action = action,
        pointerId = pointerId,
        x = x.coerceIn(0, width - 1),
        y = y.coerceIn(0, height - 1),
        screenWidth = width,
        screenHeight = height,
        pressure = pressure,
      ),
    )
  }

  fun injectScroll(x: Int, y: Int, hScroll: Float, vScroll: Float) {
    val width = frameWidth
    val height = frameHeight
    if (width <= 0 || height <= 0) return
    send(
      ScrcpyControls.scroll(
        x = x.coerceIn(0, width - 1),
        y = y.coerceIn(0, height - 1),
        screenWidth = width,
        screenHeight = height,
        hScroll = hScroll.coerceIn(-1f, 1f),
        vScroll = vScroll.coerceIn(-1f, 1f),
      ),
    )
  }

  fun injectKey(keyCode: Int) {
    send(ScrcpyControls.keycode(ScrcpyControls.KEY_ACTION_DOWN, keyCode))
    send(ScrcpyControls.keycode(ScrcpyControls.KEY_ACTION_UP, keyCode))
  }

  fun typeText(text: String) {
    if (text.isEmpty()) return
    send(ScrcpyControls.text(text))
  }

  fun expandNotificationPanel() = send(ScrcpyControls.expandNotificationPanel())

  fun expandSettingsPanel() = send(ScrcpyControls.expandSettingsPanel())

  fun collapsePanels() = send(ScrcpyControls.collapsePanels())

  fun rotateDevice() = send(ScrcpyControls.rotateDevice())

  fun setDisplayPower(on: Boolean) = send(ScrcpyControls.setDisplayPower(on))

  companion object {
    private const val REMOTE_PATH = "/data/local/tmp/scrcpy-server.jar"
    private const val ACCEPT_TIMEOUT_MS = 8_000
    private const val DISABLED_CODEC = "\u0000\u0000\u0000\u0000"
    private const val ERROR_CODEC = "\u0000\u0000\u0000\u0001"
  }
}
