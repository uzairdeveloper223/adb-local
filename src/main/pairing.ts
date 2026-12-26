import { type ChildProcess, spawn } from 'node:child_process'
import {
  err,
  ok,
  type PairingProgress,
  type PairingStep,
  type PairingStepStatus,
  type PairResult,
  type Result,
} from '@shared/types'
import { adbConnect, adbEnv, adbPair, formatHostPort, listAdbDevices, mdnsServices } from './adb'
import { getBinaryPaths } from './binaries'

export interface PairInput {
  code: string
  serviceName?: string
  host?: string
  port?: number
}

export interface PairQrHandlers {
  onOutput: (chunk: string) => void
  onExit: (event: { code: number | null; error?: string }) => void
}

type ProgressListener = (progress: PairingProgress) => void

function initialSteps(): PairingStep[] {
  return [
    { id: 'resolve', label: 'Find the pairing service', status: 'pending' },
    { id: 'pair', label: 'Pair with the device', status: 'pending' },
    { id: 'connect', label: 'Connect over Wi-Fi', status: 'pending' },
  ]
}

/** adb mDNS instances look like adb-R58M12ABCD-random; the first two parts identify the device family. */
function instanceFamily(instance: string): string {
  return instance.split('-').slice(0, 2).join('-')
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface PairingTimeouts {
  resolveMs: number
  connectMs: number
}

/**
 * Orchestrates wireless pairing:
 *   1. resolve the phone's pairing service (QR service name -> mDNS host:port)
 *   2. adb pair host:port code
 *   3. find the connect service, adb connect, confirm the device appears
 * A run is abandoned when cancel() bumps the run id or the timeout expires.
 */
export class PairingService {
  private progress: PairingProgress = {
    active: false,
    phase: 'idle',
    steps: initialSteps(),
    message: 'No pairing in progress.',
  }
  private readonly listeners = new Set<ProgressListener>()
  private runId = 0
  private runController: AbortController | null = null
  private qrChild: ChildProcess | null = null

  constructor(
    private readonly port: () => number,
    private readonly pollMs = 700,
    private readonly timeouts: PairingTimeouts = { resolveMs: 10_000, connectMs: 10_000 },
  ) {}

  onProgress(listener: ProgressListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getProgress(): PairingProgress {
    return this.progress
  }

  private emit(patch: Partial<PairingProgress>): void {
    this.progress = { ...this.progress, ...patch }
    for (const listener of this.listeners) listener(this.progress)
  }

  private setStep(id: PairingStep['id'], status: PairingStepStatus, detail?: string): void {
    const steps = this.progress.steps.map((step) =>
      step.id === id ? { ...step, status, ...(detail !== undefined ? { detail } : {}) } : step,
    )
    this.emit({ steps })
  }

  cancel(): void {
    this.runId += 1
    this.runController?.abort()
    this.runController = null
    this.emit({
      active: false,
      phase: 'idle',
      message: 'Pairing cancelled.',
      steps: this.progress.steps.map((step) =>
        step.status === 'active' ? { ...step, status: 'pending' } : step,
      ),
    })
  }

  private cancelled(id: number): boolean {
    return id !== this.runId
  }

  private fail(id: number, step: PairingStep['id'], message: string, detail?: string): PairResult {
    if (this.cancelled(id)) {
      return { paired: false, connected: false, message: 'Pairing cancelled.' }
    }
    this.setStep(step, 'failed', detail ?? message)
    this.emit({ active: false, phase: 'failed', message, error: message })
    return { paired: false, connected: false, message }
  }

  async pair(input: PairInput): Promise<PairResult> {
    this.runController?.abort()
    const controller = new AbortController()
    this.runController = controller
    this.runId += 1
    const id = this.runId
    this.emit({
      active: true,
      phase: 'resolving',
      steps: initialSteps(),
      message: input.serviceName
        ? 'Looking for the pairing service on the local network.'
        : `Pairing with ${formatHostPort(input.host ?? '', input.port ?? 0)}.`,
      ...(input.serviceName ? { serviceName: input.serviceName } : {}),
    })

    let address: string
    let instance: string | undefined

    if (input.serviceName) {
      this.setStep('resolve', 'active')
      const deadline = Date.now() + this.timeouts.resolveMs
      let pairingService: Awaited<ReturnType<typeof mdnsServices>>[number] | undefined
      while (Date.now() < deadline) {
        if (this.cancelled(id))
          return { paired: false, connected: false, message: 'Pairing cancelled.' }
        const services = await mdnsServices(this.port(), controller.signal)
        if (this.cancelled(id))
          return { paired: false, connected: false, message: 'Pairing cancelled.' }
        pairingService = services.find(
          (service) =>
            service.kind === 'pairing' &&
            service.instance.toLowerCase() === input.serviceName?.toLowerCase(),
        )
        if (pairingService) break
        await sleep(this.pollMs)
      }
      if (!pairingService) {
        return this.fail(
          id,
          'resolve',
          `No pairing service named "${input.serviceName}" was advertised. Keep the Wireless debugging pairing screen open, confirm both devices are on the same network, then try again.`,
        )
      }
      address = pairingService.host
      instance = pairingService.instance
      this.setStep('resolve', 'done', address)
      this.emit({ address, message: `Found the pairing service at ${address}.` })
    } else {
      address = formatHostPort(input.host ?? '', input.port ?? 0)
      instance = undefined
      this.setStep('resolve', 'skipped', 'Address entered directly.')
      this.emit({ address })
    }

    // Step 2: pair.
    this.emit({ phase: 'pairing', message: `Pairing with ${address}...` })
    this.setStep('pair', 'active', address)
    const pairResult = await adbPair(this.port(), address, input.code, controller.signal)
    if (this.cancelled(id))
      return { paired: false, connected: false, message: 'Pairing cancelled.' }
    if (!pairResult.ok) {
      return this.fail(
        id,
        'pair',
        pairResult.message,
        'Check that the pairing code is the six-digit code on the phone and that the pairing dialog is still open.',
      )
    }
    this.setStep('pair', 'done', pairResult.address)
    const guid = /\[guid=([^\]]+)\]/.exec(`${pairResult.raw.stdout}\n${pairResult.raw.stderr}`)?.[1]
    if (!instance && guid) instance = guid
    this.emit({ message: 'Paired. Looking for the connect service.' })

    // Step 3: connect.
    this.emit({ phase: 'connecting' })
    this.setStep('connect', 'active')
    const deadline = Date.now() + this.timeouts.connectMs
    const family = instance ? instanceFamily(instance) : undefined
    let lastAttemptFailed = false
    while (Date.now() < deadline) {
      if (this.cancelled(id))
        return { paired: false, connected: false, message: 'Pairing cancelled.' }
      const services = await mdnsServices(this.port(), controller.signal)
      if (this.cancelled(id))
        return { paired: false, connected: false, message: 'Pairing cancelled.' }
      const connectServices = services.filter((service) => service.kind === 'connect')
      const preferred =
        (family ? connectServices.find((s) => instanceFamily(s.instance) === family) : undefined) ??
        connectServices.find((s) => s.host.startsWith(address.split(':')[0] ?? '\u0000')) ??
        (connectServices.length === 1 ? connectServices[0] : undefined)

      if (preferred) {
        const connectResult = await adbConnect(
          this.port(),
          preferred.host,
          preferred.port,
          controller.signal,
        )
        if (this.cancelled(id))
          return { paired: false, connected: false, message: 'Pairing cancelled.' }
        if (connectResult.ok) {
          // Confirm that adb lists the device; auto-connect may already have done it.
          const devices = await listAdbDevices(this.port(), controller.signal)
          if (this.cancelled(id))
            return { paired: false, connected: false, message: 'Pairing cancelled.' }
          const device = devices.find(
            (d) => d.ip === preferred.host || d.serial === preferred.address,
          )
          const serial = device?.serial ?? preferred.address
          this.setStep('connect', 'done', serial)
          this.emit({
            active: false,
            phase: 'connected',
            address: serial,
            message: `Connected to ${serial}.`,
          })
          return {
            paired: true,
            connected: true,
            address: serial,
            deviceSerial: serial,
            message: `Connected to ${serial}.`,
          }
        }
        lastAttemptFailed = true
      }
      await sleep(this.pollMs)
    }

    if (lastAttemptFailed) {
      return this.fail(
        id,
        'connect',
        'The device paired, but connecting failed. Enter the IP address and port shown on the Wireless debugging screen to connect manually.',
      )
    }
    // Paired but no connect service was advertised. This is not a pairing failure.
    this.setStep('connect', 'failed', 'No connect service advertised')
    const message =
      'Paired, but no wireless debugging connect service was found. Open the Wireless debugging screen and connect with the IP address and port it shows.'
    this.emit({ active: false, phase: 'failed', message, error: message })
    return { paired: true, connected: false, address, message }
  }

  /** Android 17 / adb 37: show a terminal QR that the phone scans. Output is streamed raw. */
  startPairQr(handlers: PairQrHandlers): Result<null> {
    if (this.qrChild) return err('CONFLICT', 'A pairing QR is already being shown.')
    const paths = getBinaryPaths()
    const child = spawn(paths.adb, ['pair', '--qr'], {
      shell: false,
      env: adbEnv(this.port()),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.qrChild = child
    let spawnError: string | undefined
    child.stdout?.on('data', (chunk: Buffer) => handlers.onOutput(chunk.toString('utf8')))
    child.stderr?.on('data', (chunk: Buffer) => handlers.onOutput(chunk.toString('utf8')))
    child.on('error', (error) => {
      spawnError = error.message
    })
    child.on('close', (code) => {
      if (this.qrChild === child) this.qrChild = null
      handlers.onExit(spawnError ? { code, error: spawnError } : { code })
    })
    return ok(null)
  }

  cancelPairQr(): void {
    const child = this.qrChild
    this.qrChild = null
    if (child) {
      child.kill('SIGTERM')
    }
  }

  dispose(): void {
    this.cancel()
    this.cancelPairQr()
  }
}
