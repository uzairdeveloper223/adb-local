import { APP_VERSION } from '@shared/constants'
import type { Device } from '@shared/types'
import { useEffect } from 'react'
import {
  IconFastboot,
  IconLink,
  IconLogcat,
  IconLogo,
  IconMirror,
  IconMoon,
  IconSettings,
  IconSun,
  IconTerminal,
  IconX,
} from './components/Icons'
import { cx, StatusPill } from './components/ui'
import { initApp, useApp, type ViewId } from './lib/store'
import { applyTheme, watchSystemTheme } from './lib/theme'
import { ConnectView } from './views/ConnectView'
import { DeviceView } from './views/DeviceView'
import { FastbootView } from './views/FastbootView'
import { LogcatView } from './views/LogcatView'
import { MirrorView } from './views/MirrorView'
import { SettingsView } from './views/SettingsView'
import { ShellView } from './views/ShellView'

const NAV: Array<{ id: ViewId; label: string; icon: typeof IconMirror; key: string }> = [
  { id: 'mirror', label: 'Mirror', icon: IconMirror, key: 'Ctrl+2' },
  { id: 'shell', label: 'Shell', icon: IconTerminal, key: 'Ctrl+3' },
  { id: 'logcat', label: 'Logcat', icon: IconLogcat, key: 'Ctrl+4' },
  { id: 'fastboot', label: 'Fastboot', icon: IconFastboot, key: 'Ctrl+5' },
  { id: 'settings', label: 'Settings', icon: IconSettings, key: 'Ctrl+6' },
]

function deviceLabel(device: Device): string {
  return device.model || device.serial
}

