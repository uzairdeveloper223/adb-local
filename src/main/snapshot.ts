import type { AdbServerStatus, FastbootDevice, Snapshot } from '@shared/types'
import { listAdbDevices, serverStatus } from './adb'
import { getBinaryPaths, getRuntimeStatus, isExecutable } from './binaries'
import { listFastbootDevices } from './fastboot'

type Listener = (snapshot: Snapshot) => void

interface QueuedRefresh {
  full: boolean
  waiters: Array<{
    resolve: (snapshot: Snapshot) => void
    reject: (error: unknown) => void
  }>
}

/**
 * Polls adb (~2 s) and fastboot (~4 s) for connected devices and broadcasts a
 * snapshot only when something changed. Requests that arrive while a poll is
 * running are coalesced into one follow-up poll, and every caller resolves
 * with the snapshot from that follow-up poll (never the stale one).
 */
export class SnapshotService {
  private snapshot: Snapshot
  private timer: NodeJS.Timeout | null = null
  private tick = 0
  private busy = false
  private queued: QueuedRefresh | null = null
  private readonly listeners = new Set<Listener>()

  constructor(
    private readonly port: () => number,
    private readonly intervalMs = 2000,
  ) {
    const initialPort = port()
    this.snapshot = {
      adb: [],
      fastboot: [],
      server: { running: false, port: initialPort, mdnsAvailable: false },
      runtime: { binaries: [], binDir: '', binSource: 'dev', adbPort: initialPort },
    }
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get(): Snapshot {
    return this.snapshot
  }

  /** Re-read runtime details (binary versions, port) and device lists. */
  async initialize(): Promise<void> {
    const runtime = await getRuntimeStatus(this.port())
    this.publish({ ...this.snapshot, runtime })
    await this.refresh(true)
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      void this.refresh().catch(() => undefined)
    }, this.intervalMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private publish(next: Snapshot): void {
    if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return
    this.snapshot = next
    for (const listener of this.listeners) listener(next)
  }

  /** Refresh device lists now. `full` also refreshes server status and fastboot. */
  async refresh(full = false): Promise<Snapshot> {
    if (this.busy) {
      return new Promise<Snapshot>((resolve, reject) => {
        if (!this.queued) {
          this.queued = { full, waiters: [] }
        } else {
          this.queued.full = this.queued.full || full
        }
        this.queued.waiters.push({ resolve, reject })
      })
    }
    this.busy = true
    try {
      await this.poll(full)
      while (this.queued) {
        const next = this.queued
        this.queued = null
        try {
          await this.poll(next.full)
        } catch (error) {
          for (const waiter of next.waiters) waiter.reject(error)
          throw error
        }
        for (const waiter of next.waiters) waiter.resolve(this.snapshot)
      }
      return this.snapshot
    } catch (error) {
      const queued = this.queued
      this.queued = null
      if (queued) {
        for (const waiter of queued.waiters) waiter.reject(error)
      }
      throw error
    } finally {
      this.busy = false
    }
  }

  private async poll(full: boolean): Promise<void> {
    const tick = this.tick
    this.tick += 1
    const port = this.port()
    const paths = getBinaryPaths()
    const hasAdb = isExecutable(paths.adb)
    let adb = this.snapshot.adb
    let fastboot: FastbootDevice[] = this.snapshot.fastboot
    let server: AdbServerStatus = { ...this.snapshot.server, port }
    let mdnsBackend = this.snapshot.runtime.mdnsBackend

    if (hasAdb) {
      adb = await listAdbDevices(port)
    } else {
      adb = []
    }

    const doServer = full || tick % 2 === 0 || !hasAdb
    if (doServer) {
      server = hasAdb ? await serverStatus(port) : { running: false, port, mdnsAvailable: false }
      mdnsBackend = server.mdnsBackend
    }

    if (full || tick % 2 === 0) {
      fastboot = await listFastbootDevices()
    }

    const runtime = { ...this.snapshot.runtime, adbPort: port }
    if (mdnsBackend) runtime.mdnsBackend = mdnsBackend
    else if (runtime.mdnsBackend) delete runtime.mdnsBackend

    this.publish({ adb, fastboot, server, runtime })
  }
}
