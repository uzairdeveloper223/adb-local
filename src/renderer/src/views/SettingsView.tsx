import { APP_VERSION, GITHUB_REPO, PRODUCT_NAME } from '@shared/constants'
import { formatDiagnosticsReport } from '@shared/diagnostics'
import type { AppSettings, DiagnosticsReport, UpdateStatus } from '@shared/types'
import { useEffect, useState } from 'react'
import { IconCheck, IconExternal, IconRefresh } from '../components/Icons'
import { PageHeader } from '../components/Page'
import {
  Button,
  CopyButton,
  Facts,
  Field,
  InlineNote,
  Input,
  Section,
  StatusPill,
} from '../components/ui'
import { bridge, useApp } from '../lib/store'

const THEME_OPTIONS: Array<{ value: AppSettings['theme']; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

export function SettingsView() {
  const settings = useApp((s) => s.settings)
  const snapshot = useApp((s) => s.snapshot)
  const notify = useApp((s) => s.notify)
  const refresh = useApp((s) => s.refresh)

  const [downloadDir, setDownloadDir] = useState(settings?.downloadDir ?? '')
  const [adbPort, setAdbPort] = useState(String(settings?.adbPort ?? ''))
  const [busy, setBusy] = useState<string | null>(null)
  const [update, setUpdate] = useState<UpdateStatus | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null)
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null)

  useEffect(() => {
    if (settings) {
      setDownloadDir(settings.downloadDir)
      setAdbPort(String(settings.adbPort))
    }
  }, [settings])

  const runtime = snapshot?.runtime
  const server = snapshot?.server
  const binaries = runtime?.binaries ?? []

  const saveDownloadDir = async () => {
    const next = downloadDir.trim()
    if (!next) {
      notify('error', 'Enter a download folder path.')
      return
    }
    setBusy('download')
    const result = await useApp.getState().updateSettings({ downloadDir: next })
    setBusy(null)
    if (result.ok) notify('ok', 'Download folder saved.')
  }

  const savePort = async () => {
    const port = Number.parseInt(adbPort.trim(), 10)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      notify('error', 'The ADB server port must be between 1 and 65535.')
      return
    }
    if (port === settings?.adbPort) return
    setBusy('port')
    const result = await useApp.getState().updateSettings({ adbPort: port })
    setBusy(null)
    if (result.ok) notify('ok', `ADB server moved to port ${port}.`)
  }

  const restartServer = async () => {
    setBusy('restart')
    const result = await bridge().restartAdbServer()
    setBusy(null)
    if (result.ok) notify('ok', 'ADB server restarted.')
    else notify('error', result.error.message, result.error.detail)
    void refresh()
  }

  const runDiagnostics = async () => {
    setBusy('diagnostics')
    setDiagnosticsError(null)
    const result = await bridge().diagnosticsRun()
    setBusy(null)
    if (result.ok) setDiagnostics(result.value)
    else
      setDiagnosticsError(
        `${result.error.message}${result.error.detail ? ` (${result.error.detail})` : ''}`,
      )
  }

  const checkUpdate = async () => {
    setBusy('update')
    setUpdateError(null)
    const result = await bridge().checkUpdate()
    setBusy(null)
    if (result.ok) setUpdate(result.value)
    else
      setUpdateError(
        `${result.error.message}${result.error.detail ? ` (${result.error.detail})` : ''}`,
      )
  }

  const udevPath = runtime?.udevRulesPath ?? 'resources/udev/51-android.rules'
  const udevCommand = `sudo cp "${udevPath}" /etc/udev/rules.d/51-adb-local.rules && sudo udevadm control --reload-rules && sudo udevadm trigger`

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        description="Local preferences, tools and diagnostics. Nothing leaves this computer except the manual update check."
      />
      <div className="view-enter min-h-0 flex-1 overflow-auto">
        <Section
          title="Appearance"
          description="Paper and Ink: two colors, pure inversion for the dark theme."
        >
          <div className="flex flex-wrap gap-2">
            {THEME_OPTIONS.map((option) => (
              <Button
                key={option.value}
                active={settings?.theme === option.value}
                onClick={() => void useApp.getState().updateSettings({ theme: option.value })}
              >
                {option.label}
              </Button>
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-4 text-muted">
            System follows the desktop's light or dark preference and updates live when it changes.
          </p>
        </Section>

        <Section
          title="Download folder"
          description="Screenshots, logcat exports and recording relative paths use this folder. It is created if missing."
        >
          <div className="flex max-w-2xl flex-wrap items-end gap-3">
            <Field label="Folder path" htmlFor="download-dir" className="min-w-64 flex-1">
              <Input
                id="download-dir"
                value={downloadDir}
                onChange={(event) => setDownloadDir(event.target.value)}
                spellCheck={false}
              />
            </Field>
            <Button onClick={() => void saveDownloadDir()} disabled={busy !== null}>
              {busy === 'download' ? 'Saving...' : 'Save folder'}
            </Button>
          </div>
        </Section>

        <Section
          title="ADB server"
          description="ADB Local runs its own adb server on a private port so it never stops or conflicts with another adb server you use."
          actions={
            <Button
              size="sm"
              onClick={() => void restartServer()}
              disabled={busy !== null}
              icon={<IconRefresh size={13} />}
            >
              {busy === 'restart' ? 'Restarting...' : 'Restart server'}
            </Button>
          }
        >
          <Facts
            items={[
              {
                label: 'Server state',
                value: (
                  <StatusPill tone={server?.running ? 'solid' : 'dashed'}>
                    {server?.running ? 'running' : 'stopped'}
                  </StatusPill>
                ),
                mono: false,
              },
              { label: 'Port', value: String(server?.port ?? settings?.adbPort ?? '-') },
              {
                label: 'mDNS backend',
                value: server?.mdnsBackend ?? (server?.mdnsAvailable ? 'available' : undefined),
              },
              { label: 'Source', value: runtime?.binSource },
              { label: 'Binary folder', value: runtime?.binDir },
            ]}
          />
          <div className="mt-4 flex max-w-md flex-wrap items-end gap-3">
            <Field
              label="Server port"
              htmlFor="adb-port"
              hint="Changing the port restarts the private server."
              className="w-40"
            >
              <Input
                id="adb-port"
                value={adbPort}
                inputMode="numeric"
                onChange={(event) =>
                  setAdbPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))
                }
              />
            </Field>
            <Button onClick={() => void savePort()} disabled={busy !== null}>
              {busy === 'port' ? 'Moving server...' : 'Save port'}
            </Button>
          </div>
        </Section>

        <Section
          title="Bundled tools"
          description="Unmodified upstream releases stored next to the app and verified by SHA-256 when fetched."
        >
          <ul className="border-t border-rule">
            {binaries.map((binary) => (
              <li
                key={binary.name}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-rule py-3"
              >
                <div className="flex items-center gap-3">
                  <StatusPill tone={binary.available ? 'solid' : 'dashed'}>
                    {binary.available ? 'ready' : 'missing'}
                  </StatusPill>
                  <span className="font-mono text-[12px] font-semibold">{binary.name}</span>
                  <span className="font-mono text-[12px] text-muted">
                    {binary.version ?? 'version unknown'}
                  </span>
                </div>
                <span className="break-all font-mono text-[11px] text-muted">{binary.path}</span>
              </li>
            ))}
            {binaries.length === 0 ? (
              <li className="py-3 text-[12px] text-muted">Tool status is not loaded yet.</li>
            ) : null}
          </ul>
          {binaries.some((b) => !b.available) ? (
            <div className="mt-3">
              <InlineNote tone="error">
                One or more bundled tools are missing. Run "pnpm fetch:binaries" in a development
                checkout, or reinstall the AppImage.
              </InlineNote>
            </div>
          ) : null}
        </Section>

        <Section
          title="USB access (udev rules)"
          description="Linux distributions need udev rules before a normal user can talk to Android devices over USB. An AppImage cannot install them without your consent, so run this once in a terminal."
        >
          <p className="text-[12px] leading-5 text-muted">
            The rules file ships with the app. Debian and Ubuntu users can instead install the
            "android-sdk-platform-tools-common" package. After installing rules, unplug and replug
            the device.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="break-all border border-rule px-2 py-1.5 font-mono text-[11px]">
              {udevCommand}
            </code>
            <CopyButton text={udevCommand} label="Copy command" />
          </div>
        </Section>

        <Section
          title="Diagnostics"
          description="Checks bundled tools, the private ADB server, mDNS, USB rules and the download folder. The report stays on this computer."
          actions={
            diagnostics ? (
              <CopyButton text={formatDiagnosticsReport(diagnostics)} label="Copy report" />
            ) : null
          }
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => void runDiagnostics()}
              disabled={busy !== null}
              icon={<IconRefresh size={13} />}
            >
              {busy === 'diagnostics' ? 'Running checks...' : 'Run diagnostics'}
            </Button>
            {diagnostics ? (
              <span className="font-mono text-[11px] text-muted">
                {new Date(diagnostics.generatedAt).toLocaleString()}
              </span>
            ) : null}
          </div>
          {diagnosticsError ? (
            <div className="mt-3">
              <InlineNote tone="error">{diagnosticsError}</InlineNote>
            </div>
          ) : null}
          {diagnostics ? (
            <ul className="mt-4 border-t border-rule" aria-label="Diagnostics results">
              {diagnostics.checks.map((check) => (
                <li key={check.id} className="border-b border-rule py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      tone={
                        check.status === 'ok'
                          ? 'solid'
                          : check.status === 'warn'
                            ? 'outline'
                            : 'dashed'
                      }
                    >
                      {check.status === 'ok'
                        ? 'ok'
                        : check.status === 'warn'
                          ? 'warning'
                          : 'failed'}
                    </StatusPill>
                    <span className="text-[13px] font-medium">{check.label}</span>
                    <span className="break-all font-mono text-[12px] text-muted">
                      {check.summary}
                    </span>
                  </div>
                  {check.detail ? (
                    <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words pl-1 font-mono text-[11px] leading-4 text-muted">
                      {check.detail}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[12px] text-muted">
              Run the checks to see tool, server, mDNS, udev and folder status.
            </p>
          )}
        </Section>

        <Section
          title="App update"
          description="Manual check against GitHub Releases. No automatic download."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => void checkUpdate()}
              disabled={busy !== null}
              icon={<IconRefresh size={13} />}
            >
              {busy === 'update' ? 'Checking...' : 'Check for updates'}
            </Button>
            <span className="font-mono text-[12px] text-muted">
              Installed version {APP_VERSION}
            </span>
          </div>
          {updateError ? (
            <div className="mt-3">
              <InlineNote tone="error">{updateError}</InlineNote>
            </div>
          ) : null}
          {update ? (
            <div className="mt-3 border border-rule p-3" aria-live="polite">
              {update.available ? (
                <>
                  <p className="text-[13px] font-medium">
                    Version {update.latest} is available (installed {update.current}).
                  </p>
                  {update.notes ? (
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-4 text-muted">
                      {update.notes}
                    </pre>
                  ) : null}
                  {update.url ? (
                    <div className="mt-3">
                      <Button
                        size="sm"
                        onClick={() => {
                          if (update.url) window.open(update.url, '_blank', 'noopener')
                        }}
                        icon={<IconExternal size={13} />}
                      >
                        Open release page
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="flex items-center gap-2 text-[13px]">
                  <IconCheck size={14} /> You are on the latest published version ({update.current}
                  ).
                </p>
              )}
            </div>
          ) : null}
        </Section>

        <Section
          title="Licenses and source"
          description="ADB Local is free software; the bundled tools are unmodified upstream releases."
        >
          <Facts
            items={[
              { label: 'Application', value: `${PRODUCT_NAME} ${APP_VERSION}`, mono: false },
              { label: 'License', value: 'GPL-2.0-or-later', mono: false },
              { label: 'Source', value: `github.com/${GITHUB_REPO}`, mono: true },
            ]}
          />
          <ul className="mt-4 list-disc pl-5 text-[12px] leading-5 text-muted">
            <li>scrcpy 5.2 and scrcpy-server: Apache-2.0 (Genymobile).</li>
            <li>FFmpeg, statically linked inside the scrcpy binary: LGPL-2.1-or-later.</li>
            <li>SDL, bundled in the scrcpy binary: zlib license. dav1d: ISC license.</li>
            <li>Android SDK Platform-Tools (adb, fastboot): Apache-2.0.</li>
            <li>Instrument Sans and JetBrains Mono: SIL Open Font License 1.1.</li>
            <li>
              Electron, React, Tailwind CSS, xterm.js, zxing-wasm and other libraries: see
              THIRD_PARTY_NOTICES.md in the repository.
            </li>
          </ul>
          <div className="mt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => window.open(`https://github.com/${GITHUB_REPO}`, '_blank', 'noopener')}
              icon={<IconExternal size={13} />}
            >
              Open repository
            </Button>
          </div>
        </Section>
      </div>
    </div>
  )
}
