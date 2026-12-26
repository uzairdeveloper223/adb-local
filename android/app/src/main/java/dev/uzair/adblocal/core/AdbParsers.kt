package dev.uzair.adblocal.core

/** Parsers for adb's text output. Pure Kotlin so they can be unit-tested on the JVM. */
object AdbParsers {
  private val ADB_STATE =
    Regex("""^(\S+)\s+(no permissions|device|unauthorized|offline|recovery|sideload|bootloader|authorizing|connecting|host)\b(.*)$""")
  private val IPV4_PORT = Regex("""^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$""")
  private val IPV6_PORT = Regex("""^\[([0-9A-Fa-f:]+)]:(\d+)$""")

  private fun stateOf(raw: String): DeviceState =
    when (raw) {
      "device" -> DeviceState.READY
      "unauthorized" -> DeviceState.UNAUTHORIZED
      "offline" -> DeviceState.OFFLINE
      "no permissions" -> DeviceState.NO_PERMISSIONS
      "recovery" -> DeviceState.RECOVERY
      "sideload" -> DeviceState.SIDELOAD
      "bootloader" -> DeviceState.BOOTLOADER
      "authorizing" -> DeviceState.AUTHORIZING
      "connecting" -> DeviceState.CONNECTING
      else -> DeviceState.UNKNOWN
    }

  private fun transportOf(serial: String, usb: String?): Transport =
    when {
      IPV4_PORT.matches(serial) || IPV6_PORT.matches(serial) -> Transport.TCP
      serial.startsWith("emulator-") -> Transport.EMULATOR
      usb != null -> Transport.USB
      else -> Transport.UNKNOWN
    }

  /** Parse `adb devices -l`. */
  fun parseDevices(output: String): List<AdbDevice> {
    val devices = mutableListOf<AdbDevice>()
    for (rawLine in output.lineSequence()) {
      val line = rawLine.trim()
      if (line.isEmpty() || line.startsWith("List of devices") || line.startsWith("*")) continue
      val match = ADB_STATE.matchEntire(line)
      if (match == null) {
        val parts = line.split(Regex("""\s+"""))
        if (parts.size >= 2) {
          devices +=
            AdbDevice(
              serial = parts[0],
              state = DeviceState.UNKNOWN,
              rawState = parts[1],
              transport = transportOf(parts[0], null),
            )
        }
        continue
      }
      val serial = match.groupValues[1]
      val rawState = match.groupValues[2]
      val rest = match.groupValues[3].trim()
      val props = mutableMapOf<String, String>()
      for (field in rest.split(Regex("""\s+"""))) {
        val idx = field.indexOf(':')
        if (idx > 0) props[field.substring(0, idx)] = field.substring(idx + 1)
      }
      devices +=
        AdbDevice(
          serial = serial,
          state = stateOf(rawState),
          rawState = rawState,
          transport = transportOf(serial, props["usb"]),
          model = props["model"],
          product = props["product"],
          device = props["device"],
          transportId = props["transport_id"],
        )
    }
    return devices
  }

  /** Parse `adb mdns services`. */
  fun parseMdnsServices(output: String): List<MdnsService> {
    val services = mutableListOf<MdnsService>()
    for (rawLine in output.lineSequence()) {
      val line = rawLine.trim()
      if (line.isEmpty() || line.startsWith("List of discovered", ignoreCase = true)) continue
      val tokens = line.split(Regex("""\s+"""))
      if (tokens.size < 3) continue
      val address = tokens.last()
      val type = tokens[tokens.size - 2]
      val instance = tokens.dropLast(2).joinToString(" ")
      if (!type.contains("._tcp")) continue
      val hostPort = parseHostPort(address) ?: continue
      val kind =
        when {
          type.contains("_adb-tls-pairing") -> MdnsKind.PAIRING
          type.contains("_adb-tls-connect") -> MdnsKind.CONNECT
          else -> MdnsKind.OTHER
        }
      services += MdnsService(instance, type, kind, hostPort.first, hostPort.second)
    }
    return services
  }

  /** Accepts `host:port`, `[v6]:port` or a bare port-0 host and returns host and port. */
  fun parseHostPort(value: String): Pair<String, Int>? {
    val trimmed = value.trim().removePrefix("adb://").removeSuffix("/")
    IPV4_PORT.matchEntire(trimmed)?.let { match ->
      val port = match.groupValues[2].toIntOrNull() ?: return null
      if (port !in 1..65535) return null
      return match.groupValues[1] to port
    }
    IPV6_PORT.matchEntire(trimmed)?.let { match ->
      val port = match.groupValues[2].toIntOrNull() ?: return null
      if (port !in 1..65535) return null
      return match.groupValues[1] to port
    }
    val idx = trimmed.lastIndexOf(':')
    if (idx > 0) {
      val port = trimmed.substring(idx + 1).toIntOrNull() ?: return null
      if (port !in 1..65535) return null
      val host = trimmed.substring(0, idx)
      if (host.isEmpty() || host.any { it.isWhitespace() }) return null
      return host to port
    }
    return null
  }

  /** Parse `adb shell getprop`. */
  fun parseGetprop(output: String): Map<String, String> {
    val props = mutableMapOf<String, String>()
    val pattern = Regex("""^\[([^]]+)]:\s*\[(.*)]\s*$""")
    for (rawLine in output.lineSequence()) {
      val match = pattern.matchEntire(rawLine.trim()) ?: continue
      props[match.groupValues[1]] = match.groupValues[2]
    }
    return props
  }

  private fun batteryField(output: String, key: String): String? =
    Regex("""^\s*$key:\s*(.+)$""", RegexOption.MULTILINE).find(output)?.groupValues?.get(1)?.trim()

