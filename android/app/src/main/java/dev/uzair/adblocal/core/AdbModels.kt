package dev.uzair.adblocal.core

enum class DeviceState {
  READY,
  UNAUTHORIZED,
  OFFLINE,
  NO_PERMISSIONS,
  RECOVERY,
  SIDELOAD,
  BOOTLOADER,
  AUTHORIZING,
  CONNECTING,
  UNKNOWN,
}

enum class Transport {
  USB,
  TCP,
  EMULATOR,
  UNKNOWN,
}

data class AdbDevice(
  val serial: String,
  val state: DeviceState,
  val rawState: String,
  val transport: Transport,
  val model: String? = null,
  val product: String? = null,
  val device: String? = null,
  val transportId: String? = null,
) {
  val displayName: String
    get() = model?.replace('_', ' ')?.ifEmpty { null } ?: serial

  /** True for entries printed by `adb devices` that can accept shell commands. */
  val usable: Boolean
    get() = state == DeviceState.READY
}

enum class MdnsKind {
  PAIRING,
  CONNECT,
  OTHER,
}

data class MdnsService(
  val instance: String,
  val serviceType: String,
  val kind: MdnsKind,
  val host: String,
  val port: Int,
) {
  val address: String
    get() = if (host.contains(':')) "[$host]:$port" else "$host:$port"
}

data class BatteryInfo(
  val level: String? = null,
  val status: String? = null,
  val temperatureC: String? = null,
)

data class StorageInfo(
  val totalKb: Long? = null,
  val freeKb: Long? = null,
)

/** The subset of getprop, battery, storage and display values shown on the device card. */
data class DeviceFacts(
  val model: String? = null,
  val manufacturer: String? = null,
  val androidVersion: String? = null,
  val sdk: String? = null,
  val abi: String? = null,
  val soc: String? = null,
  val battery: BatteryInfo = BatteryInfo(),
  val storage: StorageInfo = StorageInfo(),
  val resolution: String? = null,
) {
  val androidLabel: String?
    get() = when {
      androidVersion != null && sdk != null -> "$androidVersion (API $sdk)"
      androidVersion != null -> androidVersion
      sdk != null -> "API $sdk"
      else -> null
    }
}

data class AdbOpResult(
  val ok: Boolean,
  val message: String,
  val raw: String = "",
)

enum class LogLevel(val letter: Char, val label: String) {
  VERBOSE('V', "Verbose"),
  DEBUG('D', "Debug"),
  INFO('I', "Info"),
  WARN('W', "Warn"),
  ERROR('E', "Error"),
  FATAL('F', "Fatal");

  companion object {
    fun fromLetter(letter: Char): LogLevel? = entries.firstOrNull { it.letter == letter }
  }
}

data class LogcatEntry(
  val time: String,
  val pid: String,
  val tid: String,
  val level: Char,
  val tag: String,
  val message: String,
) {
  val raw: String
    get() = if (time.isEmpty()) message else "$time $pid $tid $level $tag: $message"
}

fun StringBuilder.appendShellResult(result: CommandResult) {
  if (result.combined.isNotEmpty()) {
    append(result.combined)
    if (!result.combined.endsWith("\n")) append('\n')
  }
  if (!result.ok) {
    append("[exit ${if (result.timedOut) "timeout" else result.exitCode.toString()}]\n")
  }
}
