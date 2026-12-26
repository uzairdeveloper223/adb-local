package dev.uzair.adblocal.ui

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.uzair.adblocal.core.AdbClient
import dev.uzair.adblocal.core.AdbDevice
import dev.uzair.adblocal.core.AdbEnvironment
import dev.uzair.adblocal.core.AdbParsers
import dev.uzair.adblocal.core.CommandHistory
import dev.uzair.adblocal.core.DeviceFacts
import dev.uzair.adblocal.core.LogcatEntry
import dev.uzair.adblocal.core.MdnsKind
import dev.uzair.adblocal.core.MdnsService
import dev.uzair.adblocal.core.PairingInput
import dev.uzair.adblocal.core.PairingProgress
import dev.uzair.adblocal.core.PairingWorkflow
import dev.uzair.adblocal.core.QrParseResult
import dev.uzair.adblocal.core.PairingQr
import dev.uzair.adblocal.core.Snippet
import dev.uzair.adblocal.core.SnippetStore
import dev.uzair.adblocal.remote.NsdDiscovery
import dev.uzair.adblocal.scrcpy.ScrcpySession
import dev.uzair.adblocal.service.AdbSessionService
import dev.uzair.adblocal.service.SessionBus
import java.io.File
import java.io.InputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class AppMode(val label: String) {
  LOCAL("Local"),
  REMOTE("Remote"),
}

enum class AppScreen {
  HOME,
  LOCAL,
  REMOTE,
  WORKSPACE,
  MIRROR,
  SCANNER,
}

enum class WorkspaceTab(val label: String) {
  INFO("Info"),
  SHELL("Shell"),
  LOGCAT("Logcat"),
}

data class BinaryStatus(
  val loading: Boolean = true,
  val ready: Boolean = false,
  val message: String = "Checking bundled adb...",
)

