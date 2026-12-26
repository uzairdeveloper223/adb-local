import { describe, expect, it } from 'vitest'
import {
  parseAdbConnectOutput,
  parseAdbDevices,
  parseAdbPairOutput,
  parseBattery,
  parseDf,
  parseFastbootDevices,
  parseFastbootVars,
  parseGetprop,
  parseLogcatLine,
  parseMdnsServices,
  parsePackageList,
  parseScrcpyList,
  parseWmSize,
  toDeviceProps,
} from '../../src/shared/parsers'

describe('parseAdbDevices', () => {
  it('parses usb, tcp, unauthorized and no-permission rows', () => {
    const output = `* daemon not running; starting now at tcp:5038
* daemon started successfully
List of devices attached
R58M12ABCDE            device usb:1-1 product:beyond1qlte model:SM_G973U device:beyond1qlte transport_id:3
192.168.1.42:5555      device product:husky model:Pixel_8_Pro device:husky transport_id:4
emulator-5554          device product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64 device:emu64xa transport_id:5
FAKE123                unauthorized usb:1-2 transport_id:6
OFFLINE1               offline transport_id:7
????????????           no permissions (user in plugdev group; are your udev rules wrong?); see [http://developer.android.com/tools/device.html]
RECOVERY1              recovery usb:1-3 product:x model:y device:z transport_id:8
`
    const devices = parseAdbDevices(output)
    expect(devices.map((d) => [d.serial, d.state, d.transport])).toEqual([
      ['R58M12ABCDE', 'device', 'usb'],
      ['192.168.1.42:5555', 'device', 'tcp'],
      ['emulator-5554', 'device', 'emulator'],
      ['FAKE123', 'unauthorized', 'usb'],
      ['OFFLINE1', 'offline', 'unknown'],
      ['????????????', 'no-permissions', 'unknown'],
      ['RECOVERY1', 'recovery', 'usb'],
    ])
    const usb = devices[0]
    expect(usb?.model).toBe('SM_G973U')
    expect(usb?.transportId).toBe('3')
    const wifi = devices[1]
    expect(wifi?.ip).toBe('192.168.1.42')
    expect(wifi?.port).toBe(5555)
    expect(wifi?.model).toBe('Pixel_8_Pro')
  })

  it('returns nothing for an empty list', () => {
    expect(parseAdbDevices('List of devices attached\n\n')).toEqual([])
  })
})

describe('parseMdnsServices', () => {
  it('classifies pairing and connect services', () => {
    const output = `List of discovered mdns services
adb-R58M12ABCD-9wXyZ1 _adb-tls-pairing._tcp 192.168.1.5:37099
adb-R58M12ABCD-9wXyZ1 _adb-tls-connect._tcp 192.168.1.5:41234
adb-R58M12ABCD-9wXyZ1 _adb._tcp 192.168.1.5:5555
`
    const services = parseMdnsServices(output)
    expect(services).toHaveLength(3)
    expect(services[0]).toMatchObject({
      instance: 'adb-R58M12ABCD-9wXyZ1',
      kind: 'pairing',
      address: '192.168.1.5:37099',
      host: '192.168.1.5:37099',
      port: 37099,
    })
    expect(services[1]?.kind).toBe('connect')
    expect(services[2]?.kind).toBe('other')
  })

  it('handles an empty list', () => {
    expect(parseMdnsServices('List of discovered mdns services\n')).toEqual([])
  })
})

describe('fastboot parsers', () => {
  it('parses device rows', () => {
    const output = `List of devices attached
R58M12ABCDE\tfastboot usb:1-1
FAKE999\tno permissions
`
    expect(parseFastbootDevices(output)).toEqual([
      { serial: 'R58M12ABCDE', transport: 'usb' },
      { serial: 'FAKE999', transport: 'unknown', noPermissions: true },
    ])
  })

  it('parses getvar output with and without the bootloader prefix', () => {
    const output = `(bootloader) slot-count:2
(bootloader) current-slot:a
(bootloader) unlocked:yes
(bootloader) product:husky
(bootloader) variant:SM_S928B
(bootloader) secure:yes
finished. total time: 0.031s
`
    expect(parseFastbootVars(output)).toEqual({
      'slot-count': '2',
      'current-slot': 'a',
      unlocked: 'yes',
      product: 'husky',
      variant: 'SM_S928B',
      secure: 'yes',
    })
  })
})