  /** Parse `adb shell dumpsys battery`. */
  fun parseBattery(output: String): BatteryInfo {
    val statusMap =
      mapOf(
        "1" to "Unknown",
        "2" to "Charging",
        "3" to "Discharging",
        "4" to "Not charging",
        "5" to "Full",
      )
    val level = batteryField(output, "level")
    val statusCode = batteryField(output, "status")
    val temp = batteryField(output, "temperature")?.toDoubleOrNull()
    return BatteryInfo(
      level = level,
      status = statusCode?.let { statusMap[it] ?: it },
      temperatureC = temp?.let { formatTemperature(it / 10.0) },
    )
  }

  private fun formatTemperature(value: Double): String =
    if (value % 1.0 == 0.0) "${value.toInt()}" else String.format(java.util.Locale.US, "%.1f", value)

  /** Parse `adb shell df -k /data`; values are 1K blocks. */
  fun parseDf(output: String): StorageInfo {
    val lines = output.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.toList()
    val target =
      lines.firstOrNull { Regex("""\s/data$""").containsMatchIn(it) }
        ?: lines.lastOrNull { Regex("""^\S+\s+\d+\s+\d+\s+\d+\s+\d+%""").containsMatchIn(it) }
        ?: return StorageInfo()
    val cols = target.split(Regex("""\s+"""))
    if (cols.size < 4) return StorageInfo()
    val total = cols[1].toLongOrNull()
    val available = cols[3].toLongOrNull()
    if (total == null || available == null) return StorageInfo()
    return StorageInfo(totalKb = total, freeKb = available)
  }

  /** Parse `adb shell wm size`. */
  fun parseWmSize(output: String): String? {
    Regex("""^Override size:\s*(\S+)""", RegexOption.MULTILINE).find(output)?.let { return it.groupValues[1] }
    return Regex("""^Physical size:\s*(\S+)""", RegexOption.MULTILINE).find(output)?.groupValues?.get(1)
  }

  /** Build the user-facing facts from getprop values and optional command output. */
  fun toDeviceFacts(
    props: Map<String, String>,
    batteryOutput: String = "",
    dfOutput: String = "",
    wmOutput: String = "",
  ): DeviceFacts {
    val socModel = props["ro.soc.model"]
    val socManufacturer = props["ro.soc.manufacturer"]
    val soc =
      if (socModel != null && socManufacturer != null) {
        "$socManufacturer $socModel"
      } else {
        socModel ?: socManufacturer
      }
    return DeviceFacts(
      model = props["ro.product.model"],
      manufacturer = props["ro.product.manufacturer"],
      androidVersion = props["ro.build.version.release"],
      sdk = props["ro.build.version.sdk"],
      abi = props["ro.product.cpu.abi"],
      soc = soc,
      battery = parseBattery(batteryOutput),
      storage = parseDf(dfOutput),
      resolution = parseWmSize(wmOutput),
    )
  }

  /** Parse the result of `adb pair host:port code`. */
  fun parsePairOutput(output: String): AdbOpResult {
    Regex("""Successfully paired to\s+(\S+)""", RegexOption.IGNORE_CASE).find(output)?.let {
      return AdbOpResult(ok = true, message = "Paired with ${it.groupValues[1]}.", raw = output)
    }
    val lines = output.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.toList()
    val failure =
      lines.firstOrNull { it.startsWith("Failed:", ignoreCase = true) }
        ?: lines.firstOrNull { Regex("""^(error|adb:)""", RegexOption.IGNORE_CASE).containsMatchIn(it) }
        ?: lines.lastOrNull()
        ?: "Pairing failed."
    return AdbOpResult(
      ok = false,
      message = failure.replace(Regex("""^Failed:\s*""", RegexOption.IGNORE_CASE), ""),
      raw = output,
    )
  }

  /** Parse the result of `adb connect host:port`. */
  fun parseConnectOutput(output: String): AdbOpResult {
    val lines = output.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.toList()
    val connected = lines.firstOrNull { Regex("""^(already )?connected to """, RegexOption.IGNORE_CASE).containsMatchIn(it) }
    if (connected != null) return AdbOpResult(ok = true, message = connected, raw = output)
    val failure =
      lines.firstOrNull { Regex("""^(failed|error|unable|cannot)""", RegexOption.IGNORE_CASE).containsMatchIn(it) }
        ?: lines.lastOrNull()
        ?: "Connection failed."
    return AdbOpResult(ok = false, message = failure, raw = output)
  }

  /** Parse one `logcat -v threadtime` line; blank lines return null. */
  fun parseLogcatLine(raw: String): LogcatEntry? {
    val line = raw.trimEnd('\r')
    if (line.isEmpty()) return null
    val match =
      Regex("""^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+(\d+)\s+([VDIWEFSA])\s+(.*?):\s(.*)$""")
        .matchEntire(line)
        ?: return LogcatEntry("", "", "", '?', "", line)
    return LogcatEntry(
      time = match.groupValues[1],
      pid = match.groupValues[2],
      tid = match.groupValues[3],
      level = match.groupValues[4].first(),
      tag = match.groupValues[5],
      message = match.groupValues[6],
    )
  }

  /** Parse `adb shell pm list packages -3`. */
  fun parsePackageList(output: String): List<String> =
    output.lineSequence()
      .map { it.trim() }
      .filter { it.startsWith("package:") }
      .map { it.removePrefix("package:").trim() }
      .filter { it.isNotEmpty() }
      .toList()

  /** First non-blank line of output, used for short status summaries. */
  fun firstLine(output: String): String =
    output.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: ""
}
