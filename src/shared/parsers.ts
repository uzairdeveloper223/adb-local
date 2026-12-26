import type {
  Device,
  DeviceProps,
  DeviceState,
  FastbootDevice,
  LogcatEntry,
  MdnsService,
  Transport,
} from './types'

const ADB_STATE_PATTERN =
  /^(\S+)\s+(no permissions|device|unauthorized|offline|recovery|sideload|bootloader|authorizing|connecting|host)\b(.*)$/

const IPV4_PORT = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/
const IPV6_PORT = /^\[([0-9A-Fa-f:]+)\]:(\d+)$/

function parseHostPort(value: string): { host: string; port: number } | null {
  const v4 = IPV4_PORT.exec(value)
  if (v4) return { host: v4[1] as string, port: Number(v4[2]) }
  const v6 = IPV6_PORT.exec(value)
  if (v6) return { host: v6[1] as string, port: Number(v6[2]) }
  const idx = value.lastIndexOf(':')
  if (idx > 0) {
    const port = Number(value.slice(idx + 1))
    if (Number.isInteger(port) && port > 0) {
      return { host: value.slice(0, idx), port }
    }
  }
  return null
}

function mapAdbState(raw: string): DeviceState {
  switch (raw) {
    case 'no permissions':
      return 'no-permissions'
    case 'device':
    case 'unauthorized':
    case 'offline':
    case 'recovery':
    case 'sideload':
    case 'bootloader':
    case 'authorizing':
    case 'connecting':
      return raw
    default:
      return 'unknown'
  }
}

function transportOf(serial: string, usb?: string): Transport {
  if (IPV4_PORT.test(serial) || IPV6_PORT.test(serial)) return 'tcp'
  if (serial.startsWith('emulator-')) return 'emulator'
  if (usb) return 'usb'
  return 'unknown'
}

/** Parse `adb devices -l` output. */
export function parseAdbDevices(output: string): Device[] {
  const devices: Device[] = []
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue

    const match = ADB_STATE_PATTERN.exec(line)
    if (!match) {
      const parts = line.split(/\s+/)
      const serial = parts[0]
      if (serial && parts.length >= 2) {
        devices.push({
          serial,
          state: 'unknown',
          rawState: parts[1] as string,
          transport: transportOf(serial),
        })
      }
      continue
    }

    const serial = match[1] as string
    const rawState = match[2] as string
    const rest = (match[3] ?? '').trim()
    const props: Record<string, string> = {}
    for (const field of rest.split(/\s+/)) {
      const idx = field.indexOf(':')
      if (idx > 0) {
        props[field.slice(0, idx)] = field.slice(idx + 1)
      }
    }

    const hostPort = parseHostPort(serial)
    const device: Device = {
      serial,
      state: mapAdbState(rawState),
      rawState,
      transport: transportOf(serial, props.usb),
      ...(props.model ? { model: props.model } : {}),
      ...(props.product ? { product: props.product } : {}),
      ...(props.device ? { device: props.device } : {}),
      ...(props.usb ? { usb: props.usb } : {}),
      ...(props.transport_id ? { transportId: props.transport_id } : {}),
    }
    if (hostPort) {
      device.ip = hostPort.host
      device.port = hostPort.port
      device.transport = 'tcp'
    }
    devices.push(device)
  }
  return devices
}

/** Parse `adb mdns services` output. */
export function parseMdnsServices(output: string): MdnsService[] {
  const services: MdnsService[] = []
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || /^List of discovered/i.test(line)) continue
    const tokens = line.split(/\s+/)
    if (tokens.length < 3) continue
    const address = tokens[tokens.length - 1] as string
    const serviceType = tokens[tokens.length - 2] as string
    const instance = tokens.slice(0, -2).join(' ')
    if (!serviceType.includes('._tcp')) continue
    const hostPort = parseHostPort(address)
    if (!hostPort) continue
    const kind = serviceType.includes('_adb-tls-pairing')
      ? 'pairing'
      : serviceType.includes('_adb-tls-connect')
        ? 'connect'
        : 'other'
    services.push({
      instance,
      serviceType,
      kind,
      address,
      port: hostPort.port,
      host: `${hostPort.host}:${hostPort.port}`,
    })
  }
  return services
}

