import type { Device, DeviceProps, DeviceState, Result } from '@shared/types'
import { useEffect, useState } from 'react'
import { IconFolder, IconMirror, IconRefresh, IconTerminal } from '../components/Icons'
import { PageHeader } from '../components/Page'
import {
  Button,
  Empty,
  Facts,
  Field,
  InlineNote,
  Input,
  Section,
  Select,
  StatusPill,
} from '../components/ui'
import { formatStorage } from '../lib/format'
import { bridge, useApp } from '../lib/store'

function statePill(state: DeviceState, rawState: string) {
  const tone =
    state === 'device'
      ? 'solid'
      : state === 'unauthorized' || state === 'offline'
        ? 'dashed'
        : 'outline'
  return <StatusPill tone={tone}>{rawState || state}</StatusPill>
}

function stateGuidance(device: Device): string | null {
  switch (device.state) {
    case 'device':
      return null
    case 'unauthorized':
      return 'Device unauthorized. Unlock the phone, accept the "Allow USB debugging" prompt, then refresh. If no prompt appears, revoke USB debugging authorizations in Developer options and reconnect.'
    case 'offline':
      return 'Device offline. Reconnect the cable or toggle Wireless debugging on the phone, then refresh. If it stays offline, disconnect it and pair or connect again.'
    case 'no-permissions':
      return 'The system denied access to this USB device. Install the udev rules from Settings > USB access, unplug and replug the device, then refresh.'
    case 'recovery':
      return 'Device is in recovery mode. adb works here only if the recovery image allows it; reboot to system or use sideload from the bootloader.'
    case 'sideload':
      return 'Device is in adb sideload mode. Only sideload updates are accepted in this state.'
    case 'bootloader':
      return 'Device is in the bootloader. Use the Fastboot page to inspect or flash it.'
    default:
      return 'Device is not ready. Check the cable, the USB debugging prompt and the phone screen, then refresh.'
  }
}