function Rail() {
  const snapshot = useApp((s) => s.snapshot)
  const settings = useApp((s) => s.settings)
  const view = useApp((s) => s.view)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const setView = useApp((s) => s.setView)
  const selectDevice = useApp((s) => s.selectDevice)

  const adb = snapshot?.adb ?? []
  const fastboot = snapshot?.fastboot ?? []
  const theme = settings?.theme ?? 'system'
  const themeLabel = theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System'

  const cycleTheme = () => {
    const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'
    void useApp
      .getState()
      .updateSettings({ theme: next })
      .then((result) => {
        if (result.ok) applyTheme(result.value.theme)
      })
  }

  return (
    <aside className="flex h-full w-[248px] shrink-0 flex-col border-r border-rule">
      <div className="border-b border-rule px-4 pb-4 pt-5">
        <div className="flex items-center gap-2">
          <IconLogo size={22} />
          <span className="text-[17px] font-semibold leading-6 tracking-[-0.02em]">ADB Local</span>
        </div>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
          v{APP_VERSION} / local only
        </p>
        <button
          type="button"
          onClick={() => setView('connect')}
          aria-current={view === 'connect' ? 'page' : undefined}
          className={cx(
            'mt-4 flex h-9 w-full items-center justify-center gap-2 rounded-[2px] border border-fg text-[13px] font-medium transition-colors',
            view === 'connect'
              ? 'bg-fg text-surface'
              : 'bg-transparent text-fg hover:bg-fg hover:text-surface',
          )}
        >
          <IconLink size={15} />
          Connect device
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="border-b border-rule px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="label text-muted">ADB devices</span>
            <span className="font-mono text-[11px] text-muted">{adb.length}</span>
          </div>
          {adb.length === 0 ? (
            <p className="mt-2 text-[12px] leading-4 text-muted">
              No adb devices. Plug in a phone or pair over Wi-Fi.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {adb.map((device) => {
                const active =
                  device.serial === selectedSerial &&
                  view !== 'fastboot' &&
                  view !== 'connect' &&
                  view !== 'settings'
                return (
                  <li key={device.serial}>
                    <button
                      type="button"
                      onClick={() => selectDevice(device.serial, 'device')}
                      title={device.serial}
                      className={cx(
                        'w-full rounded-[2px] px-2 py-1.5 text-left transition-colors',
                        active ? 'bg-fg text-surface' : 'hover:bg-fg/10',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium">
                          {deviceLabel(device)}
                        </span>
                        <StatusPill
                          tone={
                            device.state === 'device' ? (active ? 'outline' : 'solid') : 'dashed'
                          }
                        >
                          {device.state === 'device' ? 'ready' : device.state}
                        </StatusPill>
                      </span>
                      <span
                        className={cx(
                          'mt-0.5 block truncate font-mono text-[11px]',
                          active ? 'text-surface/70' : 'text-muted',
                        )}
                      >
                        {device.serial}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {fastboot.length > 0 ? (
          <div className="border-b border-rule px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="label text-muted">Fastboot</span>
              <span className="font-mono text-[11px] text-muted">{fastboot.length}</span>
            </div>
            <ul className="mt-2 flex flex-col gap-1">
              {fastboot.map((device) => {
                const active = device.serial === selectedSerial && view === 'fastboot'
                return (
                  <li key={device.serial}>
                    <button
                      type="button"
                      onClick={() => {
                        selectDevice(device.serial, 'fastboot')
                        setView('fastboot')
                      }}
                      className={cx(
                        'flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1.5 text-left',
                        active ? 'bg-fg text-surface' : 'hover:bg-fg/10',
                      )}
                    >
                      <span className="truncate font-mono text-[12px]">{device.serial}</span>
                      <StatusPill tone="outline">
                        {device.noPermissions ? 'denied' : 'bootloader'}
                      </StatusPill>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}

        <nav aria-label="Workspace" className="flex flex-col gap-0.5 px-2 py-3">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = view === item.id
            const badge =
              item.id === 'shell' || item.id === 'logcat' || item.id === 'mirror'
                ? undefined
                : item.id === 'fastboot' && fastboot.length > 0
                  ? fastboot.length
                  : undefined
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-current={active ? 'page' : undefined}
                title={`${item.label} (${item.key})`}
                className={cx(
                  'flex h-8 w-full items-center justify-between rounded-[2px] px-2 text-[13px] font-medium transition-colors',
                  active ? 'bg-fg text-surface' : 'text-fg hover:bg-fg/10',
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon size={15} />
                  {item.label}
                </span>
                {badge !== undefined ? (
                  <span className="font-mono text-[11px]">{badge}</span>
                ) : null}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="border-t border-rule p-2">
        <button
          type="button"
          onClick={cycleTheme}
          className="flex h-8 w-full items-center justify-between rounded-[2px] px-2 text-[12px] transition-colors hover:bg-fg/10"
          title="Switch theme: light, dark, follow system"
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ||
            (theme === 'system' && document.documentElement.dataset.theme === 'dark') ? (
              <IconMoon size={14} />
            ) : (
              <IconSun size={14} />
            )}
            Theme: {themeLabel}
          </span>
          <span className="label text-muted">change</span>
        </button>
      </div>
    </aside>
  )
}

function StatusBar() {
  const snapshot = useApp((s) => s.snapshot)
  const lastStatus = useApp((s) => s.lastStatus)
  const server = snapshot?.server
  const runtime = snapshot?.runtime
  const versions = (runtime?.binaries ?? [])
    .filter((binary) => binary.available && binary.version)
    .map((binary) => `${binary.name} ${binary.version}`)

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-rule px-3 font-mono text-[11px] text-muted">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex items-center gap-1.5">
          <span
            className={cx(
              'inline-block h-2 w-2 border border-fg',
              server?.running ? 'bg-fg' : 'bg-transparent',
            )}
            aria-hidden="true"
          />
          adb {server?.running ? 'running' : 'stopped'} :{server?.port ?? runtime?.adbPort ?? '-'}
        </span>
        {versions.length > 0 ? (
          <span className="hidden truncate lg:inline">{versions.join(' / ')}</span>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center gap-2" aria-live="polite">
        {lastStatus ? (
          <span
            className={cx(
              'truncate',
              lastStatus.kind === 'error' ? 'font-semibold text-fg' : 'text-muted',
            )}
            title={lastStatus.text}
          >
            {lastStatus.kind === 'error' ? 'Error: ' : lastStatus.kind === 'ok' ? 'Done: ' : ''}
            {lastStatus.text}
          </span>
        ) : (
          <span>Ready</span>
        )}
      </div>
    </footer>
  )
}

function Notes() {
  const notes = useApp((s) => s.notes)
  const dismiss = useApp((s) => s.dismissNote)
  if (notes.length === 0) return null
  return (
    <div className="pointer-events-none fixed bottom-10 right-4 z-40 flex w-[min(380px,calc(100vw-32px))] flex-col gap-2">
      {notes.map((note) => (
        <div
          key={note.id}
          role={note.kind === 'error' ? 'alert' : 'status'}
          className="pointer-events-auto border border-fg bg-surface p-3"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="label text-muted">
              {note.kind === 'error' ? 'Error' : note.kind === 'ok' ? 'Done' : 'Note'}
            </span>
            <button
              type="button"
              onClick={() => dismiss(note.id)}
              aria-label="Dismiss message"
              className="-m-1 p-1 text-muted hover:text-fg"
            >
              <IconX size={14} />
            </button>
          </div>
          <p className="mt-1 break-words text-[13px] leading-5">{note.text}</p>
          {note.detail ? (
            <p className="mt-1 max-h-24 overflow-auto break-words whitespace-pre-wrap font-mono text-[11px] leading-4 text-muted">
              {note.detail}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function CurrentView() {
  const view = useApp((s) => s.view)
  switch (view) {
    case 'connect':
      return <ConnectView />
    case 'mirror':
      return <MirrorView />
    case 'shell':
      return <ShellView />
    case 'logcat':
      return <LogcatView />
    case 'fastboot':
      return <FastbootView />
    case 'settings':
      return <SettingsView />
    default:
      return <DeviceView />
  }
}

export function App() {
  const ready = useApp((s) => s.ready)

  useEffect(() => {
    if (!window.adbLocal) return
    void initApp()
    const stopTheme = watchSystemTheme(() => useApp.getState().settings?.theme ?? 'system')
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      if (event.altKey || event.shiftKey) return
      const map: Record<string, ViewId> = {
        '1': 'device',
        '2': 'mirror',
        '3': 'shell',
        '4': 'logcat',
        '5': 'fastboot',
        '6': 'settings',
      }
      const view = map[event.key]
      if (view) {
        event.preventDefault()
        useApp.getState().setView(view)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      stopTheme()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (!window.adbLocal) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <p className="max-w-[60ch] text-[13px]">
          The preload bridge is missing. Restart the app or reinstall it.
        </p>
      </div>
    )
  }

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
          Starting ADB Local...
        </p>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-surface text-fg">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="min-h-0 flex-1 overflow-hidden">
          <CurrentView />
        </main>
        <StatusBar />
      </div>
      <Notes />
    </div>
  )
}
