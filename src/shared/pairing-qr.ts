export interface ParsedQrPayload {
  serviceName: string
  code: string
}

export type QrParseResult =
  | { ok: true; value: ParsedQrPayload }
  | { ok: false; error: string }

/**
 * Parse the QR payload shown by Android's Wireless debugging screen:
 *   WIFI:T:ADB;S:<service-name>;P:<pairing-code>;;
 * Fields are separated by unescaped semicolons and may contain backslash escapes.
 */
export function parseAdbQrPayload(input: string): QrParseResult {
  const text = input.trim()
  if (!text) {
    return { ok: false, error: 'QR payload is empty.' }
  }
  if (!text.startsWith('WIFI:')) {
    return { ok: false, error: 'This is not a Wi-Fi style QR payload.' }
  }

  const fields = new Map<string, string>()
  let key = ''
  let value = ''
  let inValue = false

  const commit = () => {
    const normalizedKey = key.trim().toUpperCase()
    if (inValue && normalizedKey) {
      fields.set(normalizedKey, value)
    }
    key = ''
    value = ''
    inValue = false
  }

  for (let i = 5; i < text.length; i += 1) {
    const ch = text[i] as string
    if (ch === '\\' && i + 1 < text.length) {
      i += 1
      const escaped = text[i] as string
      if (inValue) value += escaped
      else key += escaped
      continue
    }
    if (ch === ';') {
      commit()
      continue
    }
    if (ch === ':' && !inValue) {
      inValue = true
      continue
    }
    if (inValue) value += ch
    else key += ch
  }
  commit()

  const type = fields.get('T')
  if (type && type.toUpperCase() !== 'ADB') {
    return {
      ok: false,
      error:
        'This is a regular Wi-Fi network QR code, not an Android wireless debugging pairing code.',
    }
  }
  const serviceName = fields.get('S')?.trim() ?? ''
  const code = fields.get('P')?.trim() ?? ''
  if (!serviceName) {
    return { ok: false, error: 'Pairing QR payload is missing the service name (S).' }
  }
  if (!code) {
    return { ok: false, error: 'Pairing QR payload is missing the pairing code (P).' }
  }
  return { ok: true, value: { serviceName, code } }
}
