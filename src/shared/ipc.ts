import { z } from 'zod'
import type {
  AppSettings,
  CommandResult,
  DeviceProps,
  DiagnosticsReport,
  FastbootAction,
  FastbootInfo,
  FastbootOutcome,
  LogcatEntry,
  MdnsService,
  MirrorProfile,
  PairingProgress,
  PairResult,
  Result,
  ScrcpyListKind,
  ScrcpySession,
  ScrcpyState,
  Snapshot,
  Snippet,
  TerminalDataEvent,
  TerminalExitEvent,
  UpdateStatus,
} from './types'

export { IPC, type IpcChannel } from './channels'

/* ------------------------------------------------------------- schemas */

const serial = z.string().trim().min(1).max(255)
const hexSha256 = z.string().regex(/^[0-9a-f]{64}$/)
const absolutePath = z.string().min(1).max(4096)

export const scrcpyStateSchema = z.record(
  z.string().max(64),
  z.union([z.boolean(), z.string().max(2048)]),
)

export const profileSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  state: scrcpyStateSchema,
})

export const snippetSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  command: z.string().min(1).max(4096),
  builtin: z.boolean().optional(),
})

export const settingsPatchSchema = z
  .object({
    theme: z.enum(['light', 'dark', 'system']),
    downloadDir: z.string().min(1).max(4096),
    adbPort: z.number().int().min(1).max(65535),
    profiles: z.array(profileSchema).max(100),
    snippets: z.array(snippetSchema).max(200),
    cameraDeviceId: z.string().max(256),
  })
  .partial()

export const pairStartSchema = z
  .object({
    code: z.string().trim().min(1).max(64),
    serviceName: z.string().trim().min(1).max(256).optional(),
    host: z.string().trim().min(1).max(255).optional(),
    port: z.number().int().min(1).max(65535).optional(),
  })
  .refine((v) => v.serviceName !== undefined || (v.host !== undefined && v.port !== undefined), {
    message: 'pairing needs a service name from the QR payload or a host and port',
  })

export const connectSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535),
})

export const disconnectSchema = z
  .object({ address: z.string().trim().min(1).max(255).optional() })
  .optional()

export const tcpipSchema = z.object({
  serial,
  port: z.number().int().min(1).max(65535).optional(),
})

export const rebootSchema = z.object({
  serial,
  mode: z.enum(['', 'bootloader', 'recovery', 'fastboot', 'sideload']),
})

export const apkInstallSchema = z.object({ serial, path: absolutePath })

export const scrcpyLaunchSchema = z.object({ serial, state: scrcpyStateSchema })

export const scrcpyStopSchema = z.object({ id: z.string().min(1).max(64) })

export const scrcpyListSchema = z.object({
  serial,
  kind: z.enum(['apps', 'displays', 'cameras', 'camera-sizes', 'encoders']),
})

export const terminalOpenSchema = z.object({ serial })
export const terminalWriteSchema = z.object({ id: z.string().min(1), data: z.string().max(65536) })
export const terminalResizeSchema = z.object({
  id: z.string().min(1),
  cols: z.number().int().min(2).max(500),
  rows: z.number().int().min(1).max(300),
})
export const terminalIdSchema = z.object({ id: z.string().min(1) })

export const shellRunSchema = z.object({
  serial,
  command: z.string().min(1).max(8192),
  runId: z.string().min(1).max(64),
})
export const shellRunCancelSchema = z.object({ runId: z.string().min(1).max(64) })

export const logcatExportSchema = z.object({ text: z.string().max(50_000_000) })

export const fastbootRebootSchema = z.object({
  serial,
  target: z.enum(['system', 'bootloader', 'recovery']),
})

export const fastbootSetActiveSchema = z.object({
  serial,
  slot: z.enum(['a', 'b']),
  confirmSerial: z.string().max(255),
})

export const fastbootFlashSchema = z.object({
  serial,
  partition: z.string().regex(/^[a-zA-Z0-9_]+$/, 'invalid partition name'),
  imagePath: absolutePath,
  sha256: hexSha256,
  confirmSerial: z.string().max(255),
  slot: z.enum(['a', 'b', 'other']).optional(),
})

export const fastbootBootSchema = z.object({
  serial,
  imagePath: absolutePath,
  sha256: hexSha256,
  confirmSerial: z.string().max(255),
})

export const fastbootTypedSchema = z.object({
  serial,
  confirmSerial: z.string().max(255),
})

/* --------------------------------------------------------------- events */

export interface PairQrExitEvent {
  code: number | null
  error?: string
}

export interface LogcatEndedEvent {
  reason: string
}

export interface ImageFileInfo {
  path: string
  name: string
  size: number
  sha256: string
}

