import type { ImageFileInfo } from '@shared/ipc'
import type { FastbootInfo, FastbootOutcome, Result } from '@shared/types'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { IconFolder, IconPlay, IconRefresh } from '../components/Icons'
import { PageHeader } from '../components/Page'
import {
  Button,
  CopyButton,
  Empty,
  Facts,
  Field,
  InlineNote,
  Input,
  Section,
  Select,
  StatusPill,
  TypedConfirmModal,
} from '../components/ui'
import { formatBytes } from '../lib/format'
import { bridge, useApp } from '../lib/store'

type ConfirmKind = 'flash' | 'boot' | 'wipe' | 'unlock' | 'lock' | 'set-active'
type SlotChoice = 'a' | 'b'

interface PendingConfirm {
  kind: ConfirmKind
  slot?: SlotChoice
}

export function FastbootView() {
  const snapshot = useApp((s) => s.snapshot)
  const refresh = useApp((s) => s.refresh)
  const notify = useApp((s) => s.notify)
  const setView = useApp((s) => s.setView)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const status = useApp((s) => s.lastStatus)

  const devices = snapshot?.fastboot ?? []
  const serial =
    devices.find((d) => d.serial === selectedSerial)?.serial ?? devices[0]?.serial ?? ''
  const device = devices.find((d) => d.serial === serial)
  const adbReady = (snapshot?.adb ?? []).find((d) => d.state === 'device')

  const [info, setInfo] = useState<FastbootInfo | null>(null)
  const [infoState, setInfoState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [partition, setPartition] = useState('boot')
  const [slot, setSlot] = useState<'' | 'a' | 'b' | 'other'>('')
  const [flashFile, setFlashFile] = useState<ImageFileInfo | null>(null)
  const [bootFile, setBootFile] = useState<ImageFileInfo | null>(null)
  const [rebootTarget, setRebootTarget] = useState<'system' | 'bootloader' | 'recovery'>('system')
  const [activeSlot, setActiveSlot] = useState<SlotChoice>('a')
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<FastbootOutcome | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const loadInfo = useCallback(async (target: string) => {
    if (!target) return
    setInfoState('loading')
    const result = await bridge().fastbootInfo(target)
    if (result.ok) {
      setInfo(result.value)
      setInfoState('idle')
    } else {
      setInfo(null)
      setInfoState('error')
    }
  }, [])

  useEffect(() => {
    setInfo(null)
    setFlashFile(null)
    setBootFile(null)
    setOutcome(null)
    setActionError(null)
    if (!serial) {
      setInfoState('idle')
      return
    }
    void loadInfo(serial)
  }, [serial, loadInfo])

  const pickImage = async (target: 'flash' | 'boot') => {
    setActionError(null)
    const result = await bridge().fastbootPickImage()
    if (!result.ok) {
      notify('error', result.error.message, result.error.detail)
      return
    }
    if (!result.value) return
    if (target === 'flash') setFlashFile(result.value)
    else setBootFile(result.value)
  }

  const run = async (
    task: () => Promise<Result<FastbootOutcome>>,
    successText: (result: FastbootOutcome) => string,
  ) => {
    setBusy(true)
    setActionError(null)
    try {
      const result = await task()
      if (result.ok) {
        setOutcome(result.value)
        notify('ok', successText(result.value))
      } else {
        setActionError(
          `${result.error.message}${result.error.detail ? `\n${result.error.detail}` : ''}`,
        )
        notify('error', result.error.message, result.error.detail)
      }
    } finally {
      setBusy(false)
      setPending(null)
      void refresh()
    }
  }

  const confirm = async (typed: string) => {
    if (!pending || !serial) return
    switch (pending.kind) {
      case 'flash': {
        if (!flashFile) return
        await run(
          () =>
            bridge().fastbootFlash({
              serial,
              partition: partition.trim(),
              imagePath: flashFile.path,
              sha256: flashFile.sha256,
              confirmSerial: typed,
              ...(slot ? { slot } : {}),
            }),
          (result) => result.message ?? 'Flash finished.',
        )
        break
      }
      case 'boot': {
        if (!bootFile) return
        await run(
          () => bridge().fastbootBoot(serial, bootFile.path, bootFile.sha256, typed),
          (result) => result.message ?? 'Boot image sent.',
        )
        break
      }
      case 'wipe':
        await run(
          () => bridge().fastbootWipe(serial, typed),
          (result) => result.message ?? 'User data wiped.',
        )
        break
      case 'unlock':
        await run(
          () => bridge().fastbootUnlock(serial, typed),
          (result) => result.message ?? 'Unlock requested.',
        )
        break
      case 'lock':
        await run(
          () => bridge().fastbootLock(serial, typed),
          (result) => result.message ?? 'Lock requested.',
        )
        break
      case 'set-active':
        if (!pending.slot) return
        await run(
          () => bridge().fastbootSetActive(serial, pending.slot as SlotChoice, typed),
          (result) => result.message ?? `Active slot set to ${pending.slot}.`,
        )
        break
    }
  }

  const reboot = async () => {
    setBusy(true)
    setActionError(null)
    try {
      const result = await bridge().fastbootReboot(serial, rebootTarget)
      if (result.ok) {
        setOutcome(result.value)
        notify('ok', result.value.message)
      } else {
        setActionError(
          `${result.error.message}${result.error.detail ? `\n${result.error.detail}` : ''}`,
        )
        notify('error', result.error.message, result.error.detail)
      }
    } finally {
      setBusy(false)
      void refresh()
    }
  }

  const rebootAdbToBootloader = async () => {
    if (!adbReady) return
    setBusy(true)
    const result = await bridge().reboot(adbReady.serial, 'bootloader')
    setBusy(false)
    if (result.ok) notify('ok', result.value)
    else notify('error', result.error.message, result.error.detail)
    void refresh()
  }

  if (devices.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader
          eyebrow="Fastboot"
          title="Bootloader"
          description="Inspect, flash and maintain devices in fastboot mode."
        />
        <div className="flex-1 overflow-auto p-6">
          <Empty title="No device in fastboot mode">
            <p>
              Reboot a device to the bootloader with "adb reboot bootloader", or hold its bootloader
              key combination while connecting USB. Fastboot can take a few seconds to enumerate the
              device; press Refresh after it appears in the bootloader screen.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => void refresh()} icon={<IconRefresh size={14} />}>
                Refresh
              </Button>
              {adbReady ? (
                <Button
                  variant="primary"
                  onClick={() => void rebootAdbToBootloader()}
                  disabled={busy}
                >
                  {busy ? 'Rebooting...' : `Reboot ${adbReady.serial} to bootloader`}
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => setView('connect')}>
                Open Connect
              </Button>
            </div>
          </Empty>
          {status ? (
            <p className="mt-4 font-mono text-[11px] text-muted">Last result: {status.text}</p>
          ) : null}
        </div>
      </div>
    )
  }

  const confirmAction = pending
    ? pending.kind === 'flash'
      ? 'fastboot:flash'
      : pending.kind === 'boot'
        ? 'fastboot:boot'
        : pending.kind === 'wipe'
          ? 'fastboot:wipe'
          : pending.kind === 'unlock'
            ? 'fastboot:unlock'
            : pending.kind === 'lock'
              ? 'fastboot:lock'
              : 'fastboot:set-active'
    : 'fastboot:flash'

  const confirmFacts: Array<{ label: string; value: ReactNode }> = (() => {
    if (!pending) return []
    const base: Array<{ label: string; value: ReactNode }> = [
      { label: 'Serial', value: serial },
      { label: 'Product', value: info?.product ?? '-' },
      { label: 'Active slot', value: info?.slot ?? '-' },
      { label: 'Unlocked', value: info?.unlockState ?? '-' },
    ]
    if (pending.kind === 'flash' && flashFile) {
      base.push(
        { label: 'Partition', value: partition.trim() || '-' },
        { label: 'Target slot', value: slot || 'default' },
        { label: 'File', value: flashFile.name },
        { label: 'Size', value: formatBytes(flashFile.size) },
        { label: 'SHA-256', value: flashFile.sha256 },
      )
    }
    if (pending.kind === 'boot' && bootFile) {
      base.push(
        { label: 'File', value: bootFile.name },
        { label: 'Size', value: formatBytes(bootFile.size) },
        { label: 'SHA-256', value: bootFile.sha256 },
      )
    }
    if (pending.kind === 'set-active' && pending.slot) {
      base.push({ label: 'New active slot', value: pending.slot })
    }
    return base
  })()

  const confirmLabel =
    pending?.kind === 'flash'
      ? 'Flash partition'
      : pending?.kind === 'boot'
        ? 'Boot image once'
        : pending?.kind === 'wipe'
          ? 'Erase all user data'
          : pending?.kind === 'unlock'
            ? 'Unlock bootloader'
            : pending?.kind === 'lock'
              ? 'Lock bootloader'
              : `Set slot ${pending?.slot ?? ''} active`

  const confirmDisabled =
    busy ||
    (pending?.kind === 'flash' && (!flashFile || !/^[a-zA-Z0-9_]+$/.test(partition.trim()))) ||
    (pending?.kind === 'boot' && !bootFile)

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Fastboot"
        title={info?.product ? `${info.product} bootloader` : 'Bootloader'}
        description={
          <span className="font-mono text-[12px]">
            {serial}
            {device?.noPermissions ? ' / no permissions' : ''}
          </span>
        }
        actions={
          <>
            <StatusPill tone={device?.noPermissions ? 'dashed' : 'solid'}>
              {device?.noPermissions ? 'no permissions' : 'fastboot'}
            </StatusPill>
            <Button variant="ghost" onClick={() => void refresh()} icon={<IconRefresh size={14} />}>
              Refresh
            </Button>
          </>
        }
      />
      <div className="view-enter min-h-0 flex-1 overflow-auto">
        {devices.length > 1 ? (
          <div className="border-b border-rule px-6 py-3">
            <Field label="Fastboot device" htmlFor="fastboot-device" className="max-w-md">
              <Select
                id="fastboot-device"
                value={serial}
                onChange={(event) => useApp.getState().selectDevice(event.target.value, 'fastboot')}
              >
                {devices.map((d) => (
                  <option key={d.serial} value={d.serial}>
                    {d.serial}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {device?.noPermissions ? (
          <div className="border-b border-rule px-6 py-4">
            <InlineNote tone="error">
              The system denied USB access to this fastboot device. Install the udev rules from
              Settings, unplug and replug the device, then refresh.
            </InlineNote>
          </div>
        ) : null}

        <Section
          title="Bootloader variables"
          description="Read with fastboot getvar all."
          actions={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void loadInfo(serial)}
              disabled={infoState === 'loading'}
            >
              {infoState === 'loading' ? 'Reading...' : 'Refresh variables'}
            </Button>
          }
        >
          {infoState === 'error' ? (
            <InlineNote tone="error">
              Could not read bootloader variables. Make sure the device is still in fastboot mode
              and that the bootloader allows getvar.
            </InlineNote>
          ) : null}
          <Facts
            items={[
              { label: 'Product', value: info?.product },
              { label: 'Current slot', value: info?.slot },
              { label: 'Unlocked state', value: info?.unlockState },
              {
                label: 'Variables read',
                value: info ? String(Object.keys(info.vars).length) : undefined,
              },
            ]}
          />
          {info ? (
            <details className="mt-4 border border-rule">
              <summary className="label cursor-pointer select-none px-3 py-2 text-muted">
                All variables ({Object.keys(info.vars).length})
              </summary>
              <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-1 border-t border-rule p-3 font-mono text-[11px] leading-4">
                {Object.entries(info.vars).map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className="break-all text-muted">{key}</dt>
                    <dd className="break-all">{value || '-'}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </Section>

        <Section
          title="Slots"
          description="A/B devices keep two boot slots. The active slot boots on the next start."
        >
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Switch active slot to" htmlFor="set-active-slot" className="w-40">
              <Select
                id="set-active-slot"
                value={activeSlot}
                onChange={(event) => setActiveSlot(event.target.value as SlotChoice)}
              >
                <option value="a">Slot a</option>
                <option value="b">Slot b</option>
              </Select>
            </Field>
            <Button
              onClick={() => setPending({ kind: 'set-active', slot: activeSlot })}
              disabled={busy}
            >
              Set slot {activeSlot} active
            </Button>
          </div>
        </Section>

        <Section
          title="Flash a partition"
          description="Writes one image with fastboot flash. The file hash is computed on this computer when picked and re-checked before flashing."
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label="Partition"
              htmlFor="flash-partition"
              hint="Letters, digits and underscores only."
            >
              <Input
                id="flash-partition"
                value={partition}
                spellCheck={false}
                autoComplete="off"
                placeholder="boot"
                onChange={(event) => setPartition(event.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
              />
            </Field>
            <Field label="Target slot" htmlFor="flash-slot" hint="Default lets fastboot choose.">
              <Select
                id="flash-slot"
                value={slot}
                onChange={(event) => setSlot(event.target.value as '' | 'a' | 'b' | 'other')}
              >
                <option value="">Default</option>
                <option value="a">Slot a</option>
                <option value="b">Slot b</option>
                <option value="other">Other (fastboot --slot=other)</option>
              </Select>
            </Field>
            <div className="flex flex-col gap-1">
              <span className="label text-muted">Image file</span>
              <Button
                onClick={() => void pickImage('flash')}
                icon={<IconFolder size={14} />}
                disabled={busy}
              >
                {flashFile ? 'Choose another image' : 'Choose image'}
              </Button>
            </div>
          </div>
          {flashFile ? (
            <div className="mt-3 border border-rule p-3">
              <Facts
                items={[
                  { label: 'File', value: flashFile.name },
                  { label: 'Size', value: formatBytes(flashFile.size) },
                  { label: 'Path', value: flashFile.path },
                  { label: 'SHA-256', value: flashFile.sha256 },
                ]}
              />
            </div>
          ) : null}
          <div className="mt-4">
            <Button
              variant="primary"
              onClick={() => setPending({ kind: 'flash' })}
              disabled={busy || !flashFile || !/^[a-zA-Z0-9_]+$/.test(partition.trim())}
            >
              Review and flash
            </Button>
            {!flashFile ? (
              <p className="mt-2 text-[12px] leading-4 text-muted">
                Choose an image file to enable flashing.
              </p>
            ) : null}
          </div>
        </Section>

        <Section
          title="Temporary boot"
          description="Sends an image over USB and boots it once without writing it to a partition. A reboot returns to the installed system."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => void pickImage('boot')}
              icon={<IconFolder size={14} />}
              disabled={busy}
            >
              {bootFile ? 'Choose another image' : 'Choose boot image'}
            </Button>
            <Button
              variant="primary"
              onClick={() => setPending({ kind: 'boot' })}
              disabled={busy || !bootFile}
              icon={<IconPlay size={13} />}
            >
              Boot image once
            </Button>
          </div>
          {bootFile ? (
            <div className="mt-3 border border-rule p-3">
              <Facts
                items={[
                  { label: 'File', value: bootFile.name },
                  { label: 'Size', value: formatBytes(bootFile.size) },
                  { label: 'SHA-256', value: bootFile.sha256 },
                ]}
              />
            </div>
          ) : null}
        </Section>

        <Section title="Reboot" description="Leave fastboot mode.">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Target" htmlFor="reboot-target" className="w-44">
              <Select
                id="reboot-target"
                value={rebootTarget}
                onChange={(event) => setRebootTarget(event.target.value as typeof rebootTarget)}
              >
                <option value="system">System</option>
                <option value="bootloader">Bootloader</option>
                <option value="recovery">Recovery</option>
              </Select>
            </Field>
            <Button onClick={() => void reboot()} disabled={busy}>
              {busy ? 'Working...' : 'Reboot'}
            </Button>
          </div>
        </Section>

        <Section
          title="Bootloader lock state"
          description="Unlocking or locking erases all user data. The device may also ask for confirmation on screen."
        >
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => setPending({ kind: 'unlock' })}
              disabled={busy}
            >
              Unlock bootloader
            </Button>
            <Button onClick={() => setPending({ kind: 'lock' })} disabled={busy}>
              Lock bootloader
            </Button>
          </div>
        </Section>

        <Section
          title="Wipe user data"
          description="Runs fastboot -w: erases userdata and metadata. This cannot be undone."
        >
          <Button onClick={() => setPending({ kind: 'wipe' })} disabled={busy}>
            Wipe user data
          </Button>
        </Section>

        {actionError ? (
          <Section title="Last failure">
            <InlineNote tone="error">
              <span className="whitespace-pre-wrap break-words">{actionError}</span>
            </InlineNote>
          </Section>
        ) : null}

        {outcome ? (
          <Section title="Last result" actions={<CopyButton text={outcome.command} />}>
            <p className="text-[13px]">{outcome.message}</p>
            <p className="mt-1 break-all font-mono text-[12px] text-muted">{outcome.command}</p>
            {outcome.output ? (
              <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap break-words border border-rule p-3 font-mono text-[11px] leading-4">
                {outcome.output}
              </pre>
            ) : null}
          </Section>
        ) : null}
      </div>

      <TypedConfirmModal
        open={pending !== null}
        action={confirmAction}
        serial={serial}
        facts={confirmFacts}
        confirmLabel={confirmLabel}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={(typed) => {
          if (confirmDisabled) return
          void confirm(typed)
        }}
      />
    </div>
  )
}
