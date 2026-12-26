import type { LogcatEntry } from '@shared/types'
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconPlay, IconRefresh, IconStop, IconTrash } from '../components/Icons'
import { PageHeader } from '../components/Page'
import { Button, cx, Empty, Field, Input, Section, Select, StatusPill } from '../components/ui'
import { bridge, useApp } from '../lib/store'

const LEVEL_RANK: Record<string, number> = { V: 2, D: 3, I: 4, W: 5, E: 6, F: 7, A: 8, S: 9 }
const LEVEL_OPTIONS = [
  { value: 'V', label: 'Verbose and above' },
  { value: 'D', label: 'Debug and above' },
  { value: 'I', label: 'Info and above' },
  { value: 'W', label: 'Warning and above' },
  { value: 'E', label: 'Error and above' },
  { value: 'F', label: 'Fatal only' },
]
const MAX_RENDERED = 1500

export function entryToText(entry: LogcatEntry): string {
  return (
    entry.raw ||
    `${entry.ts} ${entry.pid} ${entry.tid} ${entry.level} ${entry.tag}: ${entry.message}`
  )
}

export function filterEntries(
  entries: LogcatEntry[],
  minLevel: string,
  tag: string,
  text: string,
): LogcatEntry[] {
  const minRank = LEVEL_RANK[minLevel] ?? 0
  const tagNeedle = tag.trim().toLowerCase()
  const textNeedle = text.trim().toLowerCase()
  return entries.filter((entry) => {
    if (entry.level !== '?') {
      const rank = LEVEL_RANK[entry.level] ?? 99
      if (rank < minRank) return false
    }
    if (tagNeedle && !entry.tag.toLowerCase().includes(tagNeedle)) return false
    if (textNeedle && !entry.message.toLowerCase().includes(textNeedle)) return false
    return true
  })
}

