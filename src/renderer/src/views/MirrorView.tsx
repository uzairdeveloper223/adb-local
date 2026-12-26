import {
  buildScrcpyArgs,
  buildScrcpyCommand,
  countActiveOptions,
  SCRCPY_GROUPS,
  SCRCPY_LIST_ACTIONS,
  SCRCPY_OPTIONS,
  SCRCPY_PRESETS,
  type ScrcpyGroupId,
  type ScrcpyOptionDef,
  scrcpyWarnings,
} from '@shared/scrcpy-options'
import type { ScrcpyListKind, ScrcpySession, ScrcpyState, ScrcpyValue } from '@shared/types'
import { useMemo, useState } from 'react'
import { IconPlay, IconSave, IconStop, IconTrash } from '../components/Icons'
import { PageHeader } from '../components/Page'
import {
  Button,
  CodeBlock,
  CopyButton,
  Empty,
  Facts,
  Field,
  InlineNote,
  Input,
  Section,
  Select,
  StatusPill,
  Toggle,
} from '../components/ui'
import { formatTime } from '../lib/format'
import { bridge, useApp } from '../lib/store'

const SHORTCUTS: Array<[string, string]> = [
  ['MOD+q', 'Quit the scrcpy window'],
  ['MOD+f / F11', 'Fullscreen'],
  ['MOD+Left / MOD+Right', 'Rotate display left / right'],
  ['MOD+Shift+Left / Right', 'Flip display horizontally'],
  ['MOD+Shift+Up / Down', 'Flip display vertically'],
  ['MOD+z / MOD+Shift+z', 'Pause / unpause display'],
  ['MOD+g', 'Resize window to 1:1'],
  ['MOD+w', 'Resize window to remove black borders'],
  ['MOD+h / MOD+b', 'HOME / BACK'],
  ['MOD+s', 'APP_SWITCH'],
  ['MOD+p', 'POWER (screen on/off)'],
  ['MOD+o / MOD+Shift+o', 'Turn device screen off / on'],
  ['MOD+r', 'Rotate device screen'],
  ['MOD+n / MOD+Shift+n', 'Expand / collapse notification panel'],
  ['MOD+c / x / v', 'Copy / cut / paste'],
  ['MOD+Shift+v', 'Paste computer clipboard as key events'],
  ['MOD+i', 'Show FPS counter'],
  ['MOD+t / MOD+Shift+t', 'Camera torch on / off (camera mode)'],
  ['Drag and drop file', 'Install APK, or push other files'],
]

const OPTIONAL_PLACEHOLDER: Record<string, string> = {
  'new-display': '1920x1080 or 1920x1080/420 (leave empty for defaults)',
  'pause-on-exit': 'true, false or if-error',
  tcpip: 'ip[:port] (leave empty to use the USB device address)',
}

function isActive(option: ScrcpyOptionDef, state: ScrcpyState): boolean {
  const value = state[option.key]
  if (option.kind === 'boolean') return value === true
  return value === true || (typeof value === 'string' && value.trim().length > 0)
}

