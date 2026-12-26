package dev.uzair.adblocal.core

/** Parsed Android Wireless debugging pairing QR payload. */
data class PairingQrPayload(
  val serviceName: String,
  val code: String,
)

sealed interface QrParseResult {
  data class Ok(val value: PairingQrPayload) : QrParseResult

  data class Error(val message: String) : QrParseResult
}

/**
 * Parses the Wi-Fi style QR payload shown by Android's Wireless debugging
 * screen: `WIFI:T:ADB;S:<service-name>;P:<pairing-code>;;`. Fields are
 * separated by unescaped semicolons and may contain backslash escapes.
 * Mirrors `src/shared/pairing-qr.ts` on the desktop.
 */
object PairingQr {
  fun parse(input: String): QrParseResult {
    val text = input.trim()
    if (text.isEmpty()) return QrParseResult.Error("QR payload is empty.")
    if (!text.startsWith("WIFI:")) {
      return QrParseResult.Error("This is not a Wi-Fi style QR payload.")
    }

    val fields = mutableMapOf<String, String>()
    var key = StringBuilder()
    var value = StringBuilder()
    var inValue = false

    fun commit() {
      val normalizedKey = key.toString().trim().uppercase()
      if (inValue && normalizedKey.isNotEmpty()) {
        fields[normalizedKey] = value.toString()
      }
      key = StringBuilder()
      value = StringBuilder()
      inValue = false
    }

    var index = 5
    while (index < text.length) {
      val ch = text[index]
      if (ch == '\\' && index + 1 < text.length) {
        index += 1
        if (inValue) value.append(text[index]) else key.append(text[index])
        index += 1
        continue
      }
      when {
        ch == ';' -> commit()
        ch == ':' && !inValue -> inValue = true
        inValue -> value.append(ch)
        else -> key.append(ch)
      }
      index += 1
    }
    commit()

    val type = fields["T"]
    if (type != null && !type.equals("ADB", ignoreCase = true)) {
      return QrParseResult.Error(
        "This is a regular Wi-Fi network QR code, not an Android wireless debugging pairing code.",
      )
    }
    val serviceName = fields["S"]?.trim().orEmpty()
    val code = fields["P"]?.trim().orEmpty()
    if (serviceName.isEmpty()) {
      return QrParseResult.Error("Pairing QR payload is missing the service name (S).")
    }
    if (code.isEmpty()) {
      return QrParseResult.Error("Pairing QR payload is missing the pairing code (P).")
    }
    return QrParseResult.Ok(PairingQrPayload(serviceName = serviceName, code = code))
  }
}
