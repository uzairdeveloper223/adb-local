import { describe, expect, it } from 'vitest'
import {
  buildScrcpyArgs,
  buildScrcpyCommand,
  emitterFlags,
  SCRCPY_LIST_ACTIONS,
  SCRCPY_OPTIONS,
  SCRCPY_PRESETS,
  scrcpyWarnings,
} from '../../src/shared/scrcpy-options'

describe('scrcpy 5.2 option coverage', () => {
  it('maps every documented launch flag (except actions and aliases) to the option model', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const helpFlags = readFileSync(resolve('tests/fixtures/scrcpy-5.2-long-flags.txt'), 'utf8')
      .trim()
      .split('\n')
    // --serial is derived from the selected device; --help/--version are not launch options;
    // --list-* are actions exposed as picker buttons.
    const accounted = new Set([
      '--serial',
      '--help',
      '--version',
      ...SCRCPY_LIST_ACTIONS.map((action) => action.flag),
    ])
    const mapped = new Set(emitterFlags())
    const missing = helpFlags.filter((flag) => !mapped.has(flag) && !accounted.has(flag))
    expect(missing).toEqual([])
    expect(SCRCPY_OPTIONS.length).toBeGreaterThanOrEqual(100)
  })

  it('has unique keys and flags', () => {
    expect(new Set(SCRCPY_OPTIONS.map((o) => o.key)).size).toBe(SCRCPY_OPTIONS.length)
    expect(new Set(SCRCPY_OPTIONS.map((o) => o.flag)).size).toBe(SCRCPY_OPTIONS.length)
  })

  it('builds an empty state into just the device selector', () => {
    expect(buildScrcpyArgs({}, { serial: 'ABC123' })).toEqual(['-s', 'ABC123'])
    expect(buildScrcpyArgs({}, {})).toEqual([])
  })

  it('emits boolean, valued, enum and optional flags', () => {
    const args = buildScrcpyArgs(
      {
        'stay-awake': true,
        'no-audio': true,
        'max-size': '1024',
        'video-codec': 'h265',
        'video-bit-rate': ' 2M ',
        'new-display': '1920x1080/420',
        'record': 'session.mp4',
        'video-source': 'not-a-real-source',
        'window-title': '   ',
      },
      { serial: 'ABC123' },
    )
    expect(args).toEqual([
      '-s',
      'ABC123',
      '--video-codec=h265',
      '--video-bit-rate=2M',
      '--max-size=1024',
      '--no-audio',
      '--new-display=1920x1080/420',
      '--record=session.mp4',
      '--stay-awake',
    ])
  })

  it('supports bare optional flags', () => {
    const args = buildScrcpyArgs({ 'new-display': true, 'pause-on-exit': true, tcpip: true })
    expect(args).toContain('--new-display')
    expect(args).toContain('--pause-on-exit')
    expect(args).toContain('--tcpip')
    expect(args.some((a) => a.includes('='))).toBe(false)
  })

  it('prefers selector flags over the serial', () => {
    expect(buildScrcpyArgs({ 'select-tcpip': true }, { serial: 'ABC' })).toEqual(['--select-tcpip'])
    expect(buildScrcpyArgs({ 'select-usb': true, 'select-tcpip': true }, { serial: 'ABC' })).toEqual([
      '--select-usb',
    ])
  })

  it('produces a safely quoted preview with single-arg equals form', () => {
    const cmd = buildScrcpyCommand(
      { 'window-title': "Uzair's phone", 'video-bit-rate': '8M' },
      { serial: '192.168.1.5:5555' },
    )
    expect(cmd).toBe(
      "scrcpy -s 192.168.1.5:5555 --video-bit-rate=8M '--window-title=Uzair'\\''s phone'",
    )
  })

  it('every preset builds a valid argument list containing only known options', () => {
    for (const preset of SCRCPY_PRESETS) {
      const args = buildScrcpyArgs(preset.state, { serial: 'SERIAL' })
      expect(args[0]).toBe('-s')
      expect(args[1]).toBe('SERIAL')
      for (const arg of args.slice(2)) {
        const flag = arg.split('=')[0] as string
        expect(emitterFlags()).toContain(flag)
      }
    }
  })

  it('warns about option combinations scrcpy ignores', () => {
    expect(scrcpyWarnings({ 'select-usb': true, 'select-tcpip': true })).toHaveLength(1)
    const warnings = scrcpyWarnings({
      'camera-torch': true,
      'flex-display': true,
      'audio-dup': true,
      'vd-name': 'work',
      'record-format': 'mkv',
    })
    expect(warnings.length).toBeGreaterThanOrEqual(5)
    expect(scrcpyWarnings({ 'video-source': 'camera', 'camera-torch': true })).toEqual([])
    expect(scrcpyWarnings({ 'new-display': true, 'flex-display': true })).toEqual([])
  })
})