export function DeviceView() {
  const snapshot = useApp((s) => s.snapshot)
  const selectedSerial = useApp((s) => s.selectedSerial)
  const setView = useApp((s) => s.setView)
  const refresh = useApp((s) => s.refresh)
  const notify = useApp((s) => s.notify)

  const adbDevices = snapshot?.adb ?? []
  const device = adbDevices.find((d) => d.serial === selectedSerial) ?? adbDevices[0]
  const [props, setProps] = useState<DeviceProps | null>(null)
  const [propsState, setPropsState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [busy, setBusy] = useState<string | null>(null)
  const [tcpPort, setTcpPort] = useState('5555')
  const [rebootMode, setRebootMode] = useState<
    '' | 'bootloader' | 'recovery' | 'fastboot' | 'sideload'
  >('')

  const serial = device?.serial
  const deviceState = device?.state

  useEffect(() => {
    setProps(null)
    setPropsState('idle')
    if (!serial || deviceState !== 'device') return
    let cancelled = false
    setPropsState('loading')
    void bridge()
      .getProps(serial)
      .then((result) => {
        if (cancelled) return
        if (result.ok) {
          setProps(result.value)
          setPropsState('idle')
        } else {
          setPropsState('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [serial, deviceState])

  if (!device) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader eyebrow="Device" title="No device connected" />
        <div className="flex-1 overflow-auto px-6 py-6">
          <Empty title="Connect an Android device">
            <p>
              Enable Developer options and USB debugging on the phone, then plug it in with a data
              cable. Accept the debugging prompt on the device. For wireless debugging, open Connect
              and pair with a code or QR code.
            </p>
            <div className="mt-4 flex gap-2">
              <Button variant="primary" onClick={() => setView('connect')}>
                Open Connect
              </Button>
              <Button onClick={() => void refresh()} icon={<IconRefresh size={14} />}>
                Refresh
              </Button>
            </div>
          </Empty>
          {snapshot && snapshot.adb.length === 0 && snapshot.fastboot.length > 0 ? (
            <p className="mt-4 text-[12px] leading-4 text-muted">
              {snapshot.fastboot.length} device{snapshot.fastboot.length === 1 ? ' is' : 's are'} in
              fastboot mode. Open Fastboot to manage{' '}
              {snapshot.fastboot.length === 1 ? 'it' : 'them'}.
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  const guidance = stateGuidance(device)
  const isReady = device.state === 'device'

  const reloadProps = () => {
    if (!isReady) return
    setPropsState('loading')
    void bridge()
      .getProps(device.serial)
      .then((result) => {
        if (result.ok) {
          setProps(result.value)
          setPropsState('idle')
        } else {
          setPropsState('error')
          notify('error', result.error.message, result.error.detail)
        }
      })
  }

  const run = async <T,>(
    label: string,
    action: () => Promise<Result<T>>,
    successNote?: (value: T) => string | null,
  ) => {
    setBusy(label)
    try {
      const result = await action()
      if (result.ok) {
        const raw = successNote ? successNote(result.value) : String(result.value ?? '')
        if (raw) notify('ok', raw)
      } else {
        notify('error', result.error.message, result.error.detail)
      }
    } finally {
      setBusy(null)
    }
  }

  const onScreenshot = () =>
    run(
      'screenshot',
      () => bridge().screenshot(device.serial),
      (path) => (path ? `Screenshot saved to ${path}` : 'Screenshot saved.'),
    )

  const onInstall = async () => {
    const picked = await bridge().pickApk()
    if (!picked.ok) {
      notify('error', picked.error.message, picked.error.detail)
      return
    }
    if (!picked.value) return
    setBusy('install')
    try {
      const result = await bridge().installApk(device.serial, picked.value)
      if (result.ok) notify('ok', result.value)
      else notify('error', result.error.message, result.error.detail)
      void refresh()
    } finally {
      setBusy(null)
    }
  }

  const onReboot = () =>
    run(
      'reboot',
      () => bridge().reboot(device.serial, rebootMode),
      (message) => message,
    )

  const onTcpip = () => {
    const port = Number.parseInt(tcpPort.trim(), 10)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      notify('error', 'Enter a TCP port between 1 and 65535.')
      return
    }
    void run(
      'tcpip',
      () => bridge().tcpip(device.serial, port),
      (message) => message,
    )
  }

  const title = props?.model || device.model || device.serial
  const storage = formatStorage(props?.storageTotalKb, props?.storageFreeKb)
  const battery =
    props?.batteryLevel !== undefined
      ? `${props.batteryLevel}%${props.batteryStatus ? `, ${props.batteryStatus}` : ''}`
      : undefined

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Device"
        title={title}
        description={
          <span className="font-mono text-[12px]">
            {device.serial} / {device.transport}
          </span>
        }
        actions={
          <>
            {statePill(device.state, device.rawState)}
            <Button onClick={() => void refresh()} icon={<IconRefresh size={14} />} variant="ghost">
              Refresh
            </Button>
          </>
        }
      />
      <div className="view-enter min-h-0 flex-1 overflow-auto">
        {guidance ? (
          <div className="border-b border-rule px-6 py-5">
            <InlineNote tone={device.state === 'device' ? 'info' : 'error'}>{guidance}</InlineNote>
            {device.state === 'bootloader' ? (
              <div className="mt-3">
                <Button onClick={() => setView('fastboot')}>Open Fastboot</Button>
              </div>
            ) : null}
          </div>
        ) : null}

        <Section
          title="Overview"
          description={
            propsState === 'loading'
              ? 'Reading device properties...'
              : propsState === 'error'
                ? 'Basic details from adb. Device properties could not be read; unlock the device and refresh details.'
                : 'Live values read from adb, getprop, dumpsys battery, df and wm size.'
          }
          actions={
            <Button
              size="sm"
              variant="ghost"
              onClick={reloadProps}
              disabled={!isReady || propsState === 'loading'}
            >
              Refresh details
            </Button>
          }
        >
          <Facts
            items={[
              { label: 'Serial', value: device.serial },
              { label: 'State', value: device.state },
              { label: 'Transport', value: device.transport },
              { label: 'Model', value: props?.model ?? device.model },
              { label: 'Product', value: device.product },
              { label: 'Device', value: device.device },
              {
                label: 'Android',
                value: props?.androidVersion
                  ? `${props.androidVersion} (API ${props.sdk ?? '?'})`
                  : undefined,
              },
              { label: 'ABI', value: props?.abi },
              { label: 'SoC', value: props?.soc },
              { label: 'Battery', value: battery },
              { label: 'Storage', value: storage },
              { label: 'Resolution', value: props?.screenResolution },
              {
                label: 'IP address',
                value: device.ip
                  ? `${device.ip}${device.port ? `:${device.port}` : ''}`
                  : undefined,
              },
              { label: 'Build', value: props?.buildFingerprint },
            ]}
          />
        </Section>

        <Section title="Actions" description="Quick operations on the selected device.">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => setView('mirror')}
              icon={<IconMirror size={14} />}
              disabled={!isReady}
            >
              Open Mirror
            </Button>
            <Button
              onClick={() => setView('shell')}
              icon={<IconTerminal size={14} />}
              disabled={!isReady}
            >
              Shell
            </Button>
            <Button onClick={() => setView('logcat')} disabled={!isReady}>
              Logcat
            </Button>
            <Button
              onClick={() => void onScreenshot()}
              disabled={!isReady || busy !== null}
              icon={<IconFolder size={14} />}
            >
              {busy === 'screenshot' ? 'Saving...' : 'Screenshot'}
            </Button>
            <Button onClick={() => void onInstall()} disabled={!isReady || busy !== null}>
              {busy === 'install' ? 'Installing...' : 'Install APK'}
            </Button>
          </div>
          <p className="mt-3 text-[12px] leading-4 text-muted">
            Screenshots are saved to the download folder. APK installs use adb install -r, which
            keeps app data.
          </p>
        </Section>

        {isReady ? (
          <>
            <Section
              title="Connection"
              description="Switch between USB and Wi-Fi, or disconnect a wireless device."
            >
              <div className="flex flex-wrap items-end gap-3">
                {device.transport === 'usb' ? (
                  <Field label="TCP port" htmlFor="tcpip-port" className="w-32">
                    <Input
                      id="tcpip-port"
                      value={tcpPort}
                      inputMode="numeric"
                      onChange={(event) =>
                        setTcpPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))
                      }
                    />
                  </Field>
                ) : null}
                {device.transport === 'usb' ? (
                  <Button onClick={onTcpip} disabled={busy !== null}>
                    {busy === 'tcpip' ? 'Enabling...' : 'Enable TCP/IP mode'}
                  </Button>
                ) : (
                  <>
                    <Button
                      onClick={() =>
                        void run(
                          'usb',
                          () => bridge().usb(device.serial),
                          (message) => message,
                        )
                      }
                      disabled={busy !== null}
                    >
                      {busy === 'usb' ? 'Switching...' : 'Switch to USB'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void run(
                          'disconnect',
                          () => bridge().disconnect(device.serial),
                          (message) => message ?? null,
                        )
                      }
                      disabled={busy !== null}
                    >
                      Disconnect
                    </Button>
                  </>
                )}
              </div>
              {device.transport === 'usb' ? (
                <p className="mt-3 max-w-[72ch] text-[12px] leading-4 text-muted">
                  adb tcpip restarts adbd in TCP mode on the chosen port. The phone and this
                  computer must be on the same network for a later wireless connection. Switching
                  back to USB needs a cable.
                </p>
              ) : null}
            </Section>

            <Section title="Reboot" description="Restart the device into another mode.">
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Mode" htmlFor="reboot-mode" className="w-56">
                  <Select
                    id="reboot-mode"
                    value={rebootMode}
                    onChange={(event) => setRebootMode(event.target.value as typeof rebootMode)}
                  >
                    <option value="">System</option>
                    <option value="bootloader">Bootloader</option>
                    <option value="recovery">Recovery</option>
                    <option value="fastboot">Fastboot (alias for bootloader)</option>
                    <option value="sideload">Sideload</option>
                  </Select>
                </Field>
                <Button onClick={() => void onReboot()} disabled={busy !== null}>
                  {busy === 'reboot' ? 'Rebooting...' : 'Reboot device'}
                </Button>
              </div>
              <p className="mt-3 text-[12px] leading-4 text-muted">
                Rebooting to bootloader moves the device to fastboot mode; it disappears from the
                adb list and appears under Fastboot.
              </p>
            </Section>
          </>
        ) : null}
      </div>
    </div>
  )
}
