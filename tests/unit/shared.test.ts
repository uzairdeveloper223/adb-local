import { describe, expect, it } from 'vitest'
import { confirmationMatches, describeDestructiveAction } from '../../src/shared/confirm'
import { parseAdbQrPayload } from '../../src/shared/pairing-qr'
import { formatCommand, shellQuote, splitCommandLine } from '../../src/shared/shell-quote'

describe('parseAdbQrPayload', () => {
  it('parses the standard Android pairing payload', () => {
    expect(parseAdbQrPayload('WIFI:T:ADB;S:adb-R58M12ABCD-9wXyZ1;P:482913;;')).toEqual({
      ok: true,
      value: { serviceName: 'adb-R58M12ABCD-9wXyZ1', code: '482913' },
    })
  })

  it('accepts a payload without the trailing double semicolon', () => {
    const result = parseAdbQrPayload('WIFI:T:ADB;S:adb-123-abc;P:000000;')
    expect(result).toMatchObject({ ok: true, value: { code: '000000' } })
  })

  it('honors backslash escapes in values', () => {
    const result = parseAdbQrPayload('WIFI:T:ADB;S:adb\\;name;P:12\\:34;;')
    expect(result).toMatchObject({ ok: true, value: { serviceName: 'adb;name', code: '12:34' } })
  })

  it('rejects regular Wi-Fi QR codes', () => {
    const result = parseAdbQrPayload('WIFI:T:WPA;S:HomeNetwork;P:secret123;;')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/Wi-Fi network QR/)
  })

  it('rejects missing fields and non-Wi-Fi payloads', () => {
    expect(parseAdbQrPayload('').ok).toBe(false)
    expect(parseAdbQrPayload('https://example.com').ok).toBe(false)
    expect(parseAdbQrPayload('WIFI:T:ADB;S:adb-1-abc;;').ok).toBe(false)
    expect(parseAdbQrPayload('WIFI:T:ADB;P:123456;;').ok).toBe(false)
  })
})

describe('shell quoting', () => {
  it('quotes only when needed', () => {
    expect(shellQuote('--video-bit-rate=8M')).toBe('--video-bit-rate=8M')
    expect(shellQuote('192.168.1.5:5555')).toBe('192.168.1.5:5555')
    expect(shellQuote('')).toBe("''")
    expect(shellQuote("Uzair's phone")).toBe("'Uzair'\\''s phone'")
    expect(shellQuote('a b;c')).toBe("'a b;c'")
  })

  it('formats a full command', () => {
    expect(formatCommand('adb', ['-s', 'ABC', 'shell', 'echo', 'hello world'])).toBe(
      "adb -s ABC shell echo 'hello world'",
    )
  })

  it('splits a command line with quotes and escapes', () => {
    expect(splitCommandLine(`adb -s ABC shell "echo hello world" 'a b' c\\ d`)).toEqual([
      'adb',
      '-s',
      'ABC',
      'shell',
      'echo hello world',
      'a b',
      'c d',
    ])
    expect(() => splitCommandLine('echo "unterminated')).toThrow(/Unterminated/)
  })
})

describe('destructive action confirmation', () => {
  it('requires an exact serial match', () => {
    expect(confirmationMatches(' R58M12ABCDE ', 'R58M12ABCDE')).toBe(true)
    expect(confirmationMatches('r58m12abcde', 'R58M12ABCDE')).toBe(false)
    expect(confirmationMatches('', 'R58M12ABCDE')).toBe(false)
  })

  it('marks flash, wipe, unlock, lock, boot and set-active as typed-confirmation actions', () => {
    for (const action of [
      'fastboot:flash',
      'fastboot:wipe',
      'fastboot:unlock',
      'fastboot:lock',
      'fastboot:boot',
      'fastboot:set-active',
    ]) {
      expect(describeDestructiveAction(action).requiresTypedSerial).toBe(true)
    }
    expect(describeDestructiveAction('fastboot:reboot').requiresTypedSerial).toBe(false)
    expect(describeDestructiveAction('unknown').requiresTypedSerial).toBe(false)
  })
})
