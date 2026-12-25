import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { err, ok, type Result, type TerminalDataEvent, type TerminalExitEvent } from '@shared/types'
import { adbEnv } from './adb'
import { getBinaryPaths, isExecutable } from './binaries'

interface PtyLike {
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(signal?: string): void
  onData(callback: (data: string) => void): void
  onExit(callback: (event: { exitCode: number }) => void): void
}

interface Session {
  id: string
  serial: string
  mode: 'pty' | 'pipe'
  pty?: PtyLike
  child?: ChildProcess
  ended: boolean
}

type DataListener = (event: TerminalDataEvent) => void
type ExitListener = (event: TerminalExitEvent) => void

function stringEnv(port: number): Record<string, string> {
  const merged: Record<string, string> = { TERM: 'xterm-256color' }
  for (const [key, value] of Object.entries(adbEnv(port))) {
    if (typeof value === 'string') merged[key] = value
  }
  return merged
}

/**
 * Interactive `adb shell` sessions.
 * Prefers a real PTY via node-pty. If the native module cannot load, falls back to a
 * piped adb shell (no local echo or window-size handling, but commands still work).
 */
export class TerminalService {
  private readonly sessions = new Map<string, Session>()
  private readonly dataListeners = new Set<DataListener>()
  private readonly exitListeners = new Set<ExitListener>()
  private ptyAvailable: boolean | null = null

  constructor(private readonly port: () => number) {}

  onData(listener: DataListener): () => void {
    this.dataListeners.add(listener)
    return () => this.dataListeners.delete(listener)
  }

  onExit(listener: ExitListener): () => void {
    this.exitListeners.add(listener)
    return () => this.exitListeners.delete(listener)
  }

  private emitData(session: Session, data: string): void {
    if (!data) return
    const event: TerminalDataEvent = { id: session.id, data }
    for (const listener of this.dataListeners) listener(event)
  }

  private emitExit(session: Session, exitCode: number | null, error?: string): void {
    if (session.ended) return
    session.ended = true
    this.sessions.delete(session.id)
    const event: TerminalExitEvent = { id: session.id, exitCode, ...(error ? { error } : {}) }
    for (const listener of this.exitListeners) listener(event)
  }

  private async loadPty(): Promise<{ spawn: (...args: unknown[]) => PtyLike } | null> {
    if (this.ptyAvailable === false) return null
    try {
      const module = (await import('node-pty')) as unknown as {
        spawn?: (...args: unknown[]) => PtyLike
        default?: { spawn?: (...args: unknown[]) => PtyLike }
      }
      const spawnFn = module.spawn ?? module.default?.spawn
      if (typeof spawnFn !== 'function') {
        this.ptyAvailable = false
        return null
      }
      this.ptyAvailable = true
      return { spawn: spawnFn }
    } catch {
      this.ptyAvailable = false
      return null
    }
  }

  async open(serial: string): Promise<Result<{ id: string; mode: 'pty' | 'pipe' }>> {
    const paths = getBinaryPaths()
    if (!isExecutable(paths.adb)) {
      return err('BINARY_MISSING', 'The bundled adb binary is missing.')
    }
    const id = randomUUID()
    const env = stringEnv(this.port())
    const ptyModule = await this.loadPty()

    if (ptyModule) {
      try {
        const pty = ptyModule.spawn(paths.adb, ['-s', serial, 'shell'], {
          name: 'xterm-256color',
          cols: 100,
          rows: 28,
          cwd: homedir(),
          env,
        })
        const session: Session = { id, serial, mode: 'pty', pty, ended: false }
        this.sessions.set(id, session)
        pty.onData((data) => this.emitData(session, data))
        pty.onExit(({ exitCode }) => this.emitExit(session, exitCode))
        return ok({ id, mode: 'pty' })
      } catch {
        // Fall through to the pipe transport below.
      }
    }

    try {
      const child = spawn(paths.adb, ['-s', serial, 'shell'], {
        shell: false,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      const session: Session = { id, serial, mode: 'pipe', child, ended: false }
      this.sessions.set(id, session)
      child.stdout?.on('data', (chunk: Buffer) => this.emitData(session, chunk.toString('utf8')))
      child.stderr?.on('data', (chunk: Buffer) => this.emitData(session, chunk.toString('utf8')))
      child.on('error', (error) => this.emitExit(session, null, error.message))
      child.on('close', (code) => this.emitExit(session, code))
      return ok({ id, mode: 'pipe' })
    } catch (error) {
      return err(
        'PROCESS_FAILED',
        'Could not start an adb shell session.',
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  write(id: string, data: string): Result<null> {
    const session = this.sessions.get(id)
    if (!session) return err('NOT_FOUND', 'Shell session has ended.')
    if (session.pty) session.pty.write(data)
    else session.child?.stdin?.write(data)
    return ok(null)
  }

  resize(id: string, cols: number, rows: number): Result<null> {
    const session = this.sessions.get(id)
    if (!session) return err('NOT_FOUND', 'Shell session has ended.')
    try {
      session.pty?.resize(cols, rows)
    } catch {
      // A resize right as the process exits is harmless.
    }
    return ok(null)
  }

  close(id: string): Result<null> {
    const session = this.sessions.get(id)
    if (!session) return ok(null)
    this.kill(session)
    return ok(null)
  }

  private kill(session: Session): void {
    try {
      if (session.pty) session.pty.kill()
      else session.child?.kill('SIGTERM')
    } catch {
      // Already gone.
    }
  }

  closeAll(): void {
    for (const session of this.sessions.values()) this.kill(session)
    this.sessions.clear()
  }
}
