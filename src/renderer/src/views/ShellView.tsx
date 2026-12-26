import type { CommandResult, Snippet } from '@shared/types'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { IconPlay, IconPlus, IconRefresh, IconTrash, IconX } from '../components/Icons'
import { PageHeader } from '../components/Page'
import {
  Button,
  cx,
  Empty,
  Field,
  InlineNote,
  Input,
  Section,
  Select,
  StatusPill,
  Tabs,
} from '../components/ui'
import { bridge, useApp } from '../lib/store'

function xtermTheme(dark: boolean) {
  return {
    background: dark ? '#111110' : '#f2efe6',
    foreground: dark ? '#f2efe6' : '#111110',
    cursor: dark ? '#f2efe6' : '#111110',
    cursorAccent: dark ? '#111110' : '#f2efe6',
    selectionBackground: dark ? 'rgba(242,239,230,0.28)' : 'rgba(17,17,16,0.22)',
    black: dark ? '#111110' : '#111110',
    white: dark ? '#f2efe6' : '#f2efe6',
    brightBlack: dark ? '#f2efe6' : '#111110',
    brightWhite: dark ? '#111110' : '#f2efe6',
  }
}

function TerminalPane({ serial, visible }: { serial: string; visible: boolean }) {
  const notify = useApp((s) => s.notify)
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionRef = useRef<string | null>(null)
  const [mode, setMode] = useState<'pty' | 'pipe' | null>(null)
  const [status, setStatus] = useState<'starting' | 'open' | 'ended'>('starting')
  const [exitInfo, setExitInfo] = useState<string | null>(null)
  const [epoch, setEpoch] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: epoch restarts the shell session.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const api = bridge()
    const dark = document.documentElement.dataset.theme === 'dark'
    const term = new Terminal({
      fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace',
      fontSize: 12,
      lineHeight: 1.35,
      cursorBlink: false,
      scrollback: 5000,
      allowProposedApi: false,
      theme: xtermTheme(dark),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(container)
    terminalRef.current = term
    fitRef.current = fit
    let disposed = false

    const safeFit = () => {
      try {
        fit.fit()
      } catch {
        // Container not measurable yet.
      }
    }
    safeFit()
    const resizeObserver = new ResizeObserver(() => {
      safeFit()
    })
    resizeObserver.observe(container)
    const themeObserver = new MutationObserver(() => {
      term.options.theme = xtermTheme(document.documentElement.dataset.theme === 'dark')
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })

    const unsubData = api.onTerminalData((event) => {
      if (event.id === sessionRef.current) term.write(event.data)
    })
    const unsubExit = api.onTerminalExit((event) => {
      if (event.id !== sessionRef.current) return
      setStatus('ended')
      setExitInfo(
        event.error
          ? `Shell ended with an error: ${event.error}`
          : `Shell ended with exit code ${event.exitCode ?? 'unknown'}.`,
      )
    })

    let dataDisposable: { dispose(): void } | null = null
    const resizeDisposable = term.onResize(({ cols, rows }) => {
      const id = sessionRef.current
      if (id) void api.terminalResize(id, cols, rows)
    })

    setStatus('starting')
    setExitInfo(null)
    setMode(null)

    void api.terminalOpen(serial).then((result) => {
      if (disposed) {
        if (result.ok) void api.terminalClose(result.value.id)
        return
      }
      if (!result.ok) {
        setStatus('ended')
        setExitInfo(result.error.message)
        notify('error', result.error.message, result.error.detail)
        return
      }
      sessionRef.current = result.value.id
      setMode(result.value.mode)
      setStatus('open')
      safeFit()
      const id = result.value.id
      if (term.cols > 0 && term.rows > 0) void api.terminalResize(id, term.cols, term.rows)
      dataDisposable = term.onData((data) => {
        void api.terminalWrite(id, data)
      })
      term.focus()
    })

    return () => {
      disposed = true
      const id = sessionRef.current
      sessionRef.current = null
      if (id) void api.terminalClose(id)
      dataDisposable?.dispose()
      resizeDisposable.dispose()
      unsubData()
      unsubExit()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      term.dispose()
      terminalRef.current = null
      fitRef.current = null
    }
  }, [serial, notify, epoch])

  // A pane that was hidden while another tab or the snippets tab was active
  // needs a refit once it becomes visible again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: status refits and focuses when the session starts.
  useEffect(() => {
    if (!visible) return
    try {
      fitRef.current?.fit()
    } catch {
      // Container not measurable yet.
    }
    terminalRef.current?.focus()
  }, [visible, status])

  return (
    <div className={cx('min-h-0 flex-1 flex-col', visible ? 'flex' : 'hidden')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill
            tone={status === 'open' ? 'solid' : status === 'starting' ? 'outline' : 'dashed'}
          >
            {status === 'open' ? 'connected' : status === 'starting' ? 'starting' : 'ended'}
          </StatusPill>
          <span className="font-mono text-[12px]">{serial}</span>
          {mode ? <span className="label text-muted">transport {mode}</span> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => termResetFocus(terminalRef.current)}>
            Focus
          </Button>
          <Button size="sm" onClick={() => setEpoch((n) => n + 1)} icon={<IconRefresh size={13} />}>
            Restart shell
          </Button>
        </div>
      </div>
      {mode === 'pipe' ? (
        <div className="border-b border-rule px-6 py-2">
          <InlineNote>
            Running in pipe mode. The native PTY module is unavailable, so there is no local echo or
            window resizing. Interactive programs may not render correctly; commands still work.
          </InlineNote>
        </div>
      ) : null}
      {status === 'ended' && exitInfo ? (
        <div className="border-b border-rule px-6 py-2">
          <InlineNote tone="error">{exitInfo}</InlineNote>
        </div>
      ) : null}
      <div className="min-h-[240px] flex-1 overflow-hidden bg-surface">
        <section
          ref={containerRef}
          className="h-full w-full"
          aria-label={`adb shell for ${serial}`}
        />
      </div>
    </div>
  )
}

function termResetFocus(term: Terminal | null): void {
  term?.focus()
}

function SnippetsPane({ serial }: { serial: string }) {
  const settings = useApp((s) => s.settings)
  const notify = useApp((s) => s.notify)
  const [command, setCommand] = useState('getprop ro.product.model')
  const [name, setName] = useState('')
  const [newCommand, setNewCommand] = useState('')
  const [runningId, setRunningId] = useState<string | null>(null)
  const [result, setResult] = useState<(CommandResult & { command: string }) | null>(null)

  const snippets = settings?.snippets ?? []
  const running = runningId !== null

  const run = async (commandOverride?: string) => {
    const cmd = (commandOverride ?? command).trim()
    if (!cmd) {
      notify('error', 'Enter a command to run on the device.')
      return
    }
    const runId = crypto.randomUUID()
    setRunningId(runId)
    try {
      const response = await bridge().shellRun(serial, cmd, runId)
      if (response.ok) setResult({ ...response.value, command: cmd })
      else notify('error', response.error.message, response.error.detail)
    } finally {
      setRunningId((current) => (current === runId ? null : current))
    }
  }

  const cancelRun = async () => {
    if (!runningId) return
    await bridge().shellRunCancel(runningId)
  }

  const saveSnippet = async () => {
    const snippetName = name.trim()
    const snippetCommand = newCommand.trim()
    if (!snippetName || !snippetCommand) {
      notify('error', 'A saved snippet needs a name and a command.')
      return
    }
    const userSnippets: Snippet[] = snippets.filter((s) => !s.builtin)
    const next: Snippet[] = [
      ...userSnippets,
      { id: `snippet-${Date.now().toString(36)}`, name: snippetName, command: snippetCommand },
    ]
    const updated = await useApp.getState().updateSettings({ snippets: next })
    if (updated.ok) {
      notify('ok', `Snippet "${snippetName}" saved.`)
      setName('')
      setNewCommand('')
    }
  }

  const deleteSnippet = async (id: string) => {
    const next = snippets.filter((s) => !s.builtin && s.id !== id)
    const updated = await useApp.getState().updateSettings({ snippets: next })
    if (updated.ok) notify('ok', 'Snippet deleted.')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <Section
        title="One-shot command"
        description="Runs adb -s serial shell <command> and captures stdout, stderr and the exit code."
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Command" htmlFor="oneshot-command" className="min-w-64 flex-1">
            <Input
              id="oneshot-command"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void run()
              }}
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
          <Button
            variant="primary"
            onClick={() => void run()}
            disabled={running}
            icon={<IconPlay size={13} />}
          >
            {running ? 'Running...' : 'Run command'}
          </Button>
          {running ? (
            <Button variant="ghost" onClick={() => void cancelRun()}>
              Cancel
            </Button>
          ) : null}
        </div>
        {result ? (
          <div className="mt-4 border border-rule">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-2">
              <span className="break-all font-mono text-[12px]">{result.command}</span>
              <div className="flex items-center gap-2">
                <StatusPill tone={result.ok ? 'solid' : 'outline'}>
                  {result.cancelled
                    ? 'cancelled'
                    : result.ok
                      ? 'exit 0'
                      : `exit ${result.code ?? 'error'}`}
                </StatusPill>
                <span className="font-mono text-[11px] text-muted">{result.durationMs} ms</span>
              </div>
            </div>
            {result.stdout ? (
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-[12px] leading-5">
                {result.stdout}
              </pre>
            ) : null}
            {result.stderr ? (
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words border-t border-rule p-3 font-mono text-[12px] leading-5 text-muted">
                {result.stderr}
              </pre>
            ) : null}
            {!result.stdout && !result.stderr ? (
              <p className="p-3 text-[12px] text-muted">
                {result.error ?? (result.timedOut ? 'The command timed out.' : 'No output.')}
              </p>
            ) : null}
          </div>
        ) : null}
      </Section>

      <Section
        title="Snippets"
        description="Built-in commands and your own. Click a snippet to load it into the command field."
      >
        <ul className="border-t border-rule">
          {snippets.map((snippet) => (
            <li
              key={snippet.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-rule py-2.5"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => setCommand(snippet.command)}
                title="Load into the command field"
              >
                <span className="block text-[13px] font-medium">{snippet.name}</span>
                <span className="block break-all font-mono text-[11px] text-muted">
                  {snippet.command}
                </span>
              </button>
              <div className="flex items-center gap-2">
                {snippet.builtin ? <span className="label text-muted">built in</span> : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCommand(snippet.command)
                    void run(snippet.command)
                  }}
                  disabled={running}
                >
                  Run
                </Button>
                {snippet.builtin ? null : (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete snippet ${snippet.name}`}
                    onClick={() => void deleteSnippet(snippet.id)}
                    icon={<IconTrash size={13} />}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Add a snippet"
        description="Saved snippets are stored in settings.json on this computer."
      >
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Name" htmlFor="snippet-name">
            <Input
              id="snippet-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Command" htmlFor="snippet-command">
            <Input
              id="snippet-command"
              value={newCommand}
              onChange={(event) => setNewCommand(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
        </div>
        <div className="mt-3">
          <Button onClick={() => void saveSnippet()} icon={<IconPlus size={13} />}>
            Save snippet
          </Button>
        </div>
      </Section>
    </div>
  )
}

function TerminalTabs({ serial }: { serial: string }) {
  const [tabs, setTabs] = useState<Array<{ id: string; number: number }>>(() => [
    { id: crypto.randomUUID(), number: 1 },
  ])
  const [activeId, setActiveId] = useState<string>(() => tabs[0]?.id ?? '')
  const nextNumber = useRef(2)

  const addTab = () => {
    const id = crypto.randomUUID()
    const number = nextNumber.current
    nextNumber.current += 1
    setTabs((previous) => [...previous, { id, number }])
    setActiveId(id)
  }

  const closeTab = (id: string) => {
    if (tabs.length <= 1) return
    const index = tabs.findIndex((tab) => tab.id === id)
    const next = tabs.filter((tab) => tab.id !== id)
    setTabs(next)
    if (activeId === id) {
      const fallback = next[Math.min(index, next.length - 1)]
      if (fallback) setActiveId(fallback.id)
    }
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="Terminal tabs"
        className="flex flex-wrap items-center gap-1.5 border-b border-rule px-6 py-2"
      >
        {tabs.map((tab) => {
          const selected = tab.id === activeId
          return (
            <div
              key={tab.id}
              className={cx(
                'flex items-center rounded-[2px] border',
                selected ? 'border-fg bg-fg text-surface' : 'border-rule-strong text-muted',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveId(tab.id)}
                className={cx(
                  'label px-2.5 py-1.5 transition-colors',
                  selected ? 'text-surface' : 'text-muted hover:text-fg',
                )}
              >
                Shell {tab.number}
              </button>
              {tabs.length > 1 ? (
                <button
                  type="button"
                  aria-label={`Close terminal ${tab.number}`}
                  onClick={() => closeTab(tab.id)}
                  className="px-1.5 py-1.5 transition-opacity hover:opacity-70"
                >
                  <IconX size={12} />
                </button>
              ) : null}
            </div>
          )
        })}
        <Button
          size="sm"
          variant="ghost"
          aria-label="New terminal tab"
          onClick={addTab}
          icon={<IconPlus size={13} />}
        >
          New tab
        </Button>
      </div>
      {tabs.map((tab) => (
        <TerminalPane key={tab.id} serial={serial} visible={tab.id === activeId} />
      ))}
    </>
  )
}

export function ShellView() {
  const snapshot = useApp((s) => s.snapshot)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const selectDevice = useApp((s) => s.selectDevice)
  const setView = useApp((s) => s.setView)
  const [tab, setTab] = useState<'terminal' | 'snippets'>('terminal')

  const ready = (snapshot?.adb ?? []).filter((d) => d.state === 'device')
  const serial = ready.find((d) => d.serial === selectedSerial)?.serial ?? ready[0]?.serial ?? ''

  if (!serial) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader eyebrow="Shell" title="Device shell" />
        <div className="flex-1 overflow-auto p-6">
          <Empty title="No adb device in the device state">
            <p>
              Connect a device and accept the USB debugging prompt, or pair over Wi-Fi, then open
              Shell.
            </p>
            <div className="mt-4">
              <Button variant="primary" onClick={() => setView('connect')}>
                Open Connect
              </Button>
            </div>
          </Empty>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Shell"
        title="Device shell"
        description="An interactive adb shell over the bundled adb, plus one-shot commands and saved snippets."
        actions={
          <Field label="Device" htmlFor="shell-device" className="w-64">
            <Select
              id="shell-device"
              value={serial}
              onChange={(event) => selectDevice(event.target.value)}
            >
              {ready.map((d) => (
                <option key={d.serial} value={d.serial}>
                  {d.model ? `${d.model} (${d.serial})` : d.serial}
                </option>
              ))}
            </Select>
          </Field>
        }
      />
      <Tabs
        label="Shell mode"
        value={tab}
        onChange={(id) => setTab(id as 'terminal' | 'snippets')}
        tabs={[
          { id: 'terminal', label: 'Interactive terminal' },
          { id: 'snippets', label: 'One-shot and snippets' },
        ]}
      />
      <div className="view-enter flex min-h-0 flex-1 flex-col">
        {tab === 'terminal' ? (
          <TerminalTabs key={serial} serial={serial} />
        ) : (
          <SnippetsPane serial={serial} />
        )}
      </div>
    </div>
  )
}
