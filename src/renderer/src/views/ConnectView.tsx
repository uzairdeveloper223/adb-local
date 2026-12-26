import { parseAnsi } from '@shared/ansi'
import { parseAdbQrPayload } from '@shared/pairing-qr'
import type { MdnsService, PairingStepStatus } from '@shared/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconCamera, IconLink, IconQr, IconRefresh, IconWifi } from '../components/Icons'
import { PageHeader } from '../components/Page'
import { Button, Empty, Facts, Field, InlineNote, Input, StatusPill, Tabs } from '../components/ui'
import { parseHostPort } from '../lib/format'
import { decodeQrFromBlob, decodeQrFromImageData } from '../lib/qr'
import { bridge, useApp } from '../lib/store'

type ConnectTab = 'phone-qr' | 'code' | 'pc-qr' | 'address'

const STEP_LABEL: Record<PairingStepStatus, string> = {
  pending: 'Waiting',
  active: 'Working',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
}

function stepTone(status: PairingStepStatus): 'solid' | 'outline' | 'dashed' {
  if (status === 'done') return 'solid'
  if (status === 'failed' || status === 'active') return 'outline'
  return 'dashed'
}

function PairingPanel() {
  const pairing = useApp((s) => s.pairing)
  if (!pairing) return null
  return (
    <div className="border border-rule p-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label text-muted">Pairing progress</span>
        {pairing.active ? (
          <Button size="sm" variant="ghost" onClick={() => void bridge().pairCancel()}>
            Cancel
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-[13px]">{pairing.message}</p>
      <ol className="mt-3 flex flex-col gap-2">
        {pairing.steps.map((step, index) => (
          <li key={step.id} className="flex flex-wrap items-center gap-2">
            <span className="label w-5 text-muted">{index + 1}</span>
            <StatusPill tone={stepTone(step.status)}>{STEP_LABEL[step.status]}</StatusPill>
            <span className="text-[13px]">{step.label}</span>
            {step.detail ? (
              <span className="font-mono text-[12px] text-muted">{step.detail}</span>
            ) : null}
          </li>
        ))}
      </ol>
      {pairing.error ? (
        <div className="mt-3">
          <InlineNote tone="error">{pairing.error}</InlineNote>
        </div>
      ) : null}
    </div>
  )
}

function usePairingStart() {
  const notify = useApp((s) => s.notify)
  const refresh = useApp((s) => s.refresh)
  return useCallback(
    async (input: { code: string; serviceName?: string; host?: string; port?: number }) => {
      const result = await bridge().pairStart(input)
      if (!result.ok) {
        notify('error', result.error.message, result.error.detail)
      } else if (result.value.connected) {
        notify('ok', result.value.message)
      } else if (result.value.paired) {
        notify('info', result.value.message)
      }
      void refresh()
    },
    [notify, refresh],
  )
}

function PhoneQrPanel() {
  const startPairing = usePairingStart()
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [qrError, setQrError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const runningRef = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const stopCamera = useCallback(() => {
    runningRef.current = false
    streamRef.current?.getTracks().forEach((track) => {
      track.stop()
    })
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }, [])

  const handlePayload = useCallback(
    (text: string) => {
      const parsed = parseAdbQrPayload(text)
      if (!parsed.ok) {
        setQrError(parsed.error)
        return
      }
      setQrError(null)
      void startPairing({ code: parsed.value.code, serviceName: parsed.value.serviceName })
    },
    [startPairing],
  )

  const scanLoop = useCallback(
    (video: HTMLVideoElement) => {
      if (!runningRef.current) return
      if (video.readyState >= 2 && video.videoWidth > 0) {
        const width = Math.min(720, video.videoWidth)
        const height = Math.round((video.videoHeight / video.videoWidth) * width)
        if (!canvasRef.current) canvasRef.current = document.createElement('canvas')
        const canvas = canvasRef.current
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (context) {
          context.drawImage(video, 0, 0, width, height)
          const imageData = context.getImageData(0, 0, width, height)
          void decodeQrFromImageData(imageData).then((text) => {
            if (text && runningRef.current) {
              stopCamera()
              handlePayload(text)
            }
          })
        }
      }
      setTimeout(() => {
        if (runningRef.current && videoRef.current) scanLoop(videoRef.current)
      }, 250)
    },
    [handlePayload, stopCamera],
  )

  const startCamera = async () => {
    setCameraError(null)
    setQrError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable. Use "Decode image" with a screenshot of the QR code.',
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      })
      streamRef.current = stream
      runningRef.current = true
      setCameraOn(true)
      // Wait for the video element to be rendered, then attach the stream.
      setTimeout(() => {
        const video = videoRef.current
        if (!video || !streamRef.current) return
        video.srcObject = streamRef.current
        void video
          .play()
          .then(() => {
            if (videoRef.current) scanLoop(videoRef.current)
          })
          .catch(() => {
            setCameraError('The camera stream could not start. Use "Decode image" instead.')
            stopCamera()
          })
      }, 0)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setCameraError(
        `No camera access: ${message}. On a desktop without a webcam, use "Decode image".`,
      )
      stopCamera()
    }
  }

  useEffect(() => {
    return () => {
      runningRef.current = false
      streamRef.current?.getTracks().forEach((track) => {
        track.stop()
      })
    }
  }, [])

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setQrError(null)
    setCameraError(null)
    const text = await decodeQrFromBlob(file)
    if (!text) {
      setQrError(
        'No QR code was found in that image. Use a sharp, uncropped screenshot of the pairing QR code.',
      )
      return
    }
    handlePayload(text)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="border border-rule p-4">
          <span className="label text-muted">On this computer</span>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-4 text-[13px]">
            <li>
              On the phone, open Settings {'>'} Developer options {'>'} Wireless debugging.
            </li>
            <li>Tap "Pair device with QR code". The phone shows a QR code.</li>
            <li>Scan it with the webcam here, or upload a screenshot with Decode image.</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => (cameraOn ? stopCamera() : void startCamera())}
              icon={<IconCamera size={14} />}
            >
              {cameraOn ? 'Stop camera' : 'Start camera'}
            </Button>
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[2px] border border-rule-strong px-3 text-[13px] font-medium transition-colors hover:border-fg hover:bg-fg hover:text-surface">
              Decode image
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  void onFile(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
            </label>
          </div>
          {cameraError ? (
            <div className="mt-3">
              <InlineNote tone="error">{cameraError}</InlineNote>
            </div>
          ) : null}
          {qrError ? (
            <div className="mt-3">
              <InlineNote tone="error">{qrError}</InlineNote>
            </div>
          ) : null}
        </div>
        <div className="border border-rule bg-ink/5 p-4">
          <span className="label text-muted">Camera</span>
          {cameraOn ? (
            <video
              ref={videoRef}
              className="mt-2 aspect-video w-full border border-rule bg-ink object-contain"
              muted
              playsInline
            />
          ) : (
            <div className="mt-2 flex aspect-video w-full items-center justify-center border border-dashed border-rule-strong">
              <p className="max-w-[36ch] px-4 text-center text-[12px] leading-4 text-muted">
                Camera preview appears here. The pairing QR code is decoded on this computer only.
              </p>
            </div>
          )}
        </div>
      </div>
      <PairingPanel />
    </div>
  )
}

