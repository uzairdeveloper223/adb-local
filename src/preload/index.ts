import { IPC } from '@shared/channels'
import type { AdbLocalBridge, ImageFileInfo, LogcatEndedEvent, PairQrExitEvent } from '@shared/ipc'
import type {
  AppSettings,
  CommandResult,
  DeviceProps,
  DiagnosticsReport,
  FastbootInfo,
  FastbootOutcome,
  LogcatEntry,
  MdnsService,
  PairingProgress,
  PairResult,
  Result,
  ScrcpyListKind,
  ScrcpySession,
  ScrcpyState,
  Snapshot,
  TerminalDataEvent,
  TerminalExitEvent,
  UpdateStatus,
} from '@shared/types'
import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'

function invoke<T>(channel: string, payload?: unknown): Promise<Result<T>> {
  return ipcRenderer.invoke(channel, payload) as Promise<Result<T>>
}

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const bridge: AdbLocalBridge = {
  getSnapshot: () => invoke<Snapshot>(IPC.snapshotGet),
  refreshSnapshot: () => invoke<Snapshot>(IPC.snapshotRefresh),

  getSettings: () => invoke<AppSettings>(IPC.settingsGet),
  updateSettings: (patch: Partial<AppSettings>) => invoke<AppSettings>(IPC.settingsUpdate, patch),

  listMdnsServices: () => invoke<MdnsService[]>(IPC.mdnsServices),
  restartAdbServer: () => invoke<null>(IPC.adbRestart),
  connect: (host, port) => invoke<string>(IPC.adbConnect, { host, port }),
  disconnect: (address) =>
    invoke<string>(IPC.adbDisconnect, address === undefined ? undefined : { address }),
  tcpip: (serial, port) =>
    invoke<string>(IPC.adbTcpip, port === undefined ? { serial } : { serial, port }),
  usb: (serial) => invoke<string>(IPC.adbUsb, { serial }),
  reboot: (serial, mode) => invoke<string>(IPC.adbReboot, { serial, mode }),
  getProps: (serial) => invoke<DeviceProps>(IPC.adbProps, { serial }),
  listPackages: (serial) => invoke<string[]>(IPC.adbPackages, { serial }),
  screenshot: (serial) => invoke<string>(IPC.adbScreenshot, { serial }),
  pickApk: () => invoke<string | null>(IPC.adbPickApk),
  installApk: (serial, path) => invoke<string>(IPC.adbInstallApk, { serial, path }),

  pairStart: (input) => invoke<PairResult>(IPC.pairingStart, input),
  pairCancel: () => invoke<null>(IPC.pairingCancel),
  pairQrStart: () => invoke<null>(IPC.pairQrStart),
  pairQrCancel: () => invoke<null>(IPC.pairQrCancel),

  scrcpyLaunch: (serial, state: ScrcpyState) =>
    invoke<ScrcpySession>(IPC.scrcpyLaunch, { serial, state }),
  scrcpyStop: (id) => invoke<null>(IPC.scrcpyStop, { id }),
  scrcpySessions: () => invoke<ScrcpySession[]>(IPC.scrcpySessionsGet),
  scrcpyList: (serial, kind: ScrcpyListKind) => invoke<string[]>(IPC.scrcpyList, { serial, kind }),

  terminalOpen: (serial) =>
    invoke<{ id: string; mode: 'pty' | 'pipe' }>(IPC.terminalOpen, { serial }),
  terminalWrite: (id, data) => invoke<null>(IPC.terminalWrite, { id, data }),
  terminalResize: (id, cols, rows) => invoke<null>(IPC.terminalResize, { id, cols, rows }),
  terminalClose: (id) => invoke<null>(IPC.terminalClose, { id }),
  shellRun: (serial, command, runId) =>
    invoke<CommandResult>(IPC.shellRun, { serial, command, runId }),
  shellRunCancel: (runId) => invoke<null>(IPC.shellRunCancel, { runId }),

  logcatStart: (serial) => invoke<null>(IPC.logcatStart, { serial }),
  logcatStop: () => invoke<null>(IPC.logcatStop),
  logcatExport: (text) => invoke<string | null>(IPC.logcatExport, { text }),

  fastbootInfo: (serial) => invoke<FastbootInfo>(IPC.fastbootInfo, { serial }),
  fastbootReboot: (serial, target) =>
    invoke<FastbootOutcome>(IPC.fastbootReboot, { serial, target }),
  fastbootSetActive: (serial, slot, confirmSerial) =>
    invoke<FastbootOutcome>(IPC.fastbootSetActive, { serial, slot, confirmSerial }),
  fastbootPickImage: () => invoke<ImageFileInfo | null>(IPC.fastbootPickImage),
  fastbootFlash: (input) => invoke<FastbootOutcome>(IPC.fastbootFlash, input),
  fastbootBoot: (serial, imagePath, sha256, confirmSerial) =>
    invoke<FastbootOutcome>(IPC.fastbootBoot, { serial, imagePath, sha256, confirmSerial }),
  fastbootWipe: (serial, confirmSerial) =>
    invoke<FastbootOutcome>(IPC.fastbootWipe, { serial, confirmSerial }),
  fastbootUnlock: (serial, confirmSerial) =>
    invoke<FastbootOutcome>(IPC.fastbootUnlock, { serial, confirmSerial }),
  fastbootLock: (serial, confirmSerial) =>
    invoke<FastbootOutcome>(IPC.fastbootLock, { serial, confirmSerial }),

  diagnosticsRun: () => invoke<DiagnosticsReport>(IPC.diagnosticsRun),
  checkUpdate: () => invoke<UpdateStatus>(IPC.updateCheck),

  onSnapshot: (cb) => subscribe<Snapshot>(IPC.snapshotChanged, cb),
  onPairing: (cb) => subscribe<PairingProgress>(IPC.pairingProgress, cb),
  onPairQrOutput: (cb) => subscribe<string>(IPC.pairQrOutput, cb),
  onPairQrExit: (cb) => subscribe<PairQrExitEvent>(IPC.pairQrExit, cb),
  onScrcpySessions: (cb) => subscribe<ScrcpySession[]>(IPC.scrcpySessionsChanged, cb),
  onTerminalData: (cb) => subscribe<TerminalDataEvent>(IPC.terminalData, cb),
  onTerminalExit: (cb) => subscribe<TerminalExitEvent>(IPC.terminalExit, cb),
  onLogcatEntries: (cb) => subscribe<LogcatEntry[]>(IPC.logcatEntries, cb),
  onLogcatEnded: (cb) => subscribe<LogcatEndedEvent>(IPC.logcatEnded, cb),
}

contextBridge.exposeInMainWorld('adbLocal', bridge)
