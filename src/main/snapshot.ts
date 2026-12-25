import type { AdbServerStatus, FastbootDevice, Snapshot } from '@shared/types'
import { listAdbDevices, serverStatus } from './adb'
import { getBinaryPaths, getRuntimeStatus, isExecutable } from './binaries'
import { listFastbootDevices } from './fastboot'

type Listener = (snapshot: Snapshot) => void

/**
 * Polls adb (~2 s) and fastboot (~4 s) for connected devices and broadcasts a
 * snapshot only when something changed. Also keeps the app's own adb server alive.
 */
export class SnapshotService {
  private snapshot: Snapshot
  private timer: NodeJS.Timeout | null = null
  private tick = 0
  private busy = false
  private readonly listeners = new Set<Listener>()

  constructor(
    private readonly port: number,
    private readonly intervalMs = 2000,
  ) {
    this.snapshot = {
      adb: [],
      fastboot: [],
      server: { running: false, port, mdnsAvailable: false },
      runtime: { binaries: [], binDir: '', binSource: 'dev', adbPort: port },
    }
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get(): Snapshot {
    return this.snapshot
  }

  async initialize(): Promise<void> {
    const runtime = await getRuntimeStatus(this.port)
    this.snapshot = { ...this.snapshot, runtime }
    await this.refresh(true)
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      void this.refresh()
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
    if (this.busy) return this.snapshot
    this.busy = true
    try {
      const tick = this.tick
      this.tick += 1
      const paths = getBinaryPaths()
      const hasAdb = isExecutable(paths.adb)
      let adb = this.snapshot.adb
      let fastboot: FastbootDevice[] = this.snapshot.fastboot
      let server: AdbServerStatus = {
        ...this.snapshot.server,
        port: this.port,
      }
      let mdnsBackend = this.snapshot.runtime.mdnsBackend

      if (hasAdb) {
        adb = await listAdbDevices(this.port)
      } else {
        adb = []
      }

      const doServer = full || tick % 2 === 0 || !hasAdb
      if (doServer) {
        server = hasAdb
          ? await serverStatus(this.port)
          : { running: false, port: this.port, mdnsAvailable: false }
        mdnsBackend = server.mdnsBackend
      }

      if (full || tick % 2 === 0) {
        fastboot = await listFastbootDevices()
      }

      const runtime = { ...this.snapshot.runtime, adbPort: this.port }
      if (mdnsBackend) runtime.mdnsBackend = mdnsBackend
      else if (runtime.mdnsBackend) delete runtime.mdnsBackend

      this.publish({ adb, fastboot, server, runtime })
      return this.snapshot
    } finally {
      this.busy = false
    }
  }
}