function CodePanel() {
  const startPairing = usePairingStart()
  const notify = useApp((s) => s.notify)
  const [code, setCode] = useState('')
  const [serviceName, setServiceName] = useState('')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('')

  const submit = async () => {
    const cleanCode = code.trim()
    if (!cleanCode) {
      notify('error', 'Enter the six-digit pairing code shown on the phone.')
      return
    }
    if (serviceName.trim()) {
      await startPairing({ code: cleanCode, serviceName: serviceName.trim() })
      return
    }
    const address = parseHostPort(host, port || '0')
    if (!address) {
      notify(
        'error',
        'Enter the IP address and pairing port shown on the Wireless debugging screen.',
      )
      return
    }
    await startPairing({ code: cleanCode, host: address.host, port: address.port })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-2xl border border-rule p-4">
        <span className="label text-muted">On the phone</span>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-4 text-[13px]">
          <li>
            Open Settings {'>'} Developer options {'>'} Wireless debugging.
          </li>
          <li>
            Tap "Pair device with pairing code". A six-digit code, an IP address and a port appear.
          </li>
          <li>
            Enter them here while that dialog is open. After pairing, keep the Wireless debugging
            screen on until connected.
          </li>
        </ol>
      </div>
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <Field label="Pairing code" htmlFor="pair-code" hint="Six digits from the pairing dialog.">
          <Input
            id="pair-code"
            value={code}
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ''))}
          />
        </Field>
        <Field
          label="Service name (optional)"
          htmlFor="pair-service"
          hint="From a QR payload field S:. Resolved over mDNS."
        >
          <Input
            id="pair-service"
            value={serviceName}
            autoComplete="off"
            placeholder="adb-R58M12ABCD-xxxxx"
            onChange={(event) => setServiceName(event.target.value)}
          />
        </Field>
        <Field label="IP address" htmlFor="pair-host" hint="Ignored when a service name is set.">
          <Input
            id="pair-host"
            value={host}
            autoComplete="off"
            placeholder="192.168.1.42"
            onChange={(event) => setHost(event.target.value)}
          />
        </Field>
        <Field label="Pairing port" htmlFor="pair-port">
          <Input
            id="pair-port"
            value={port}
            inputMode="numeric"
            autoComplete="off"
            placeholder="37xxx"
            onChange={(event) => setPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
          />
        </Field>
      </div>
      <div>
        <Button variant="primary" onClick={() => void submit()} icon={<IconLink size={14} />}>
          Pair device
        </Button>
      </div>
      <PairingPanel />
    </div>
  )
}

