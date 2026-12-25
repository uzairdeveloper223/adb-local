import { type ChildProcess, spawn } from 'node:child_process'
import { parseLogcatLine } from '@shared/parsers'
import { err, type LogcatEntry, ok, type Result } from '@shared/types'
import { adbEnv } from './adb'
import { getBinaryPaths, isExecutable } from './binaries'

type EntriesListener = (entries: LogcatEntry[]) => void
type EndedListener = (event: { reason: string }) => void

const MAX_BUFFER = 5000
const FLUSH_MS = 60

/** Streams `adb logcat -v threadtime` and delivers parsed entries in small batches. */
export class LogcatService {
  private child: ChildProcess | null = null
  private buffer: LogcatEntry[] = []
  private pending: LogcatEntry[] = []
  private partial = ''
  private counter = 0
  private flushTimer: NodeJS.Timeout | null = null
  private readonly entriesListeners = new Set<EntriesListener>()
  private readonly endedListeners = new Set<EndedListener>()
  private stopping = false

  constructor(private readonly port: () => number) {}

  onEntries(listener: EntriesListener): () => void {
    this.entriesListeners.add(listener)
    return () => this.entriesListeners.delete(listener)
  }

  onEnded(listener: EndedListener): () => void {
    this.endedListeners.add(listener)
    return () => this.endedListeners.delete(listener)
  }

  private flush(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    if (this.pending.length === 0) return
    const batch = this.pending
    this.pending = []
    this.buffer.push(...batch)
    if (this.buffer.length > MAX_BUFFER) {
      this.buffer.splice(0, this.buffer.length - MAX_BUFFER)
    }
    for (const listener of this.entriesListeners) listener(batch)
  }

  getBuffer(): LogcatEntry[] {
    return [...this.buffer]
  }

  start(serial: string): Result<null> {
    const paths = getBinaryPaths()
    if (!isExecutable(paths.adb)) return err('BINARY_MISSING', 'The bundled adb binary is missing.')
    if (this.child) this.stopInternal('restarted')

    this.partial = ''
    this.pending = []
    this.buffer = []
    this.stopping = false

    const child = spawn(paths.adb, ['-s', serial, 'logcat', '-v', 'threadtime'], {
      shell: false,
      env: adbEnv(this.port()),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.child = child

    const handleChunk = (text: string) => {
      this.partial += text
      const lines = this.partial.split('\n')
      this.partial = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.replace(/\r$/, '')
        if (!trimmed) continue
        this.counter += 1
        const entry = parseLogcatLine(trimmed, this.counter)
        if (entry) this.pending.push(entry)
      }
      if (this.pending.length > 0 && !this.flushTimer) {
        this.flushTimer = setTimeout(() => this.flush(), FLUSH_MS)
      }
    }

    child.stdout?.on('data', (chunk: Buffer) => handleChunk(chunk.toString('utf8')))
    child.stderr?.on('data', (chunk: Buffer) => handleChunk(chunk.toString('utf8')))
    child.on('error', (error) => {
      if (this.child !== child) return
      this.child = null
      this.flush()
      for (const listener of this.endedListeners) listener({ reason: error.message })
    })
    child.on('close', () => {
      if (this.child !== child) return
      this.child = null
      if (this.partial.trim()) {
        this.counter += 1
        const entry = parseLogcatLine(this.partial.trim(), this.counter)
        if (entry) this.pending.push(entry)
        this.partial = ''
      }
      this.flush()
      const reason = this.stopping ? 'stopped' : 'logcat ended'
      for (const listener of this.endedListeners) listener({ reason })
    })

    return ok(null)
  }

  private stopInternal(reason: string): void {
    const child = this.child
    if (!child) return
    this.child = null
    this.stopping = true
    child.kill('SIGTERM')
    this.flush()
    for (const listener of this.endedListeners) listener({ reason })
  }

  stop(): Result<null> {
    this.stopInternal('stopped')
    return ok(null)
  }

  dispose(): void {
    this.stopInternal('app closing')
  }
}