data class PairingUiState(
  val code: String = "",
  val address: String = "",
  val manualConnect: String = "",
  val progress: PairingProgress? = null,
  val running: Boolean = false,
  val pairedWithoutConnect: Boolean = false,
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
  private val appContext = application.applicationContext
  val env = AdbEnvironment(appContext)
  val adb = AdbClient(env)
  private val nsd = NsdDiscovery(appContext)
  private val historyStore = CommandHistory(appContext)
  private val snippetStore = SnippetStore(appContext)

  val discoveredServices = nsd.services

  val workflow =
    PairingWorkflow(
      mdns = { resolveMdnsServices() },
      pair = { hostPort, code -> adb.pair(hostPort, code) },
      connect = { hostPort -> adb.connect(hostPort) },
      devices = { adb.devices() },
    )

  /* --------------------------------------------------------------- shell/ui */

  var screen by mutableStateOf(AppScreen.HOME)
    private set
  var activeMode by mutableStateOf(AppMode.LOCAL)
    private set
  var workspaceTab by mutableStateOf(WorkspaceTab.INFO)
  var binaryStatus by mutableStateOf(BinaryStatus())
    private set
  var devices by mutableStateOf<List<AdbDevice>>(emptyList())
    private set
  var selectedSerial by mutableStateOf<String?>(null)
    private set
  var sessionSerial by mutableStateOf<String?>(null)
    private set
  var pairing by mutableStateOf(PairingUiState())
    private set
  var notice by mutableStateOf<String?>(null)
  var scannerError by mutableStateOf<String?>(null)

  /* ------------------------------------------------------------ workspace */

  var facts by mutableStateOf<DeviceFacts?>(null)
    private set
  var factsLoading by mutableStateOf(false)
    private set
  var actionBusy by mutableStateOf<String?>(null)
    private set
  var screenshot by mutableStateOf<Bitmap?>(null)
    private set
  var screenshotSavedName by mutableStateOf<String?>(null)
    private set

  /* ----------------------------------------------------------------- shell */

  var shellTranscript by mutableStateOf("")
    private set
  var shellRunning by mutableStateOf(false)
    private set
  var shellInput by mutableStateOf("")
  var history by mutableStateOf<List<String>>(emptyList())
    private set
  var snippets by mutableStateOf<List<Snippet>>(emptyList())
    private set

  private val shellLock = Any()
  private val shellBuffer = StringBuilder()
  private var shellProcess: dev.uzair.adblocal.core.RunningProcess? = null
  private var shellJob: Job? = null
  @Volatile private var shellStopRequested = false

  /* ---------------------------------------------------------------- logcat */

  val logcatEntries = mutableStateListOf<LogcatEntry>()
  var logcatRevision by mutableStateOf(0)
    private set
  var logcatRunning by mutableStateOf(false)
    private set
  var logcatLevel by mutableStateOf<Char?>(null)
  var logcatQuery by mutableStateOf("")
  private val logcatChannel = Channel<LogcatEntry>(Channel.UNLIMITED)
  private var logcatProcess: dev.uzair.adblocal.core.RunningProcess? = null
  private var logcatJob: Job? = null
  @Volatile private var logcatStopRequested = false

  /* ---------------------------------------------------------------- mirror */

  var mirrorSession by mutableStateOf<ScrcpySession?>(null)
    private set

  /* -------------------------------------------------------------- internal */

  private var pollJob: Job? = null
  private var pairingJob: Job? = null
  private var refreshing = false

  init {
    history = historyStore.recent()
    snippets = snippetStore.all()
    viewModelScope.launch {
      for (entry in logcatChannel) {
        if (!logcatRunning) continue
        logcatEntries.add(entry)
        if (logcatEntries.size > MAX_LOGCAT_ENTRIES) {
          logcatEntries.removeAt(0)
        }
        logcatRevision += 1
      }
    }
    viewModelScope.launch {
      SessionBus.disconnectRequests.drop(1).collect {
        if (sessionSerial != null) {
          viewModelScope.launch { leaveSession(toHome = true) }
        }
      }
    }
    viewModelScope.launch {
      binaryStatus = BinaryStatus(loading = true)
      val version = adb.version()
      if (!env.binaryPresent || !version.ok) {
        binaryStatus =
          BinaryStatus(
            loading = false,
            ready = false,
            message =
              if (!env.binaryPresent) {
                "The bundled adb binary is missing from this build."
              } else {
                "Bundled adb could not run: ${version.failureText()}"
              },
          )
        return@launch
      }
      val line = version.stdout.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: "adb"
      val server = adb.startServer()
      binaryStatus =
        if (server.ok) {
          BinaryStatus(loading = false, ready = true, message = line)
        } else {
          BinaryStatus(
            loading = false,
            ready = false,
            message = "adb is present, but the private server failed to start: ${server.failureText()}",
          )
        }
    }
  }

  /* ----------------------------------------------------------- navigation */

  fun openLocal() {
    activeMode = AppMode.LOCAL
    pairing = PairingUiState()
    selectedSerial = null
    notice = null
    screen = AppScreen.LOCAL
    nsd.start()
    startPolling()
    viewModelScope.launch {
      ensureServer()
      refreshDevicesNow()
    }
  }

  fun openRemote() {
    activeMode = AppMode.REMOTE
    pairing = PairingUiState()
    selectedSerial = null
    notice = null
    screen = AppScreen.REMOTE
    nsd.start()
    startPolling()
    viewModelScope.launch {
      ensureServer()
      refreshDevicesNow()
    }
  }

  fun goHome() {
    if (screen == AppScreen.WORKSPACE || screen == AppScreen.MIRROR) {
      leaveSession(toHome = true)
      return
    }
    stopPolling()
    nsd.stop()
    selectedSerial = null
    screen = AppScreen.HOME
  }

  fun back() {
    when (screen) {
      AppScreen.SCANNER -> {
        scannerError = null
        screen = AppScreen.REMOTE
      }
      AppScreen.MIRROR -> closeMirror()
      AppScreen.WORKSPACE -> leaveSession(toHome = false)
      AppScreen.LOCAL, AppScreen.REMOTE -> goHome()
      AppScreen.HOME -> Unit
    }
  }

  private suspend fun ensureServer() {
    if (binaryStatus.ready) {
      adb.startServer()
    }
  }

  private fun startPolling() {
    if (pollJob?.isActive == true) return
    pollJob =
      viewModelScope.launch {
        while (isActive) {
          refreshDevicesNow()
          delay(2_500)
        }
      }
  }

  private fun stopPolling() {
    pollJob?.cancel()
    pollJob = null
  }

  private suspend fun refreshDevicesNow() {
    if (refreshing) return
    refreshing = true
    try {
      val listed = adb.devices()
      if (listed.isNotEmpty() || devices.isNotEmpty()) devices = listed
    } finally {
      refreshing = false
    }
  }

  fun refreshDevices() {
    viewModelScope.launch {
      refreshDevicesNow()
      if (devices.isEmpty()) notice = "No devices reported by adb yet."
    }
  }

  /* -------------------------------------------------------------- pairing */

  fun updatePairingCode(value: String) {
    pairing = pairing.copy(code = value.filter { it.isDigit() }.take(6))
  }

  fun updatePairingAddress(value: String) {
    pairing = pairing.copy(address = value.trim(), pairedWithoutConnect = false)
  }

  fun updateManualConnect(value: String) {
    pairing = pairing.copy(manualConnect = value.trim())
  }

  fun selectDiscoveredService(service: MdnsService) {
    val local = activeMode == AppMode.LOCAL
    val address = if (local) "127.0.0.1:${service.port}" else service.address
    if (service.kind == MdnsKind.PAIRING) {
      pairing = pairing.copy(address = address, pairedWithoutConnect = false)
    } else {
      pairing = pairing.copy(manualConnect = address)
    }
  }

  fun clearNotice() {
    notice = null
  }

  fun fillAddressFromService(service: MdnsService) = selectDiscoveredService(service)

  /**
   * Runs the three-step pairing workflow. [serviceName] comes from a scanned
   * QR code; [hostPort] from an address field; if neither is set the form's
   * address field is used.
   */
  fun startPairing(serviceName: String? = null, code: String? = null, hostPort: String? = null) {
    if (pairing.running) return
    val local = activeMode == AppMode.LOCAL
    val rawCode = (code ?: pairing.code).trim()
    val rawAddress = (hostPort ?: pairing.address).trim()
    val address =
      when {
        serviceName != null -> null
        rawAddress.isEmpty() -> null
        local && rawAddress.all { it.isDigit() } -> "127.0.0.1:$rawAddress"
        local && !rawAddress.contains(':') -> rawAddress
        else -> rawAddress
      }
    if (rawCode.isEmpty()) {
      notice = "Enter the pairing code shown on the phone."
      return
    }
    if (serviceName == null && address == null) {
      notice = "Enter the pairing IP:port (or just the port in Local mode) or scan the QR code."
      return
    }
    if (serviceName == null && address != null && AdbParsers.parseHostPort(address) == null) {
      notice = "Enter the address as IP:port, for example 192.168.1.44:37000."
      return
    }
    notice = null
    pairing = pairing.copy(running = true, pairedWithoutConnect = false, progress = null)
    nsd.start()
    pairingJob =
      viewModelScope.launch {
        try {
          val outcome =
            workflow.run(
              PairingInput(
                code = rawCode,
                serviceName = serviceName,
                hostPort = address,
                loopback = local,
              ),
            ) { progress ->
              pairing = pairing.copy(progress = progress)
            }
          if (outcome.connected && outcome.serial != null) {
            pairing = pairing.copy(running = false, pairedWithoutConnect = false)
            onConnected(outcome.serial)
          } else {
            pairing =
              pairing.copy(
                running = false,
                pairedWithoutConnect = outcome.paired,
              )
            // A resolved service may have been typed without the port form; keep the message visible.
            if (!outcome.paired) notice = outcome.message
          }
        } catch (e: kotlinx.coroutines.CancellationException) {
          pairing = pairing.copy(running = false)
          throw e
        } catch (e: Exception) {
          pairing = pairing.copy(running = false)
          notice = "Pairing stopped: ${e.message ?: e.javaClass.simpleName}"
        }
      }
  }

  fun cancelPairing() {
    pairingJob?.cancel()
    pairingJob = null
    pairing = pairing.copy(running = false, progress = null)
  }

  fun connectManual() {
    val local = activeMode == AppMode.LOCAL
    var raw = pairing.manualConnect.trim()
    if (local && raw.all { it.isDigit() } && raw.isNotEmpty()) raw = "127.0.0.1:$raw"
    if (raw.isEmpty()) {
      notice = if (local) "Enter the port shown on the Wireless debugging screen." else "Enter the IP:port shown on the phone's Wireless debugging screen."
      return
    }
    if (AdbParsers.parseHostPort(raw) == null) {
      notice = "Enter the address as IP:port, for example 192.168.1.44:37001."
      return
    }
    if (actionBusy != null) return
    actionBusy = "connect"
    viewModelScope.launch {
      try {
        val result = adb.connect(raw)
        notice = result.message
        if (result.ok) {
          delay(400)
          val listed = adb.devices()
          devices = listed
          val serial = listed.firstOrNull { it.serial == raw }?.serial ?: raw
          if (listed.any { it.serial == raw }) onConnected(serial)
        }
      } finally {
        actionBusy = null
      }
    }
  }

  fun openScanner() {
    scannerError = null
    screen = AppScreen.SCANNER
  }

  fun onQrScanned(text: String) {
    when (val parsed = PairingQr.parse(text)) {
      is QrParseResult.Error -> scannerError = parsed.message
      is QrParseResult.Ok -> {
        scannerError = null
        screen = AppScreen.REMOTE
        pairing =
          pairing.copy(
            code = parsed.value.code,
            address = "",
            pairedWithoutConnect = false,
          )
        startPairing(serviceName = parsed.value.serviceName, code = parsed.value.code)
      }
    }
  }

  fun openDevice(device: AdbDevice) {
    if (!device.usable) {
      notice =
        when (device.state) {
          dev.uzair.adblocal.core.DeviceState.UNAUTHORIZED ->
            "Device unauthorized. Accept the debugging prompt on the phone, then refresh."
          dev.uzair.adblocal.core.DeviceState.OFFLINE ->
            "Device is offline. Reconnect it on the phone and refresh."
          else -> "Device is ${device.rawState}. Wait until it reports device, then refresh."
        }
      return
    }
    onConnected(device.serial)
  }

  private fun onConnected(serial: String) {
    stopPolling()
    nsd.stop()
    selectedSerial = serial
    sessionSerial = serial
    screen = AppScreen.WORKSPACE
    workspaceTab = WorkspaceTab.INFO
    notice = null
    screenshot = null
    screenshotSavedName = null
    resetShell()
    stopLogcat()
    logcatEntries.clear()
    AdbSessionService.start(appContext, serial)
    startPolling()
    loadFacts()
  }

  private fun loadFacts() {
    val serial = selectedSerial ?: return
    facts = null
    factsLoading = true
    viewModelScope.launch {
      val loaded = runCatching { adb.deviceFacts(serial) }.getOrNull()
      if (selectedSerial == serial) {
        facts = loaded
        factsLoading = false
        if (loaded == null) notice = "Could not read device facts. Check that the device is still connected."
      }
    }
  }

  fun refreshFacts() = loadFacts()

  fun leaveSession(toHome: Boolean) {
    val serial = selectedSerial
    stopMirror()
    stopShell()
    stopLogcat()
    AdbSessionService.stop(appContext)
    sessionSerial = null
    selectedSerial = null
    facts = null
    screenshot = null
    screenshotSavedName = null
    viewModelScope.launch {
      if (serial != null) {
        if (activeMode == AppMode.LOCAL) {
          runCatching { adb.killServer() }
        } else {
          runCatching { adb.disconnect(serial) }
        }
      }
      if (toHome) {
        stopPolling()
        nsd.stop()
        screen = AppScreen.HOME
      } else {
        screen = if (activeMode == AppMode.LOCAL) AppScreen.LOCAL else AppScreen.REMOTE
        pairing = PairingUiState()
        nsd.start()
        startPolling()
      }
      refreshDevicesNow()
    }
  }

  /* ---------------------------------------------------------------- shell */

  private fun resetShell() {
    synchronized(shellLock) {
      shellBuffer.clear()
      shellTranscript = ""
    }
    shellInput = ""
    shellRunning = false
  }

  private fun appendShell(text: String) {
    if (text.isEmpty()) return
    synchronized(shellLock) {
      shellBuffer.append(text)
      if (shellBuffer.length > MAX_TRANSCRIPT_CHARS) {
        shellBuffer.delete(0, shellBuffer.length - MAX_TRANSCRIPT_CHARS + 50_000)
      }
      shellTranscript = shellBuffer.toString()
    }
  }

  fun clearShell() {
    if (shellRunning) return
    resetShell()
  }

  fun runShellCommand(command: String) {
    val serial = selectedSerial ?: return
    if (shellRunning) return
    val trimmed = command.trim()
    if (trimmed.isEmpty()) return
    shellInput = ""
    historyStore.record(trimmed)
    history = historyStore.recent()
    appendShell("$ $trimmed\n")
    shellRunning = true
    shellStopRequested = false
    shellJob =
      viewModelScope.launch {
        val process =
          try {
            withContext(Dispatchers.IO) { adb.startProcess(listOf("shell", trimmed), serial = serial) }
          } catch (e: Exception) {
            appendShell("Could not run the command: ${e.message ?: e.javaClass.simpleName}\n")
            shellRunning = false
            return@launch
          }
        shellProcess = process
        val code =
          withContext(Dispatchers.IO) {
            val outThread = thread(isDaemon = true, name = "shell-stdout") { pumpShell(process.stdout) }
            val errThread = thread(isDaemon = true, name = "shell-stderr") { pumpShell(process.stderr) }
            val exit = process.waitFor()
            outThread.join(600)
            errThread.join(600)
            exit
          }
        shellProcess = null
        if (shellStopRequested) {
          appendShell("\n[stopped]\n")
        } else if (code != 0) {
          appendShell("\n[exit $code]\n")
        } else if (shellBuffer.isNotEmpty() && !shellBuffer.endsWith("\n")) {
          appendShell("\n")
        }
        shellRunning = false
      }
  }

  private fun pumpShell(stream: InputStream) {
    try {
      val buffer = ByteArray(4096)
      while (true) {
        val read = stream.read(buffer)
        if (read < 0) break
        appendShell(String(buffer, 0, read, Charsets.UTF_8))
      }
    } catch (_: Exception) {
      // The process ended or was stopped.
    }
  }

  fun stopShell() {
    if (!shellRunning) return
    shellStopRequested = true
    runCatching { shellProcess?.destroy() }
  }

  fun addSnippet(name: String, command: String): Boolean {
    val added = snippetStore.add(name, command) ?: return false
    snippets = snippetStore.all()
    notice = "Snippet \"${added.name}\" saved."
    return true
  }

  fun removeSnippet(snippet: Snippet) {
    if (snippet.builtIn) return
    snippetStore.remove(snippet.id)
    snippets = snippetStore.all()
  }

  /* --------------------------------------------------------------- logcat */

  fun startLogcat() {
    val serial = selectedSerial ?: return
    if (logcatRunning) return
    logcatStopRequested = false
    logcatRunning = true
    logcatJob =
      viewModelScope.launch {
        val process =
          try {
            withContext(Dispatchers.IO) { adb.startLogcatProcess(serial) }
          } catch (e: Exception) {
            logcatRunning = false
            notice = "Could not start logcat: ${e.message ?: e.javaClass.simpleName}"
            return@launch
          }
        logcatProcess = process
        withContext(Dispatchers.IO) {
          try {
            process.stdout.bufferedReader().use { reader ->
              while (true) {
                val line = reader.readLine() ?: break
                val entry = AdbParsers.parseLogcatLine(line) ?: continue
                logcatChannel.trySend(entry)
              }
            }
          } catch (_: Exception) {
            // Stream closed by stopLogcat or device disconnect.
          }
        }
        logcatProcess = null
        if (!logcatStopRequested) {
          logcatRunning = false
          if (selectedSerial == serial) notice = "Logcat ended. The device may have disconnected."
        }
        logcatStopRequested = false
      }
  }

  fun stopLogcat() {
    logcatStopRequested = true
    logcatRunning = false
    runCatching { logcatProcess?.destroy() }
    logcatProcess = null
    logcatJob?.cancel()
    logcatJob = null
  }

  fun clearLogcat() {
    logcatEntries.clear()
  }

  /* ------------------------------------------------------- quick actions */

  fun captureScreenshot() {
    val serial = selectedSerial ?: return
    if (actionBusy != null) return
    actionBusy = "screenshot"
    viewModelScope.launch {
      try {
        val bytes = adb.execOut(serial, "screencap", "-p")
        if (bytes == null || bytes.isEmpty()) {
          notice = "Screenshot failed. Keep the phone unlocked and awake, then try again."
          return@launch
        }
        val bitmap = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }
        if (bitmap == null) {
          notice = "The screenshot data could not be decoded as PNG."
          return@launch
        }
        screenshot = bitmap
        val saved = withContext(Dispatchers.IO) { saveScreenshot(bytes) }
        screenshotSavedName = saved
        notice =
          if (saved != null) "Screenshot saved to Pictures/ADB Local/$saved."
          else "Screenshot captured, but saving it to Pictures failed."
      } finally {
        actionBusy = null
      }
    }
  }

  fun dismissScreenshot() {
    screenshot = null
  }

  private fun saveScreenshot(bytes: ByteArray): String? {
    val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
    val name = "adblocal-$stamp.png"
    val resolver = appContext.contentResolver
    val values =
      ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, name)
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/ADB Local")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      }
    return try {
      val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
      resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return null
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
      name
    } catch (_: Exception) {
      null
    }
  }

  fun installApk(uri: Uri) {
    val serial = selectedSerial ?: return
    if (actionBusy != null) return
    actionBusy = "install"
    notice = "Copying APK and installing..."
    viewModelScope.launch {
      val result =
        withContext(Dispatchers.IO) {
          try {
            val dir = File(appContext.cacheDir, "install").apply { mkdirs() }
            val file = File(dir, "install-${System.currentTimeMillis()}.apk")
            val copied =
              appContext.contentResolver.openInputStream(uri)?.use { input ->
                file.outputStream().use { output -> input.copyTo(output) }
                true
              } ?: false
            if (!copied) {
              "Could not read the selected APK."
            } else {
              val install = adb.install(serial, file.absolutePath)
              file.delete()
              if (install.ok) {
                "APK installed."
              } else {
                "Install failed: ${install.failureText()}"
              }
            }
          } catch (e: Exception) {
            "Install failed: ${e.message ?: e.javaClass.simpleName}"
          }
        }
      notice = result
      actionBusy = null
    }
  }

  fun rebootDevice() {
    val serial = selectedSerial ?: return
    if (actionBusy != null) return
    actionBusy = "reboot"
    notice = null
    viewModelScope.launch {
      try {
        val result = adb.reboot(serial, "system")
        notice =
          if (result.ok) "Reboot requested. The device will leave ADB while it restarts."
          else "Reboot failed: ${result.message}"
      } finally {
        actionBusy = null
      }
    }
  }

  /* --------------------------------------------------------------- mirror */

  fun openMirror() {
    if (activeMode != AppMode.REMOTE || selectedSerial == null) return
    stopShell()
    stopLogcat()
    screen = AppScreen.MIRROR
  }

  fun mirrorSession(): ScrcpySession {
    mirrorSession?.let { return it }
    val serial = selectedSerial ?: error("No device selected")
    val created = ScrcpySession(appContext, adb, serial)
    mirrorSession = created
    return created
  }

  fun closeMirror() {
    stopMirror()
    if (screen == AppScreen.MIRROR) {
      screen = AppScreen.WORKSPACE
    }
  }

  private fun stopMirror() {
    mirrorSession?.close()
    mirrorSession = null
  }

  private suspend fun resolveMdnsServices(): List<MdnsService> {
    val fromNsd = nsd.services.value
    val fromAdb = runCatching { adb.mdnsServices() }.getOrDefault(emptyList())
    return (fromNsd + fromAdb).distinctBy { it.kind to it.address }
  }

  override fun onCleared() {
    stopShell()
    stopLogcat()
    stopMirror()
    nsd.stop()
    super.onCleared()
  }

  companion object {
    private const val MAX_TRANSCRIPT_CHARS = 200_000
    private const val MAX_LOGCAT_ENTRIES = 1_500
  }
}