/** Renders SGR colours (the adb QR uses white-on-black blocks) instead of raw escape codes. */
function AnsiOutput({ text }: { text: string }) {
  const segments = useMemo(() => {
    let offset = 0
    return parseAnsi(text).map((segment) => {
      const item = { key: offset, text: segment.text, style: segment.style }
      offset += segment.text.length
      return item
    })
  }, [text])
  return (
    <>
      {segments.map((segment) => {
        const style = segment.style
        if (!style) return <span key={segment.key}>{segment.text}</span>
        return (
          <span
            key={segment.key}
            style={{
              color: style.fg,
              backgroundColor: style.bg,
              fontWeight: style.bold ? 700 : undefined,
            }}
          >
            {segment.text}
          </span>
        )
      })}
    </>
  )
}

function PcQrPanel() {
  const output = useApp((s) => s.pairQrOutput)
  const exit = useApp((s) => s.pairQrExit)
  const reset = useApp((s) => s.resetPairQr)
  const notify = useApp((s) => s.notify)
  const [running, setRunning] = useState(false)
  const preRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    return window.adbLocal.onPairQrExit(() => setRunning(false))
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: output re-runs the scroll after new chunks render.
  useEffect(() => {
    if (preRef.current) preRef.current.scrollTop = preRef.current.scrollHeight
  }, [output])

  const start = async () => {
    reset()
    const result = await bridge().pairQrStart()
    if (result.ok) {
      setRunning(true)
    } else {
      notify('error', result.error.message, result.error.detail)
    }
  }

  const cancel = async () => {
    await bridge().pairQrCancel()
    setRunning(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-2xl border border-rule p-4">
        <span className="label text-muted">With an Android 17+ phone</span>
        <p className="mt-2 text-[13px]">
          This computer shows a pairing QR code in the terminal output below. On the phone, open
          Wireless debugging and use "Pair device with QR code" to scan the screen. The phone must
          be on Android 17 or newer and this computer shows the QR from the bundled adb 37.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={() => void start()}
            disabled={running}
            icon={<IconQr size={14} />}
          >
            {running ? 'QR is showing' : 'Show pairing QR'}
          </Button>
          {running ? (
            <Button variant="ghost" onClick={() => void cancel()}>
              Cancel
            </Button>
          ) : null}
        </div>
      </div>
      {exit ? (
        <InlineNote tone={exit.code === 0 ? 'info' : 'error'}>
          {exit.code === 0
            ? 'adb pair --qr exited normally. Refresh the device list or check Connect for the new device.'
            : `adb pair --qr exited with code ${exit.code ?? 'unknown'}${exit.error ? `: ${exit.error}` : ''}`}
        </InlineNote>
      ) : null}
      <section aria-label="adb pair --qr output" className="min-w-0">
        <pre
          ref={preRef}
          className="overflow-auto border border-rule bg-transparent p-3 font-mono text-[11px] leading-[1.2]"
        >
          {output ? <AnsiOutput text={output} /> : 'The QR code and adb output will appear here.'}
        </pre>
      </section>
    </div>
  )
}

function AddressPanel() {
  const notify = useApp((s) => s.notify)
  const refresh = useApp((s) => s.refresh)
  const snapshot = useApp((s) => s.snapshot)
  const [host, setHost] = useState('')
  const [port, setPort] = useState('5555')
  const [services, setServices] = useState<MdnsService[]>([])
  const [listing, setListing] = useState(false)
  const [tcpipPort, setTcpipPort] = useState('5555')
  const [usbSerial, setUsbSerial] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const loadServices = useCallback(async () => {
    setListing(true)
    const result = await bridge().listMdnsServices()
    setListing(false)
    if (result.ok) setServices(result.value)
    else notify('error', result.error.message, result.error.detail)
  }, [notify])

  useEffect(() => {
    void loadServices()
  }, [loadServices])

  const usbDevices = (snapshot?.adb ?? []).filter(
    (d) => d.state === 'device' && d.transport === 'usb',
  )
  const effectiveUsb = usbSerial || usbDevices[0]?.serial || ''

  const connectTo = async (targetHost: string, targetPort: number) => {
    setBusy(`connect:${targetHost}:${targetPort}`)
    const result = await bridge().connect(targetHost, targetPort)
    setBusy(null)
    if (result.ok) notify('ok', result.value)
    else notify('error', result.error.message, result.error.detail)
    void refresh()
  }

  const onManualConnect = () => {
    const address = parseHostPort(host, port)
    if (!address) {
      notify('error', 'Enter the IP address and port shown on the phone Wireless debugging screen.')
      return
    }
    void connectTo(address.host, address.port)
  }

  const onTcpip = async () => {
    const tcpPort = Number.parseInt(tcpipPort, 10)
    if (!effectiveUsb) {
      notify('error', 'Connect a USB device first.')
      return
    }
    if (!Number.isInteger(tcpPort) || tcpPort < 1 || tcpPort > 65535) {
      notify('error', 'Enter a TCP port between 1 and 65535.')
      return
    }
    setBusy('tcpip')
    const result = await bridge().tcpip(effectiveUsb, tcpPort)
    setBusy(null)
    if (result.ok) notify('ok', result.value)
    else notify('error', result.error.message, result.error.detail)
    void refresh()
  }

  const onDisconnectAll = async () => {
    setBusy('disconnect')
    const result = await bridge().disconnect()
    setBusy(null)
    if (result.ok) notify('ok', result.value)
    else notify('error', result.error.message, result.error.detail)
    void refresh()
  }

  const mdnsBackend = snapshot?.server.mdnsBackend
  const mdnsAvailable = snapshot?.server.mdnsAvailable

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="border border-rule p-4">
          <span className="label text-muted">Manual connect</span>
          <p className="mt-2 text-[12px] leading-4 text-muted">
            Enter the IP address and port from the Wireless debugging screen. This is the fallback
            when mDNS discovery is blocked by the network.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="IP address" htmlFor="connect-host" className="min-w-44 flex-1">
              <Input
                id="connect-host"
                value={host}
                autoComplete="off"
                placeholder="192.168.1.42"
                onChange={(event) => setHost(event.target.value)}
              />
            </Field>
            <Field label="Port" htmlFor="connect-port" className="w-28">
              <Input
                id="connect-port"
                value={port}
                inputMode="numeric"
                autoComplete="off"
                onChange={(event) => setPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
              />
            </Field>
            <Button
              variant="primary"
              onClick={onManualConnect}
              disabled={busy !== null}
              icon={<IconWifi size={14} />}
            >
              {busy?.startsWith('connect:') ? 'Connecting...' : 'Connect'}
            </Button>
          </div>
        </div>
        <div className="border border-rule p-4">
          <span className="label text-muted">USB to TCP/IP</span>
          <p className="mt-2 text-[12px] leading-4 text-muted">
            Switch a USB-connected phone to wireless adb on the given port, then unplug it and
            connect to its IP address.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="USB device" htmlFor="tcpip-device" className="min-w-44 flex-1">
              <select
                id="tcpip-device"
                value={effectiveUsb}
                onChange={(event) => setUsbSerial(event.target.value)}
                disabled={usbDevices.length === 0}
                className="h-8 w-full rounded-[2px] border border-rule-strong bg-transparent px-2 font-mono text-[12px] focus:border-fg disabled:opacity-40"
              >
                {usbDevices.length === 0 ? <option value="">No USB device</option> : null}
                {usbDevices.map((d) => (
                  <option key={d.serial} value={d.serial}>
                    {d.model ? `${d.model} (${d.serial})` : d.serial}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Port" htmlFor="tcpip-port" className="w-28">
              <Input
                id="tcpip-port"
                value={tcpipPort}
                inputMode="numeric"
                onChange={(event) =>
                  setTcpipPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))
                }
              />
            </Field>
            <Button onClick={() => void onTcpip()} disabled={busy !== null || !effectiveUsb}>
              {busy === 'tcpip' ? 'Enabling...' : 'Enable TCP/IP'}
            </Button>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="label text-muted">Discovered services (mDNS)</h2>
            <p className="mt-1 text-[12px] leading-4 text-muted">
              Pairing and connect endpoints advertised on this network. The backend is{' '}
              <span className="font-mono">
                {mdnsBackend ?? (mdnsAvailable ? 'available' : 'not reported')}
              </span>
              . If the list stays empty, allow UDP 5353 in the firewall or use manual connect.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => void loadServices()}
              disabled={listing}
              icon={<IconRefresh size={13} />}
            >
              {listing ? 'Scanning...' : 'Scan mDNS'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void onDisconnectAll()}
              disabled={busy !== null}
            >
              Disconnect all
            </Button>
          </div>
        </div>
        {services.length === 0 ? (
          <Empty title="No services advertised">
            <p>
              Keep the phone's Wireless debugging screen open while scanning. Many guest and
              corporate networks block multicast DNS between clients.
            </p>
          </Empty>
        ) : (
          <ul className="border-t border-rule">
            {services.map((service) => (
              <li
                key={`${service.instance}-${service.host}-${service.port}`}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-1 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={service.kind === 'connect' ? 'solid' : 'outline'}>
                      {service.kind === 'pairing'
                        ? 'pairing'
                        : service.kind === 'connect'
                          ? 'connect'
                          : 'other'}
                    </StatusPill>
                    <span className="break-all font-mono text-[12px]">{service.instance}</span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    {service.host}:{service.port} / {service.serviceType}
                  </p>
                </div>
                {service.kind === 'connect' ? (
                  <Button
                    size="sm"
                    onClick={() => void connectTo(service.host, service.port)}
                    disabled={busy !== null}
                  >
                    {busy === `connect:${service.host}:${service.port}`
                      ? 'Connecting...'
                      : 'Connect'}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border border-rule p-4">
        <span className="label text-muted">Troubleshooting</span>
        <Facts
          items={[
            {
              label: 'ADB server',
              value: snapshot?.server
                ? `${snapshot.server.running ? 'running' : 'stopped'} on port ${snapshot.server.port}`
                : 'not loaded',
            },
            {
              label: 'mDNS backend',
              value: mdnsBackend ?? (mdnsAvailable ? 'available' : 'not reported'),
            },
          ]}
        />
        <ul className="mt-3 list-disc pl-5 text-[12px] leading-5 text-muted">
          <li>
            If mDNS lists no services, keep the phone and this computer on the same Wi-Fi network.
            Guest and corporate networks often enable client isolation, which blocks multicast
            traffic on UDP 5353. Manual connect with the IP address and port from Wireless debugging
            still works.
          </li>
          <li>
            If the ADB server is stopped, restart it from Settings. Changing the private port there
            restarts the server automatically.
          </li>
          <li>
            adb cannot unpair a phone. To forget this computer, open Wireless debugging on the
            phone, tap the saved device name and choose Forget, then pair again.
          </li>
        </ul>
      </div>
    </div>
  )
}

export function ConnectView() {
  const [tab, setTab] = useState<ConnectTab>('phone-qr')
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        eyebrow="Connect"
        title="Wireless pairing and connect"
        description="Pair an Android 11+ phone over Wi-Fi once, then connect to its wireless debugging port."
      />
      <Tabs
        label="Connection method"
        value={tab}
        onChange={(id) => setTab(id as ConnectTab)}
        tabs={[
          { id: 'phone-qr', label: 'Phone QR' },
          { id: 'code', label: 'Pairing code' },
          { id: 'pc-qr', label: 'QR from computer' },
          { id: 'address', label: 'Address and mDNS' },
        ]}
      />
      <div className="view-enter min-h-0 flex-1 overflow-auto p-6">
        {tab === 'phone-qr' ? <PhoneQrPanel /> : null}
        {tab === 'code' ? <CodePanel /> : null}
        {tab === 'pc-qr' ? <PcQrPanel /> : null}
        {tab === 'address' ? <AddressPanel /> : null}
      </div>
    </div>
  )
}
