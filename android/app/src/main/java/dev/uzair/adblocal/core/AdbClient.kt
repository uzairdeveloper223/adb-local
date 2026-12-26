package dev.uzair.adblocal.core

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext

/**
 * Typed access to the bundled adb binary. Every command is spawned with an
 * argument vector (never through a local shell) and the app's isolated
 * environment. Callers should be on a background dispatcher or call the
 * suspend helpers, which switch to Dispatchers.IO.
 */
class AdbClient(
  val env: AdbEnvironment,
  private val executor: ProcessExecutor = AndroidProcessExecutor(),
) {
  private fun command(args: List<String>, serial: String?): List<String> =
    buildList {
      add(env.adbBinary.absolutePath)
      if (serial != null) {
        add("-s")
        add(serial)
      }
      addAll(args)
    }

  private suspend fun run(
    args: List<String>,
    serial: String? = null,
    timeoutMs: Long = 20_000,
    extraEnv: Map<String, String> = emptyMap(),
  ): CommandResult =
    withContext(Dispatchers.IO) {
      if (!env.binaryPresent) {
        return@withContext CommandResult.failed(
          "The bundled adb binary is missing from this build (${env.adbBinary.absolutePath}).",
        )
      }
      env.ensureDirectories()
      executor.run(command(args, serial), env.environment(extraEnv), timeoutMs)
    }

  suspend fun version(): CommandResult = run(listOf("version"), timeoutMs = 10_000)

  suspend fun startServer(): CommandResult = run(listOf("start-server"), timeoutMs = 25_000)

  suspend fun killServer(): CommandResult = run(listOf("kill-server"), timeoutMs = 10_000)

  suspend fun restartServer(): CommandResult {
    killServer()
    return startServer()
  }

  suspend fun devices(): List<AdbDevice> {
    val result = run(listOf("devices", "-l"), timeoutMs = 15_000)
    return AdbParsers.parseDevices(result.stdout)
  }

  suspend fun mdnsServices(): List<MdnsService> {
    val result = run(listOf("mdns", "services"), timeoutMs = 8_000)
    return AdbParsers.parseMdnsServices(result.stdout)
  }

  suspend fun mdnsCheck(): CommandResult = run(listOf("mdns", "check"), timeoutMs = 8_000)

  suspend fun pair(hostPort: String, code: String): AdbOpResult {
    val result = run(listOf("pair", hostPort, code), timeoutMs = 35_000)
    val parsed = AdbParsers.parsePairOutput(result.combined)
    return when {
      parsed.ok -> parsed.copy(raw = result.combined)
      result.error != null || result.timedOut -> AdbOpResult(false, result.failureText(), result.combined)
      else -> parsed.copy(ok = false, raw = result.combined)
    }
  }

  suspend fun connect(hostPort: String): AdbOpResult {
    val result = run(listOf("connect", hostPort), timeoutMs = 20_000)
    val parsed = AdbParsers.parseConnectOutput(result.combined)
    return if (result.error != null || result.timedOut) {
      AdbOpResult(false, result.failureText(), result.combined)
    } else {
      parsed.copy(raw = result.combined)
    }
  }

  suspend fun disconnect(hostPort: String? = null): AdbOpResult {
    val args = if (hostPort.isNullOrBlank()) listOf("disconnect") else listOf("disconnect", hostPort)
    val result = run(args, timeoutMs = 10_000)
    val message = result.combined.lineSequence().firstOrNull { it.isNotBlank() }?.trim()
    return AdbOpResult(ok = result.ok, message = message ?: result.failureText(), raw = result.combined)
  }

  suspend fun tcpip(serial: String, port: Int = 5555): AdbOpResult {
    val result = run(listOf("tcpip", port.toString()), serial = serial, timeoutMs = 15_000)
    return AdbOpResult(
      ok = result.ok,
      message = if (result.ok) result.combined.ifEmpty { "TCP/IP mode enabled on port $port." } else result.failureText(),
      raw = result.combined,
    )
  }

  suspend fun reboot(serial: String, target: String = "system"): AdbOpResult {
    val args = if (target == "system") listOf("reboot") else listOf("reboot", target)
    val result = run(args, serial = serial, timeoutMs = 15_000)
    return AdbOpResult(
      ok = result.ok,
      message = if (result.ok) "Reboot requested ($target)." else result.failureText(),
      raw = result.combined,
    )
  }

  suspend fun shell(serial: String, command: String, timeoutMs: Long = 30_000): CommandResult =
    run(listOf("shell", command), serial = serial, timeoutMs = timeoutMs)

  suspend fun deviceFacts(serial: String): DeviceFacts = coroutineScope {
    val props = async { shell(serial, "getprop", 15_000) }
    val battery = async { shell(serial, "dumpsys battery", 15_000) }
    val df = async { shell(serial, "df -k /data", 15_000) }
    val wm = async { shell(serial, "wm size", 15_000) }
    val propMap = AdbParsers.parseGetprop(props.await().stdout)
    AdbParsers.toDeviceFacts(
      props = propMap,
      batteryOutput = battery.await().stdout,
      dfOutput = df.await().stdout,
      wmOutput = wm.await().stdout,
    )
  }

  /** Starts a long-running adb invocation (interactive shell, logcat, scrcpy server). */
  fun startProcess(args: List<String>, serial: String? = null, extraEnv: Map<String, String> = emptyMap()): RunningProcess {
    env.ensureDirectories()
    return executor.start(command(args, serial), env.environment(extraEnv))
  }

  fun startShellProcess(serial: String): RunningProcess = startProcess(listOf("shell"), serial = serial)

  fun startLogcatProcess(serial: String, filterSpec: String? = null): RunningProcess {
    val args = buildList {
      add("logcat")
      add("-v")
      add("threadtime")
      if (!filterSpec.isNullOrBlank()) add(filterSpec)
    }
    return startProcess(args, serial = serial)
  }

  suspend fun push(serial: String, localPath: String, remotePath: String): CommandResult =
    run(listOf("push", localPath, remotePath), serial = serial, timeoutMs = 60_000)

  suspend fun install(serial: String, apkPath: String): CommandResult =
    run(listOf("install", "-r", apkPath), serial = serial, timeoutMs = 300_000)

  suspend fun reverse(serial: String, deviceSocket: String, hostPort: String): CommandResult =
    run(listOf("reverse", deviceSocket, hostPort), serial = serial, timeoutMs = 10_000)

  suspend fun reverseRemove(serial: String, deviceSocket: String): CommandResult =
    run(listOf("reverse", "--remove", deviceSocket), serial = serial, timeoutMs = 10_000)

  suspend fun forward(serial: String, hostPort: String, deviceSocket: String): CommandResult =
    run(listOf("forward", hostPort, deviceSocket), serial = serial, timeoutMs = 10_000)

  suspend fun forwardRemove(serial: String, hostPort: String): CommandResult =
    run(listOf("forward", "--remove", hostPort), serial = serial, timeoutMs = 10_000)

  /** Streams raw bytes from `adb exec-out` (used for screenshots in Remote mode). */
  suspend fun execOut(serial: String, vararg remote: String, timeoutMs: Long = 30_000): ByteArray? =
    withContext(Dispatchers.IO) {
      if (!env.binaryPresent) return@withContext null
      env.ensureDirectories()
      val process =
        try {
          val builder = ProcessBuilder(command(listOf("exec-out") + remote, serial))
          builder.environment().putAll(env.environment())
          builder.start()
        } catch (_: Exception) {
          return@withContext null
        }
      // Drain both pipes and wait with a deadline; reading stdout first would
      // block forever on a hung device and ignore the timeout.
      val output = ByteArrayOutputStream()
      val stdout =
        thread(name = "adb-exec-out-stdout", isDaemon = true) {
          try {
            process.inputStream.use { it.copyTo(output) }
          } catch (_: IOException) {
            // The stream closes when the process is killed; callers see the timeout result.
          }
        }
      val stderr =
        thread(name = "adb-exec-out-stderr", isDaemon = true) {
          try {
            process.errorStream.use { it.readBytes() }
          } catch (_: IOException) {
            // Nothing useful to report from a killed process.
          }
        }
      val finished =
        try {
          process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
          Thread.currentThread().interrupt()
          false
        }
      if (!finished) {
        process.destroyForcibly()
        stdout.join(1000)
        stderr.join(1000)
        return@withContext null
      }
      val exitCode = process.exitValue()
      stdout.join(5000)
      stderr.join(1000)
      if (exitCode == 0) output.toByteArray() else null
    }
}