describe('device detail parsers', () => {
  it('parses getprop and maps overview fields', () => {
    const props = parseGetprop(`[ro.product.model]: [Pixel 8 Pro]
[ro.product.manufacturer]: [Google]
[ro.build.version.release]: [15]
[ro.build.version.sdk]: [35]
[ro.product.cpu.abi]: [arm64-v8a]
[ro.soc.manufacturer]: [Google]
[ro.soc.model]: [Tensor G3]
[ro.build.fingerprint]: [google/husky/husky:15/AP4A.250105.002/12345678:user/release-keys]
`)
    expect(toDeviceProps(props)).toMatchObject({
      model: 'Pixel 8 Pro',
      manufacturer: 'Google',
      androidVersion: '15',
      sdk: '35',
      abi: 'arm64-v8a',
      soc: 'Google Tensor G3',
    })
  })

  it('parses battery, storage and resolution', () => {
    expect(
      parseBattery(`Current Battery Service state:
  AC powered: false
  status: 2
  level: 87
  temperature: 295
`),
    ).toEqual({ level: '87', status: 'Charging', temperatureC: '29.5' })
    expect(
      parseDf(`Filesystem      1K-blocks     Used Available Use% Mounted on
/dev/block/dm-5  117048576 23456789  93600000  20% /data`),
    ).toEqual({ totalKb: '117048576', freeKb: '93600000' })
    expect(parseWmSize('Physical size: 1080x2400\nOverride size: 720x1600\n')).toBe('720x1600')
    expect(parseWmSize('Physical size: 1080x2400\n')).toBe('1080x2400')
  })
})

describe('adb result parsers', () => {
  it('reads pairing success and failure', () => {
    expect(
      parseAdbPairOutput('Successfully paired to 192.168.1.5:37099 [guid=adb-R58M-abc]\n'),
    ).toMatchObject({ ok: true, address: '192.168.1.5:37099' })
    expect(parseAdbPairOutput('Failed: Wrong password or connection was dropped.\n')).toEqual({
      ok: false,
      message: 'Wrong password or connection was dropped.',
    })
  })

  it('reads connect success and failure', () => {
    expect(parseAdbConnectOutput('connected to 192.168.1.5:5555')).toMatchObject({ ok: true })
    expect(parseAdbConnectOutput('already connected to 192.168.1.5:5555')).toMatchObject({
      ok: true,
    })
    expect(parseAdbConnectOutput('failed to connect to 192.168.1.5:5555')).toMatchObject({
      ok: false,
    })
  })
})

describe('logcat and list parsers', () => {
  it('parses threadtime lines and keeps unknown lines', () => {
    expect(
      parseLogcatLine('12-25 10:00:01.123  1234  5678 I ActivityManager: Start proc 99', 7),
    ).toEqual({
      id: 7,
      ts: '12-25 10:00:01.123',
      pid: '1234',
      tid: '5678',
      level: 'I',
      tag: 'ActivityManager',
      message: 'Start proc 99',
      raw: '12-25 10:00:01.123  1234  5678 I ActivityManager: Start proc 99',
    })
    expect(parseLogcatLine('--------- beginning of main', 8)).toMatchObject({
      level: '?',
      message: '--------- beginning of main',
    })
  })

  it('parses package lists and scrcpy lists', () => {
    expect(parsePackageList('package:com.android.chrome\npackage:org.mozilla.firefox\n')).toEqual([
      'com.android.chrome',
      'org.mozilla.firefox',
    ])
    expect(
      parseScrcpyList('displays', '--display-id=0    (1080x2400)\n--display-id=2    (1080x2400)\n'),
    ).toEqual(['0', '2'])
    expect(
      parseScrcpyList(
        'apps',
        '  com.example.notes\n* org.mozilla.firefox - Firefox\ncom.android.settings - Settings\n',
      ),
    ).toEqual(['com.example.notes', 'org.mozilla.firefox', 'com.android.settings'])
    expect(
      parseScrcpyList('cameras', ' --camera-id=0    (back, 4080x3072)\n --camera-id=1 (front)\n'),
    ).toEqual(['0', '1'])
    expect(
      parseScrcpyList('camera-sizes', ' --camera-size=4080x3072\n --camera-size=1920x1080\n'),
    ).toEqual(['4080x3072', '1920x1080'])
    expect(
      parseScrcpyList(
        'encoders',
        ' --video-encoder=c2.qti.avc.encoder\n --audio-encoder=c2.android.opus.encoder\n',
      ),
    ).toEqual(['video-encoder=c2.qti.avc.encoder', 'audio-encoder=c2.android.opus.encoder'])
  })
})