/** Parse `fastboot devices -l` output. */
export function parseFastbootDevices(output: string): FastbootDevice[] {
  const devices: FastbootDevice[] = []
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || /^List of devices/i.test(line) || line.startsWith('<')) continue
    const tokens = line.split(/\s+/)
    const serial = tokens[0]
    if (!serial || serial.startsWith('*')) continue
    const rest = tokens.slice(1).join(' ')
    const noPermissions = /no permissions/i.test(rest)
    if (!noPermissions && tokens.length >= 2 && !/fastboot/i.test(rest)) continue
    devices.push({
      serial,
      transport:
        /\busb:/i.test(rest) || (tokens[1] === 'fastboot' && !noPermissions) ? 'usb' : 'unknown',
      ...(noPermissions ? { noPermissions: true } : {}),
    })
  }
  return devices
}

/** Parse `fastboot getvar all` output, with or without the `(bootloader)` prefix. */
export function parseFastbootVars(output: string): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const rawLine of output.split(/\r?\n/)) {
    let line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('(bootloader)')) {
      line = line.slice('(bootloader)'.length).trim()
    }
    if (
      /^(Finished\.|OKAY|FAILED|Downloading|Sending|Writing|Erasing|Booting|Rebooting|Setting active slot|INFO)/i.test(
        line,
      )
    ) {
      continue
    }
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim()
    if (!/^[A-Za-z0-9_.-]+$/.test(key)) continue
    if (key === 'all') continue
    vars[key] = value
  }
  return vars
}

/** Parse `adb shell getprop` output into a key/value map. */
export function parseGetprop(output: string): Record<string, string> {
  const props: Record<string, string> = {}
  for (const rawLine of output.split(/\r?\n/)) {
    const match = /^\[([^\]]+)\]:\s*\[(.*)\]\s*$/.exec(rawLine.trim())
    if (match) {
      props[match[1] as string] = match[2] as string
    }
  }
  return props
}

/** Parse `adb shell dumpsys battery` into the subset the app shows. */
export function parseBattery(output: string): {
  level?: string
  status?: string
  temperatureC?: string
} {
  const read = (key: string): string | undefined => {
    const match = new RegExp(`^\\s*${key}:\\s*(.+)$`, 'm').exec(output)
    return match?.[1]?.trim()
  }
  const statusMap: Record<string, string> = {
    '1': 'Unknown',
    '2': 'Charging',
    '3': 'Discharging',
    '4': 'Not charging',
    '5': 'Full',
  }
  const level = read('level')
  const statusCode = read('status')
  const tempRaw = read('temperature')
  const tempNum = tempRaw !== undefined ? Number(tempRaw) : Number.NaN
  return {
    ...(level !== undefined ? { level } : {}),
    ...(statusCode !== undefined ? { status: statusMap[statusCode] ?? statusCode } : {}),
    ...(Number.isFinite(tempNum) ? { temperatureC: String(tempNum / 10) } : {}),
  }
}

/** Parse `adb shell df -k /data` output. Values are in 1K blocks. */
export function parseDf(output: string): { totalKb?: string; freeKb?: string } {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  let target = lines.find((l) => /\s\/data$/.test(l))
  if (!target) {
    target = [...lines].reverse().find((l) => /^\S+\s+\d+\s+\d+\s+\d+\s+\d+%/.test(l))
  }
  if (!target) return {}
  const cols = target.split(/\s+/)
  const total = cols[1]
  const available = cols[3]
  if (!total || !available || !/^\d+$/.test(total) || !/^\d+$/.test(available)) return {}
  return { totalKb: total, freeKb: available }
}

/** Parse `adb shell wm size` output. */
export function parseWmSize(output: string): string | undefined {
  const override = /^Override size:\s*(\S+)/m.exec(output)
  if (override) return override[1]
  const physical = /^Physical size:\s*(\S+)/m.exec(output)
  return physical?.[1]
}

