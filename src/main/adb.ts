import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  parseAdbConnectOutput,
  parseAdbDevices,
  parseAdbPairOutput,
  parseBattery,
  parseDf,
  parseGetprop,
  parseMdnsServices,
  parsePackageList,
  parseWmSize,
  toDeviceProps,
} from '@shared/parsers'
import type {
  AdbServerStatus,
  CommandResult,
  Device,
  DeviceProps,
  MdnsService,
} from '@shared/types'
import { getBinaryPaths } from './binaries'
import { failureText, runCapture, runCommand } from './process'

export function adbEnv(port: number): NodeJS.ProcessEnv {
  return { ...process.env, ANDROID_ADB_SERVER_PORT: String(port) }
}

export function formatHostPort(host: string, port: number): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]:${port}` : `${host}:${port}`
}

export interface AdbExecOptions {
  timeoutMs?: number
  input?: string
  cwd?: string
  signal?: AbortSignal
}

/** Run the bundled adb on the app's own server port. */
export function adbExec(
  args: string[],
  port: number,
  options: AdbExecOptions = {},
): Promise<CommandResult> {
  return runCommand(getBinaryPaths().adb, args, {
    env: adbEnv(port),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.input !== undefined ? { input: options.input } : {}),
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  })
}

export async function listAdbDevices(port: number, signal?: AbortSignal): Promise<Device[]> {
  const result = await adbExec(['devices', '-l'], port, {
    timeoutMs: 8000,
    ...(signal ? { signal } : {}),
  })
  if (!result.ok && !result.stdout) return []
  return parseAdbDevices(result.stdout)
}

export async function mdnsServices(port: number, signal?: AbortSignal): Promise<MdnsService[]> {
  const result = await adbExec(['mdns', 'services'], port, {
    timeoutMs: 8000,
    ...(signal ? { signal } : {}),
  })
  return result.ok ? parseMdnsServices(result.stdout) : []
}

export async function mdnsCheck(port: number): Promise<string> {
  const result = await adbExec(['mdns', 'check'], port, { timeoutMs: 8000 })
  return `${result.stdout}${result.stderr}`.trim() || failureText(result)
}

export async function serverStatus(port: number): Promise<AdbServerStatus> {
  const result = await adbExec(['server-status'], port, { timeoutMs: 5000 })
  const text = `${result.stdout}\n${result.stderr}`
  const running = result.ok && /^version:/m.test(text)
  const backend = /^mdns_backend:\s*(\S+)/m.exec(text)?.[1]
  const status: AdbServerStatus = {
    running,
    port,
    mdnsAvailable: Boolean(backend),
  }
  if (backend) status.mdnsBackend = backend
  return status
}

export async function startServer(port: number): Promise<CommandResult> {
  return adbExec(['start-server'], port, { timeoutMs: 15_000 })
}

export async function killServer(port: number): Promise<CommandResult> {
  return adbExec(['kill-server'], port, { timeoutMs: 8000 })
}

export async function restartServer(port: number): Promise<CommandResult> {
  await killServer(port)
  return startServer(port)
}

export interface AdbOpResult {
  ok: boolean
  message: string
  raw: CommandResult
}

function summarize(result: CommandResult): string {
  const text = `${result.stdout}\n${result.stderr}`
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('* daemon'))
    .join(' ')
  return text || failureText(result)
}

export async function adbConnect(
  port: number,
  host: string,
  tcpPort: number,
  signal?: AbortSignal,
): Promise<AdbOpResult & { address: string }> {
  const address = formatHostPort(host, tcpPort)
  const raw = await adbExec(['connect', address], port, {
    timeoutMs: 15_000,
    ...(signal ? { signal } : {}),
  })
  const parsed = parseAdbConnectOutput(`${raw.stdout}\n${raw.stderr}`)
  return { ok: raw.ok && parsed.ok, message: parsed.message, raw, address }
}

export async function adbDisconnect(
  port: number,
  address?: string,
): Promise<AdbOpResult & { address?: string }> {
  const raw = await adbExec(address ? ['disconnect', address] : ['disconnect'], port, {
    timeoutMs: 10_000,
  })
  const message = raw.ok ? summarize(raw) || 'Disconnected.' : failureText(raw)
  return { ok: raw.ok, message, raw, ...(address ? { address } : {}) }
}

export async function adbTcpip(port: number, serial: string, tcpPort = 5555): Promise<AdbOpResult> {
  const raw = await adbExec(['-s', serial, 'tcpip', String(tcpPort)], port, { timeoutMs: 15_000 })
  return {
    ok: raw.ok,
    message: raw.ok ? `TCP/IP mode enabled on port ${tcpPort}.` : failureText(raw),
    raw,
  }
}

export async function adbUsb(port: number, serial: string): Promise<AdbOpResult> {
  const raw = await adbExec(['-s', serial, 'usb'], port, { timeoutMs: 15_000 })
  return {
    ok: raw.ok,
    message: raw.ok ? 'Switched the device back to USB.' : failureText(raw),
    raw,
  }
}

export async function adbReboot(
  port: number,
  serial: string,
  mode: '' | 'bootloader' | 'recovery' | 'fastboot' | 'sideload',
): Promise<AdbOpResult> {
  const args = ['-s', serial, 'reboot']
  if (mode) args.push(mode)
  const raw = await adbExec(args, port, { timeoutMs: 15_000 })
  return {
    ok: raw.ok,
    message: raw.ok ? `Reboot requested${mode ? ` (${mode})` : ''}.` : failureText(raw),
    raw,
  }
}

export async function adbPair(
  port: number,
  address: string,
  code: string,
  signal?: AbortSignal,
): Promise<AdbOpResult & { address: string }> {
  const raw = await adbExec(['pair', address, code], port, {
    timeoutMs: 30_000,
    ...(signal ? { signal } : {}),
  })
  const parsed = parseAdbPairOutput(`${raw.stdout}\n${raw.stderr}`)
  return { ok: parsed.ok, message: parsed.message, raw, address }
}

export async function getDeviceProps(port: number, serial: string): Promise<DeviceProps> {
  const run = (args: string[]) =>
    adbExec(['-s', serial, 'shell', ...args], port, { timeoutMs: 12_000 })
  const [propResult, batteryResult, dfResult, wmResult] = await Promise.all([
    run(['getprop']),
    run(['dumpsys', 'battery']),
    run(['df', '-k', '/data']),
    run(['wm', 'size']),
  ])
  const props = toDeviceProps(parseGetprop(propResult.stdout))
  const battery = parseBattery(batteryResult.stdout)
  if (battery.level) props.batteryLevel = battery.level
  if (battery.status) props.batteryStatus = battery.status
  if (battery.temperatureC) props.batteryTempC = battery.temperatureC
  const df = parseDf(dfResult.stdout)
  if (df.totalKb) props.storageTotalKb = df.totalKb
  if (df.freeKb) props.storageFreeKb = df.freeKb
  const resolution = parseWmSize(wmResult.stdout)
  if (resolution) props.screenResolution = resolution
  return props
}

export async function adbInstallApk(
  port: number,
  serial: string,
  apkPath: string,
): Promise<AdbOpResult> {
  const raw = await adbExec(['-s', serial, 'install', '-r', apkPath], port, { timeoutMs: 300_000 })
  const text = `${raw.stdout}\n${raw.stderr}`
  const success = /\bSuccess\b/.test(text)
  const message = success ? 'APK installed.' : failureText(raw)
  return { ok: raw.ok && success, message, raw }
}

export async function listPackages(port: number, serial: string): Promise<string[]> {
  const result = await adbExec(['-s', serial, 'shell', 'pm', 'list', 'packages', '-3'], port, {
    timeoutMs: 15_000,
  })
  return parsePackageList(result.stdout)
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export async function captureScreenshot(
  port: number,
  serial: string,
  downloadDir: string,
): Promise<string> {
  const result = await runCapture(
    getBinaryPaths().adb,
    ['-s', serial, 'exec-out', 'screencap', '-p'],
    { env: adbEnv(port), timeoutMs: 20_000 },
  )
  if (!result.ok) throw new Error(result.error ?? (result.stderr.trim() || 'screencap failed'))
  if (result.stdout.length < 8 || !result.stdout.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Device did not return a PNG image. Unlock the device and try again.')
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safeSerial = serial.replace(/[^A-Za-z0-9_.-]/g, '_')
  const target = join(downloadDir, `adb-local-screenshot-${safeSerial}-${stamp}.png`)
  writeFileSync(target, result.stdout)
  return target
}
