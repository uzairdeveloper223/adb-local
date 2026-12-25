import type { LogcatEndedEvent, PairQrExitEvent } from '@shared/ipc'
import type {
  AppSettings,
  LogcatEntry,
  PairingProgress,
  Result,
  ScrcpySession,
  Snapshot,
} from '@shared/types'
import { create } from 'zustand'
import { applyTheme } from './theme'

export type ViewId = 'device' | 'connect' | 'mirror' | 'shell' | 'logcat' | 'fastboot' | 'settings'

export interface Note {
  id: number
  kind: 'ok' | 'error' | 'info'
  text: string
  detail?: string
}

export interface LastStatus {
  kind: 'ok' | 'error' | 'info'
  text: string
}

const MAX_LOGCAT = 5000
let noteCounter = 0
let initialized = false

export interface AppState {
  ready: boolean
  snapshot: Snapshot | null
  settings: AppSettings | null
  sessions: ScrcpySession[]
  pairing: PairingProgress | null
  pairQrOutput: string
  pairQrExit: PairQrExitEvent | null
  logcat: LogcatEntry[]
  logcatActive: boolean
  logcatEnded: string | null
  view: ViewId
  selectedSerial: string | null
  lastStatus: LastStatus | null
  notes: Note[]

  setView: (view: ViewId) => void
  selectDevice: (serial: string, view?: ViewId) => void
  setLogcatActive: (active: boolean, ended?: string | null) => void
  clearLogcat: () => void
  setLastStatus: (status: LastStatus) => void
  notify: (kind: Note['kind'], text: string, detail?: string) => void
  dismissNote: (id: number) => void
  updateSettings: (patch: Partial<AppSettings>) => Promise<Result<AppSettings>>
  refresh: () => Promise<void>
  /** Unwrap a bridge Result: returns value or null (shows error note). */
  unwrap: <T>(result: Result<T>, okText?: string, errorText?: string) => T | null
  resetPairQr: () => void
}

export function bridge() {
  return window.adbLocal
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  snapshot: null,
  settings: null,
  sessions: [],
  pairing: null,
  pairQrOutput: '',
  pairQrExit: null,
  logcat: [],
  logcatActive: false,
  logcatEnded: null,
  view: 'device',
  selectedSerial: null,
  lastStatus: null,
  notes: [],

  setView: (view) => set({ view }),

  selectDevice: (serial, view) =>
    set((state) => ({
      selectedSerial: serial,
      view: view ?? (state.view === 'fastboot' ? 'fastboot' : 'device'),
    })),

  setLogcatActive: (active, ended) =>
    set((_state) => {
      if (ended === undefined) return { logcatActive: active }
      if (ended === null) return { logcatActive: active, logcatEnded: null, logcat: [] }
      return { logcatActive: active, logcatEnded: ended }
    }),

  clearLogcat: () => set({ logcat: [] }),

  setLastStatus: (lastStatus) => set({ lastStatus }),

  notify: (kind, text, detail) => {
    const id = ++noteCounter
    set((state) => ({
      notes: [...state.notes.slice(-4), { id, kind, text, ...(detail ? { detail } : {}) }],
      lastStatus: { kind, text },
    }))
    const ttl = kind === 'error' ? 10000 : 6000
    setTimeout(() => get().dismissNote(id), ttl)
  },

  dismissNote: (id) => set((state) => ({ notes: state.notes.filter((note) => note.id !== id) })),

  updateSettings: async (patch) => {
    const result = await bridge().updateSettings(patch)
    if (result.ok) {
      set({ settings: result.value })
      applyTheme(result.value.theme)
    } else {
      get().notify('error', result.error.message, result.error.detail)
    }
    return result
  },

  refresh: async () => {
    const result = await bridge().refreshSnapshot()
    if (result.ok) set({ snapshot: result.value })
    else get().notify('error', result.error.message, result.error.detail)
  },

  unwrap: (result, okText, errorText) => {
    if (result.ok) {
      if (okText) get().notify('ok', okText)
      return result.value
    }
    get().notify(
      'error',
      errorText ? `${errorText}: ${result.error.message}` : result.error.message,
      result.error.detail,
    )
    return null
  },

  resetPairQr: () => set({ pairQrOutput: '', pairQrExit: null }),
}))

/** Load initial state and subscribe to main-process events. Idempotent. */
export async function initApp(): Promise<void> {
  if (initialized) return
  initialized = true
  const api = bridge()

  api.onSnapshot((snapshot) => useApp.setState({ snapshot }))
  api.onScrcpySessions((sessions) => useApp.setState({ sessions }))
  api.onPairing((pairing) => useApp.setState({ pairing }))
  api.onPairQrOutput((chunk) =>
    useApp.setState((state) => ({ pairQrOutput: `${state.pairQrOutput}${chunk}`.slice(-20000) })),
  )
  api.onPairQrExit((event) => {
    useApp.setState({ pairQrExit: event })
    if (event.code === 0) {
      useApp.getState().notify('ok', 'Pairing QR session ended. Refreshing devices.')
      void useApp.getState().refresh()
    }
  })
  api.onLogcatEntries((entries) =>
    useApp.setState((state) => {
      const next = state.logcat.concat(entries)
      return { logcat: next.length > MAX_LOGCAT ? next.slice(next.length - MAX_LOGCAT) : next }
    }),
  )
  api.onLogcatEnded((event: LogcatEndedEvent) =>
    useApp.setState({ logcatActive: false, logcatEnded: event.reason }),
  )

  const [snapshot, settings, sessions] = await Promise.all([
    api.getSnapshot(),
    api.getSettings(),
    api.scrcpySessions(),
  ])
  if (snapshot.ok) useApp.setState({ snapshot: snapshot.value })
  if (settings.ok) {
    useApp.setState({ settings: settings.value })
    applyTheme(settings.value.theme)
  }
  if (sessions.ok) useApp.setState({ sessions: sessions.value })
  useApp.setState({ ready: true })

  // Ask main to poll immediately so the UI does not wait for the next tick.
  const fresh = await api.refreshSnapshot()
  if (fresh.ok) useApp.setState({ snapshot: fresh.value })
}