/** Map raw getprop entries to the fields shown on the device overview. */
export function toDeviceProps(props: Record<string, string>): DeviceProps {
  const socModel = props['ro.soc.model']
  const socManufacturer = props['ro.soc.manufacturer']
  const soc =
    socModel && socManufacturer
      ? `${socManufacturer} ${socModel}`
      : (socModel ?? socManufacturer ?? undefined)
  return {
    model: props['ro.product.model'],
    manufacturer: props['ro.product.manufacturer'],
    androidVersion: props['ro.build.version.release'],
    sdk: props['ro.build.version.sdk'],
    abi: props['ro.product.cpu.abi'],
    soc,
    buildFingerprint: props['ro.build.fingerprint'],
  }
}

/** Parse the result of `adb pair host:port code`. */
export function parseAdbPairOutput(output: string): {
  ok: boolean
  message: string
  address?: string
} {
  const success = /Successfully paired to\s+(\S+)/i.exec(output)
  if (success) {
    return { ok: true, message: 'Successfully paired', address: success[1] }
  }
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const failure =
    lines.find((l) => /^Failed:/i.test(l)) ??
    lines.find((l) => /^(error|adb:)/i.test(l)) ??
    lines[lines.length - 1] ??
    'Pairing failed'
  return { ok: false, message: failure.replace(/^Failed:\s*/i, '') }
}

/** Parse the result of `adb connect host:port`. */
export function parseAdbConnectOutput(output: string): { ok: boolean; message: string } {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const connected = lines.find((l) => /^(already )?connected to /i.test(l))
  if (connected) return { ok: true, message: connected }
  const failure =
    lines.find((l) => /^(failed|error|unable|cannot)/i.test(l)) ??
    lines[lines.length - 1] ??
    'Connection failed'
  return { ok: false, message: failure }
}

/** Parse one logcat `threadtime` line. */
export function parseLogcatLine(raw: string, id: number): LogcatEntry | null {
  const line = raw.replace(/\r$/, '')
  if (!line) return null
  const match =
    /^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+(\d+)\s+([VDIWEFSA])\s+(.*?):\s(.*)$/.exec(
      line,
    )
  if (!match) {
    return { id, ts: '', pid: '', tid: '', level: '?', tag: '', message: line, raw: line }
  }
  return {
    id,
    ts: match[1] as string,
    pid: match[2] as string,
    tid: match[3] as string,
    level: match[4] as string,
    tag: match[5] as string,
    message: match[6] as string,
    raw: line,
  }
}

/** Parse `adb shell pm list packages -3` output. */
export function parsePackageList(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('package:'))
    .map((l) => l.slice('package:'.length).trim())
    .filter(Boolean)
}

/** Parse `scrcpy --list-apps`, `--list-displays`, `--list-cameras` and friends into selectable values. */
export function parseScrcpyList(kind: string, output: string): string[] {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (kind === 'apps') {
    return lines
      .map(
        (l) =>
          /^\*\s+([A-Za-z0-9_.]+)/.exec(l)?.[1] ??
          /^([A-Za-z0-9_.]+)\s*-/.exec(l)?.[1] ??
          /^([A-Za-z0-9_.]+)$/.exec(l)?.[1] ??
          '',
      )
      .filter(Boolean)
  }
  if (kind === 'displays') {
    return lines.map((l) => /--display-id=(\d+)/.exec(l)?.[1] ?? '').filter(Boolean)
  }
  if (kind === 'cameras') {
    return lines.map((l) => /--camera-id=(\S+)/.exec(l)?.[1] ?? '').filter(Boolean)
  }
  if (kind === 'camera-sizes') {
    return lines.map((l) => /--camera-size=(\S+)/.exec(l)?.[1] ?? '').filter(Boolean)
  }
  if (kind === 'encoders') {
    return lines
      .map((l) => /--(video|audio)-encoder=(\S+)/.exec(l))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => `${match[1]}-encoder=${match[2]}`)
  }
  return lines
}

/** Parse `adb shell cmd battery reset`? Not needed. Parse `adb shell settings get global device_name`? Not needed. */
export function parseFirstLine(output: string): string {
  return (
    output
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? ''
  )
}