function OptionRow({
  option,
  state,
  onChange,
}: {
  option: ScrcpyOptionDef
  state: ScrcpyState
  onChange: (key: string, value: ScrcpyValue | undefined) => void
}) {
  const value = state[option.key]

  if (option.kind === 'boolean') {
    const hint =
      option.key === 'select-usb'
        ? 'Use the USB device instead of -s serial. Clears the TCP/IP selector.'
        : option.key === 'select-tcpip'
          ? 'Use the TCP/IP device instead of -s serial. Clears the USB selector.'
          : option.help
    return (
      <Toggle
        checked={value === true}
        onChange={(next) => onChange(option.key, next ? true : undefined)}
        label={
          <span>
            {option.label} <span className="font-mono text-[11px] text-muted">{option.flag}</span>
          </span>
        }
        description={hint}
      />
    )
  }

  if (option.kind === 'optional') {
    const enabled = value !== undefined
    const text = typeof value === 'string' ? value : ''
    return (
      <div className="flex flex-col gap-2">
        <Toggle
          checked={enabled}
          onChange={(next) => onChange(option.key, next ? true : undefined)}
          label={
            <span>
              {option.label}{' '}
              <span className="font-mono text-[11px] text-muted">{option.flag}[=value]</span>
            </span>
          }
          description={option.help}
        />
        <Input
          aria-label={`${option.label} value`}
          value={text}
          disabled={!enabled}
          placeholder={OPTIONAL_PLACEHOLDER[option.key] ?? 'value (optional)'}
          onChange={(event) => {
            const next = event.target.value
            onChange(option.key, next.length === 0 ? true : next)
          }}
        />
      </div>
    )
  }

  if (option.kind === 'enum' && option.choices) {
    const selected = typeof value === 'string' && value.length > 0 ? value : ''
    return (
      <Field label={option.label} hint={option.help} htmlFor={`scrcpy-${option.key}`}>
        <Select
          id={`scrcpy-${option.key}`}
          value={selected}
          onChange={(event) => onChange(option.key, event.target.value || undefined)}
        >
          <option value="">Default</option>
          {option.choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Field>
    )
  }

  const text = typeof value === 'string' ? value : ''
  return (
    <Field
      label={`${option.label} (${option.flag})`}
      hint={option.help}
      htmlFor={`scrcpy-${option.key}`}
    >
      <Input
        id={`scrcpy-${option.key}`}
        value={text}
        inputMode={option.kind === 'number' ? 'decimal' : 'text'}
        placeholder={option.placeholder ?? 'Default'}
        onChange={(event) =>
          onChange(option.key, event.target.value.length === 0 ? undefined : event.target.value)
        }
      />
    </Field>
  )
}

function SessionCard({ session }: { session: ScrcpySession }) {
  const notify = useApp((s) => s.notify)
  const running = session.status === 'running' || session.status === 'starting'
  const tone =
    session.status === 'running' ? 'solid' : session.status === 'failed' ? 'outline' : 'dashed'
  const log = session.log.slice(-40).join('\n')
  return (
    <div className="border-b border-rule py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={tone}>{session.status}</StatusPill>
          <span className="font-mono text-[12px]">{session.serial}</span>
          <span className="text-[12px] text-muted">
            started {formatTime(session.startedAt)}
            {session.endedAt ? ` / ended ${formatTime(session.endedAt)}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton text={session.command} label="Copy command" />
          {running ? (
            <Button
              size="sm"
              onClick={async () => {
                const result = await bridge().scrcpyStop(session.id)
                if (!result.ok) notify('error', result.error.message)
              }}
              icon={<IconStop size={13} />}
            >
              Stop
            </Button>
          ) : null}
        </div>
      </div>
      <CodeBlock className="mt-2">{session.command}</CodeBlock>
      {session.error ? (
        <div className="mt-2">
          <InlineNote tone="error">{session.error}</InlineNote>
        </div>
      ) : null}
      {log ? (
        <details className="mt-2">
          <summary className="label cursor-pointer select-none text-muted">
            Output ({session.log.length} lines)
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto border border-rule p-3 font-mono text-[11px] leading-4">
            {log}
          </pre>
        </details>
      ) : null}
    </div>
  )
}

export function MirrorView() {
  const snapshot = useApp((s) => s.snapshot)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const selectDevice = useApp((s) => s.selectDevice)
  const settings = useApp((s) => s.settings)
  const sessions = useApp((s) => s.sessions)
  const setView = useApp((s) => s.setView)
  const notify = useApp((s) => s.notify)

  const readyDevices = (snapshot?.adb ?? []).filter((d) => d.state === 'device')
  const serial =
    readyDevices.find((d) => d.serial === selectedSerial)?.serial ?? readyDevices[0]?.serial ?? ''

  const [state, setState] = useState<ScrcpyState>({})
  const [presetId, setPresetId] = useState<string | null>('mirror')
  const [group, setGroup] = useState<ScrcpyGroupId>('video')
  const [launching, setLaunching] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [listKind, setListKind] = useState<ScrcpyListKind | null>(null)
  const [listItems, setListItems] = useState<string[] | null>(null)
  const [listLoading, setListLoading] = useState(false)

  const command = useMemo(
    () => buildScrcpyCommand(state, serial ? { serial } : {}),
    [state, serial],
  )
  const args = useMemo(() => buildScrcpyArgs(state, serial ? { serial } : {}), [state, serial])
  const warnings = useMemo(() => scrcpyWarnings(state), [state])
  const activeCount = useMemo(() => countActiveOptions(state), [state])

  const currentGroup =
    SCRCPY_GROUPS.find((g) => g.id === group) ??
    (SCRCPY_GROUPS[0] as (typeof SCRCPY_GROUPS)[number])
  const groupOptions = SCRCPY_OPTIONS.filter((option) => option.group === group)
  const toggles = groupOptions.filter((o) => o.kind === 'boolean' || o.kind === 'optional')
  const fields = groupOptions.filter((o) => o.kind !== 'boolean' && o.kind !== 'optional')

  const setOption = (key: string, value: ScrcpyValue | undefined) => {
    setState((previous) => {
      const next: ScrcpyState = { ...previous }
      if (value === undefined) delete next[key]
      else next[key] = value
      if (value === true && key === 'select-usb') delete next['select-tcpip']
      if (value === true && key === 'select-tcpip') delete next['select-usb']
      return next
    })
    setPresetId(null)
  }

  const applyPreset = (id: string) => {
    const preset = SCRCPY_PRESETS.find((p) => p.id === id)
    if (!preset) return
    setState({ ...preset.state })
    setPresetId(preset.id)
  }

  const launch = async () => {
    if (!serial) {
      notify('error', 'Select a connected adb device before launching scrcpy.')
      return
    }
    setLaunching(true)
    try {
      const result = await bridge().scrcpyLaunch(serial, state)
      if (result.ok)
        notify('ok', `scrcpy launch requested for ${serial}. The device window opens separately.`)
      else notify('error', result.error.message, result.error.detail)
    } finally {
      setLaunching(false)
    }
  }

  const saveProfile = async () => {
    const name = profileName.trim()
    if (!name) {
      notify('error', 'Name the profile before saving.')
      return
    }
    const profiles = settings?.profiles ?? []
    const existing = profiles.find((p) => p.name.toLowerCase() === name.toLowerCase())
    const id = existing?.id ?? `profile-${Date.now().toString(36)}`
    const next = existing
      ? profiles.map((p) => (p.id === existing.id ? { ...p, state: { ...state } } : p))
      : [...profiles, { id, name, state: { ...state } }]
    const result = await useApp.getState().updateSettings({ profiles: next })
    if (result.ok) {
      notify('ok', existing ? `Profile "${name}" updated.` : `Profile "${name}" saved.`)
      setProfileName('')
    }
  }

  const deleteProfile = async (id: string) => {
    const profiles = (settings?.profiles ?? []).filter((p) => p.id !== id)
    const result = await useApp.getState().updateSettings({ profiles })
    if (result.ok) notify('ok', 'Profile deleted.')
  }

  const runList = async (kind: ScrcpyListKind) => {
    if (!serial) return
    setListKind(kind)
    setListItems(null)
    setListLoading(true)
    const result = await bridge().scrcpyList(serial, kind)
    setListLoading(false)
    if (result.ok) setListItems(result.value)
    else {
      setListItems(null)
      notify('error', result.error.message, result.error.detail)
    }
  }

  const applyListItem = (kind: ScrcpyListKind, item: string) => {
    const value = item.trim()
    if (!value) return
    if (kind === 'apps') setOption('start-app', value)
    else if (kind === 'displays') setOption('display-id', value)
    else if (kind === 'cameras') {
      setState((previous) => ({ ...previous, 'video-source': 'camera', 'camera-id': value }))
      setPresetId(null)
    } else if (kind === 'camera-sizes') {
      setOption('camera-size', value)
    } else {
      const match = /^(video|audio)-encoder=(.+)$/.exec(value)
      if (match) {
        setOption(`${match[1]}-encoder`, match[2])
      } else {
        notify('error', 'Could not read that encoder entry.')
      }
    }
  }

  if (!serial) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader
          eyebrow="Mirror"
          title="scrcpy"
          description="Launch the bundled scrcpy 5.2 against a connected device."
        />
        <div className="flex-1 overflow-auto p-6">
          <Empty title="No adb device in the device state">
            <p>
              scrcpy needs a device that adb reports as "device". Connect over USB or pair over
              Wi-Fi first, then return here to choose options and launch.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => setView('connect')}>
                Open Connect
              </Button>
              <Button onClick={() => void useApp.getState().refresh()}>Refresh</Button>
            </div>
          </Empty>
        </div>
      </div>
    )
  }

  const device = readyDevices.find((d) => d.serial === serial)

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Mirror"
        title="scrcpy"
        description="Every launch runs the bundled scrcpy 5.2 in its own window. Options below map one to one to scrcpy flags."
        actions={
          <>
            <StatusPill tone="outline">{activeCount} active</StatusPill>
            <Button
              variant="primary"
              onClick={() => void launch()}
              disabled={launching}
              icon={<IconPlay size={14} />}
            >
              {launching ? 'Launching...' : 'Launch scrcpy'}
            </Button>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto">
        <Section
          title="Target device"
          description="scrcpy is launched with -s serial unless a selector option is enabled."
        >
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Device" htmlFor="mirror-device" className="min-w-60 flex-1">
              <Select
                id="mirror-device"
                value={serial}
                onChange={(event) => selectDevice(event.target.value)}
              >
                {readyDevices.map((d) => (
                  <option key={d.serial} value={d.serial}>
                    {`${d.model ?? 'Android device'} (${d.serial})`}
                  </option>
                ))}
              </Select>
            </Field>
            {args.includes('--select-usb') ? (
              <span className="label pb-2 text-muted">
                Serial not passed: --select-usb is enabled
              </span>
            ) : null}
            {args.includes('--select-tcpip') ? (
              <span className="label pb-2 text-muted">
                Serial not passed: --select-tcpip is enabled
              </span>
            ) : null}
          </div>
          {device ? (
            <p className="mt-2 font-mono text-[11px] text-muted">
              {device.serial} / adb state {device.state} / {device.transport}
            </p>
          ) : null}
        </Section>

        <Section
          title="Presets"
          description="Start from a preset, then adjust individual options. Editing any option drops the preset marker."
        >
          <div className="flex flex-wrap gap-2">
            {SCRCPY_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                size="sm"
                active={presetId === preset.id}
                title={preset.summary}
                onClick={() => applyPreset(preset.id)}
              >
                {preset.name}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => applyPreset('mirror')}>
              Reset options
            </Button>
          </div>
          {presetId ? (
            <p className="mt-3 text-[12px] leading-4 text-muted">
              {SCRCPY_PRESETS.find((p) => p.id === presetId)?.summary}
            </p>
          ) : null}
        </Section>

        <Section
          title="Command preview"
          description="Built from the option state with argument arrays only. The same vector is passed to spawn(), never through a shell."
          actions={<CopyButton text={command} />}
        >
          <CodeBlock label="scrcpy command preview">{command}</CodeBlock>
          {warnings.length > 0 ? (
            <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-[12px] leading-4">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section title="Options" description={currentGroup.description}>
          <div
            className="mb-4 flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="scrcpy option groups"
          >
            {SCRCPY_GROUPS.map((g) => {
              const count = SCRCPY_OPTIONS.filter(
                (o) => o.group === g.id && isActive(o, state),
              ).length
              const selected = g.id === group
              return (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setGroup(g.id)}
                  className={
                    selected
                      ? 'label rounded-[2px] border border-fg bg-fg px-2.5 py-1.5 text-surface'
                      : 'label rounded-[2px] border border-rule-strong px-2.5 py-1.5 text-muted transition-colors hover:border-fg hover:text-fg'
                  }
                >
                  {g.label}
                  {count > 0 ? <span className="ml-1.5">{count}</span> : null}
                </button>
              )
            })}
          </div>
          {toggles.length > 0 ? (
            <div className="divide-y divide-rule border-y border-rule">
              {toggles.map((option) => (
                <OptionRow key={option.key} option={option} state={state} onChange={setOption} />
              ))}
            </div>
          ) : null}
          {fields.length > 0 ? (
            <div className="mt-4 grid gap-x-6 gap-y-4 md:grid-cols-2">
              {fields.map((option) => (
                <OptionRow key={option.key} option={option} state={state} onChange={setOption} />
              ))}
            </div>
          ) : null}
        </Section>

        <Section
          title="Device pickers"
          description="Read lists from the device through scrcpy's list actions. Apps fill Start app, displays fill Display ID, cameras fill Camera ID, camera sizes fill Camera size and encoders fill Video or Audio encoder."
        >
          <div className="flex flex-wrap gap-2">
            {SCRCPY_LIST_ACTIONS.map((action) => (
              <Button
                key={action.kind}
                size="sm"
                active={listKind === action.kind}
                onClick={() => void runList(action.kind)}
                disabled={listLoading}
              >
                {action.label}
              </Button>
            ))}
          </div>
          {listKind ? (
            <div className="mt-3 border border-rule">
              <div className="flex items-center justify-between border-b border-rule px-3 py-2">
                <span className="label text-muted">
                  {SCRCPY_LIST_ACTIONS.find((a) => a.kind === listKind)?.label}
                </span>
                {listLoading ? (
                  <span className="text-[12px] text-muted">Reading from device...</span>
                ) : null}
              </div>
              {listItems && listItems.length === 0 ? (
                <p className="px-3 py-3 text-[12px] text-muted">
                  The device returned an empty list.
                </p>
              ) : null}
              {listItems && listItems.length > 0 ? (
                <ul className="max-h-60 overflow-auto">
                  {listItems.map((item) => (
                    <li
                      key={item}
                      className="flex items-center justify-between gap-3 border-b border-rule px-3 py-1.5 last:border-b-0"
                    >
                      <span className="break-all font-mono text-[12px]">{item}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => applyListItem(listKind, item)}
                      >
                        Use
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </Section>

        <Section
          title="Profiles"
          description="Save the current option state under a name. Profiles live in settings.json."
        >
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Profile name" htmlFor="profile-name" className="min-w-56 flex-1">
              <Input
                id="profile-name"
                value={profileName}
                maxLength={80}
                placeholder="Work phone, low bandwidth Wi-Fi..."
                onChange={(event) => setProfileName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveProfile()
                }}
              />
            </Field>
            <Button onClick={() => void saveProfile()} icon={<IconSave size={14} />}>
              Save profile
            </Button>
          </div>
          {(settings?.profiles ?? []).length > 0 ? (
            <ul className="mt-4 border-t border-rule">
              {(settings?.profiles ?? []).map((profile) => (
                <li
                  key={profile.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-rule py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{profile.name}</p>
                    <p className="font-mono text-[11px] text-muted">
                      {countActiveOptions(profile.state)} active options
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setState({ ...profile.state })
                        setPresetId(null)
                      }}
                    >
                      Apply
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void deleteProfile(profile.id)}
                      icon={<IconTrash size={13} />}
                      aria-label={`Delete profile ${profile.name}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[12px] text-muted">No saved profiles yet.</p>
          )}
        </Section>

        <Section
          title="Sessions"
          description="Each scrcpy window runs as its own process. Closing the window ends the session."
        >
          {sessions.length === 0 ? (
            <p className="text-[12px] text-muted">
              No scrcpy sessions have been launched in this session.
            </p>
          ) : (
            sessions.map((session) => <SessionCard key={session.id} session={session} />)
          )}
        </Section>

        <Section
          title="Shortcuts"
          description="Default scrcpy shortcuts. MOD is Left Alt or Left Super unless Shortcut modifier is changed."
        >
          <Facts
            items={SHORTCUTS.map(([keys, action]) => ({
              label: keys,
              value: action,
              mono: false,
            }))}
          />
        </Section>
      </div>
    </div>
  )
}