export function LogcatView() {
  const snapshot = useApp((s) => s.snapshot)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const selectDevice = useApp((s) => s.selectDevice)
  const setView = useApp((s) => s.setView)
  const notify = useApp((s) => s.notify)
  const allEntries = useApp((s) => s.logcat)
  const active = useApp((s) => s.logcatActive)
  const endedReason = useApp((s) => s.logcatEnded)
  const clearLogcat = useApp((s) => s.clearLogcat)
  const setLogcatActive = useApp((s) => s.setLogcatActive)

  const [minLevel, setMinLevel] = useState('V')
  const [tag, setTag] = useState('')
  const [text, setText] = useState('')
  const [paused, setPaused] = useState(false)
  const [frozen, setFrozen] = useState<LogcatEntry[] | null>(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const [starting, setStarting] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const ready = (snapshot?.adb ?? []).filter((d) => d.state === 'device')
  const serial = ready.find((d) => d.serial === selectedSerial)?.serial ?? ready[0]?.serial ?? ''

  const source = paused && frozen ? frozen : allEntries
  const filtered = useMemo(
    () => filterEntries(source, minLevel, tag, text),
    [source, minLevel, tag, text],
  )
  const shown =
    filtered.length > MAX_RENDERED ? filtered.slice(filtered.length - MAX_RENDERED) : filtered
  const lastShownId = shown.length > 0 ? shown[shown.length - 1]?.id : null

  // biome-ignore lint/correctness/useExhaustiveDependencies: lastShownId and shown.length scroll after new entries render.
  useEffect(() => {
    if (!autoScroll || paused) return
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [autoScroll, paused, lastShownId, shown.length])

  const start = async () => {
    if (!serial) return
    setStarting(true)
    const result = await bridge().logcatStart(serial)
    setStarting(false)
    if (result.ok) {
      setPaused(false)
      setFrozen(null)
      setLogcatActive(true, null)
    } else {
      notify('error', result.error.message, result.error.detail)
    }
  }

  const stop = async () => {
    const result = await bridge().logcatStop()
    if (!result.ok) notify('error', result.error.message, result.error.detail)
    setLogcatActive(false)
    setPaused(false)
    setFrozen(null)
  }

  const togglePause = () => {
    if (paused) {
      setPaused(false)
      setFrozen(null)
      return
    }
    setFrozen(source.slice())
    setPaused(true)
  }

  const onExport = async () => {
    const textToSave = filtered.map(entryToText).join('\n')
    if (!textToSave) {
      notify('error', 'Nothing to export with the current filters.')
      return
    }
    const result = await bridge().logcatExport(`${textToSave}\n`)
    if (result.ok) {
      if (result.value) notify('ok', `Logcat exported to ${result.value}`)
    } else {
      notify('error', result.error.message, result.error.detail)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Logcat"
        title="Device log"
        description="Streams adb logcat -v threadtime. The buffer keeps the last 5000 entries on this computer."
        actions={
          <>
            <StatusPill tone={active ? 'solid' : 'dashed'}>
              {active ? (paused ? 'paused view' : 'streaming') : 'stopped'}
            </StatusPill>
            {active ? (
              <Button onClick={() => void stop()} icon={<IconStop size={13} />}>
                Stop
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => void start()}
                disabled={!serial || starting}
                icon={<IconPlay size={13} />}
              >
                {starting ? 'Starting...' : 'Start logcat'}
              </Button>
            )}
          </>
        }
      />

      {!serial ? (
        <div className="flex-1 overflow-auto p-6">
          <Empty title="No adb device in the device state">
            <p>
              Logcat needs a connected device. Connect over USB or pair over Wi-Fi, then start the
              stream.
            </p>
            <div className="mt-4">
              <Button variant="primary" onClick={() => setView('connect')}>
                Open Connect
              </Button>
            </div>
          </Empty>
        </div>
      ) : (
        <>
          <Section title="Stream and filters" className="py-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Device" htmlFor="logcat-device" className="min-w-48">
                <Select
                  id="logcat-device"
                  value={serial}
                  disabled={active}
                  onChange={(event) => selectDevice(event.target.value)}
                >
                  {ready.map((d) => (
                    <option key={d.serial} value={d.serial}>
                      {d.model ? `${d.model} (${d.serial})` : d.serial}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Minimum level" htmlFor="logcat-level" className="min-w-40">
                <Select
                  id="logcat-level"
                  value={minLevel}
                  onChange={(event) => setMinLevel(event.target.value)}
                >
                  {LEVEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tag contains" htmlFor="logcat-tag" className="min-w-36 flex-1">
                <Input
                  id="logcat-tag"
                  value={tag}
                  onChange={(event) => setTag(event.target.value)}
                  placeholder="ActivityManager"
                />
              </Field>
              <Field label="Message contains" htmlFor="logcat-text" className="min-w-36 flex-1">
                <Input
                  id="logcat-text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="crash"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button onClick={togglePause} active={paused} disabled={!active && !paused}>
                  {paused ? 'Resume view' : 'Pause view'}
                </Button>
                <Button onClick={() => setAutoScroll((v) => !v)} active={autoScroll}>
                  Auto-scroll {autoScroll ? 'on' : 'off'}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    clearLogcat()
                    if (paused) setFrozen([])
                  }}
                  icon={<IconTrash size={13} />}
                >
                  Clear
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => void onExport()}
                  icon={<IconRefresh size={13} />}
                >
                  Export
                </Button>
              </div>
            </div>
            <p className="mt-3 text-[12px] leading-4 text-muted" aria-live="polite">
              {filtered.length} matching, {source.length} buffered.
              {shown.length < filtered.length ? ` Showing the newest ${shown.length}.` : ''}
              {paused ? ' The view is paused; the buffer keeps filling in the background.' : ''}
              {endedReason && !active ? ` Last stream: ${endedReason}.` : ''}
            </p>
          </Section>

          <div
            ref={listRef}
            className="min-h-0 flex-1 overflow-auto px-6 py-3"
            role="log"
            aria-label="Logcat entries"
          >
            {shown.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-muted">
                {active
                  ? 'Waiting for log lines that match the filters.'
                  : 'Start logcat to stream entries from the device, or adjust the filters.'}
              </p>
            ) : (
              <ul className="font-mono text-[11px] leading-[18px]">
                {shown.map((entry) => (
                  <li key={entry.id} className="flex gap-2 break-words border-b border-rule py-0.5">
                    <span className="shrink-0 text-muted">{entry.ts || '---------'}</span>
                    <span className="w-12 shrink-0 text-right text-muted">{entry.pid || '-'}</span>
                    <span
                      className={cx(
                        'h-[16px] w-4 shrink-0 text-center font-semibold',
                        (entry.level === 'E' || entry.level === 'F' || entry.level === 'A') &&
                          'bg-fg text-surface',
                        entry.level === 'W' && 'border border-fg',
                      )}
                    >
                      {entry.level}
                    </span>
                    <span className="min-w-0">
                      <span className="font-semibold">{entry.tag ? `${entry.tag}: ` : ''}</span>
                      <span>{entry.message}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