export type ScrcpySessionList = ScrcpySession[]

/* -------------------------------------------------------------- bridge */

export interface AdbLocalBridge {
  getSnapshot(): Promise<Result<Snapshot>>
  refreshSnapshot(): Promise<Result<Snapshot>>

  getSettings(): Promise<Result<AppSettings>>
  updateSettings(patch: Partial<AppSettings>): Promise<Result<AppSettings>>

  listMdnsServices(): Promise<Result<MdnsService[]>>
  restartAdbServer(): Promise<Result<null>>
  connect(host: string, port: number): Promise<Result<string>>
  disconnect(address?: string): Promise<Result<string>>
  tcpip(serial: string, port?: number): Promise<Result<string>>
  usb(serial: string): Promise<Result<string>>
  reboot(
    serial: string,
    mode: '' | 'bootloader' | 'recovery' | 'fastboot' | 'sideload',
  ): Promise<Result<string>>
  getProps(serial: string): Promise<Result<DeviceProps>>
  listPackages(serial: string): Promise<Result<string[]>>
  screenshot(serial: string): Promise<Result<string>>
  pickApk(): Promise<Result<string | null>>
  installApk(serial: string, path: string): Promise<Result<string>>

  pairStart(input: {
    code: string
    serviceName?: string
    host?: string
    port?: number
  }): Promise<Result<PairResult>>
  pairCancel(): Promise<Result<null>>
  pairQrStart(): Promise<Result<null>>
  pairQrCancel(): Promise<Result<null>>

  scrcpyLaunch(serial: string, state: ScrcpyState): Promise<Result<ScrcpySession>>
  scrcpyStop(id: string): Promise<Result<null>>
  scrcpySessions(): Promise<Result<ScrcpySessionList>>
  scrcpyList(serial: string, kind: ScrcpyListKind): Promise<Result<string[]>>

  terminalOpen(serial: string): Promise<Result<{ id: string; mode: 'pty' | 'pipe' }>>
  terminalWrite(id: string, data: string): Promise<Result<null>>
  terminalResize(id: string, cols: number, rows: number): Promise<Result<null>>
  terminalClose(id: string): Promise<Result<null>>
  shellRun(serial: string, command: string, runId: string): Promise<Result<CommandResult>>
  shellRunCancel(runId: string): Promise<Result<null>>

  logcatStart(serial: string): Promise<Result<null>>
  logcatStop(): Promise<Result<null>>
  logcatExport(text: string): Promise<Result<string | null>>

  fastbootInfo(serial: string): Promise<Result<FastbootInfo>>
  fastbootReboot(
    serial: string,
    target: 'system' | 'bootloader' | 'recovery',
  ): Promise<Result<FastbootOutcome>>
  fastbootSetActive(
    serial: string,
    slot: 'a' | 'b',
    confirmSerial: string,
  ): Promise<Result<FastbootOutcome>>
  fastbootPickImage(): Promise<Result<ImageFileInfo | null>>
  fastbootFlash(input: {
    serial: string
    partition: string
    imagePath: string
    sha256: string
    confirmSerial: string
    slot?: 'a' | 'b' | 'other'
  }): Promise<Result<FastbootOutcome>>
  fastbootBoot(
    serial: string,
    imagePath: string,
    sha256: string,
    confirmSerial: string,
  ): Promise<Result<FastbootOutcome>>
  fastbootWipe(serial: string, confirmSerial: string): Promise<Result<FastbootOutcome>>
  fastbootUnlock(serial: string, confirmSerial: string): Promise<Result<FastbootOutcome>>
  fastbootLock(serial: string, confirmSerial: string): Promise<Result<FastbootOutcome>>

  diagnosticsRun(): Promise<Result<DiagnosticsReport>>
  checkUpdate(): Promise<Result<UpdateStatus>>

  onSnapshot(cb: (snapshot: Snapshot) => void): () => void
  onPairing(cb: (progress: PairingProgress) => void): () => void
  onPairQrOutput(cb: (chunk: string) => void): () => void
  onPairQrExit(cb: (event: PairQrExitEvent) => void): () => void
  onScrcpySessions(cb: (sessions: ScrcpySessionList) => void): () => void
  onTerminalData(cb: (event: TerminalDataEvent) => void): () => void
  onTerminalExit(cb: (event: TerminalExitEvent) => void): () => void
  onLogcatEntries(cb: (entries: LogcatEntry[]) => void): () => void
  onLogcatEnded(cb: (event: LogcatEndedEvent) => void): () => void
}

export type FastbootActionName = FastbootAction | string
export type ProfileList = MirrorProfile[]
export type SnippetList = Snippet[]
