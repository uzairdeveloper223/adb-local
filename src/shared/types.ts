/** Shared domain types and the IPC result envelope used across processes. */

export type AppErrorCode =
  | 'BINARY_MISSING'
  | 'PROCESS_FAILED'
  | 'PROCESS_TIMEOUT'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'NOT_CONNECTED'
  | 'CONFIRMATION_REQUIRED'
  | 'PAIRING_FAILED'
  | 'CANCELLED'
  | 'UNSUPPORTED'
  | 'INTERNAL'

export type DiagnosticsStatus = 'ok' | 'warn' | 'fail'

export interface DiagnosticsCheck {
  id: string
  label: string
  status: DiagnosticsStatus
  summary: string
  detail?: string
}

export interface DiagnosticsReport {
  generatedAt: string
  version: string
  platform: string
  checks: DiagnosticsCheck[]
}

export interface AppError {
  code: AppErrorCode
  message: string
  detail?: string
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: AppError }

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

export function err(code: AppErrorCode, message: string, detail?: string): Result<never> {
  return { ok: false, error: detail ? { code, message, detail } : { code, message } }
}

export interface CommandResult {
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
  durationMs: number
  timedOut?: boolean
  cancelled?: boolean
  error?: string
}

/* -------------------------------------------------------------- runtime */

export interface BinaryStatus {
  name: 'adb' | 'fastboot' | 'scrcpy' | 'scrcpy-server'
  path: string
  available: boolean
  version?: string
}

export interface RuntimeStatus {
  binaries: BinaryStatus[]
  binDir: string
  binSource: 'env' | 'packaged' | 'dev'
  adbPort: number
  mdnsBackend?: string
  udevRulesPath?: string
}

export interface Snapshot {
  adb: Device[]
  fastboot: FastbootDevice[]
  server: AdbServerStatus
  runtime: RuntimeStatus
}

export interface PairResult {
  paired: boolean
  connected: boolean
  address?: string
  deviceSerial?: string
  message: string
}

/* ------------------------------------------------------------------ adb */

export type DeviceState =
  | 'device'
  | 'unauthorized'
  | 'offline'
  | 'no-permissions'
  | 'recovery'
  | 'sideload'
  | 'bootloader'
  | 'authorizing'
  | 'connecting'
  | 'unknown'

export type Transport = 'usb' | 'tcp' | 'emulator' | 'unknown'

export interface Device {
  serial: string
  state: DeviceState
  rawState: string
  model?: string
  product?: string
  device?: string
  usb?: string
  transportId?: string
  transport: Transport
  ip?: string
  port?: number
}

export interface DeviceProps {
  model?: string
  manufacturer?: string
  androidVersion?: string
  sdk?: string
  abi?: string
  soc?: string
  buildFingerprint?: string
  batteryLevel?: string
  batteryStatus?: string
  batteryTempC?: string
  storageTotalKb?: string
  storageFreeKb?: string
  screenResolution?: string
  [key: string]: string | undefined
}

export type MdnsKind = 'pairing' | 'connect' | 'other'

export interface MdnsService {
  instance: string
  serviceType: string
  kind: MdnsKind
  address: string
  port: number
  host: string
}

export interface AdbServerStatus {
  running: boolean
  port: number
  mdnsBackend?: string
  mdnsAvailable: boolean
}

/* -------------------------------------------------------------- pairing */

export type PairingPhase = 'idle' | 'resolving' | 'pairing' | 'connecting' | 'connected' | 'failed'

export type PairingStepStatus = 'pending' | 'active' | 'done' | 'failed' | 'skipped'

export interface PairingStep {
  id: 'resolve' | 'pair' | 'connect'
  label: string
  status: PairingStepStatus
  detail?: string
}

export interface PairingProgress {
  active: boolean
  phase: PairingPhase
  steps: PairingStep[]
  message: string
  serviceName?: string
  address?: string
  error?: string
}

export type PairingFlow = 'phone-qr' | 'code' | 'pc-qr' | 'address'

/* -------------------------------------------------------------- scrcpy */

export type ScrcpyValue = boolean | string
export type ScrcpyState = Record<string, ScrcpyValue>

export interface ScrcpyPreset {
  id: string
  name: string
  summary: string
  state: ScrcpyState
}

export interface MirrorProfile {
  id: string
  name: string
  state: ScrcpyState
}

export type ScrcpySessionStatus = 'starting' | 'running' | 'stopped' | 'failed'

export interface ScrcpySession {
  id: string
  serial: string
  args: string[]
  command: string
  status: ScrcpySessionStatus
  startedAt: number
  endedAt?: number
  exitCode?: number | null
  log: string[]
  error?: string
}

export type ScrcpyListKind = 'apps' | 'displays' | 'cameras' | 'camera-sizes' | 'encoders'

/* ---------------------------------------------------------------- shell */

export interface Snippet {
  id: string
  name: string
  command: string
  builtin?: boolean
}

export interface TerminalDataEvent {
  id: string
  data: string
}

export interface TerminalExitEvent {
  id: string
  exitCode: number | null
  error?: string
}

/* --------------------------------------------------------------- logcat */

export interface LogcatEntry {
  id: number
  ts: string
  pid: string
  tid: string
  level: string
  tag: string
  message: string
  raw: string
}

/* ------------------------------------------------------------- fastboot */

export interface FastbootDevice {
  serial: string
  transport: Transport
  noPermissions?: boolean
}

export type FastbootAction = 'reboot' | 'set-active' | 'flash' | 'boot' | 'wipe' | 'unlock' | 'lock'

export interface FastbootInfo {
  serial: string
  vars: Record<string, string>
  slot?: string
  unlockState?: string
  product?: string
}

export interface FastbootOutcome {
  message: string
  output: string
  command: string
}

/* ------------------------------------------------------------- settings */

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  downloadDir: string
  adbPort: number
  profiles: MirrorProfile[]
  snippets: Snippet[]
  cameraDeviceId?: string
}

/* -------------------------------------------------------------- updates */

export interface UpdateStatus {
  current: string
  latest?: string
  available: boolean
  url?: string
  notes?: string
  checkedAt: number
  error?: string
}
