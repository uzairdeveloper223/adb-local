import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { parseScrcpyList } from '@shared/parsers'
import { buildScrcpyArgs, listActionArgs } from '@shared/scrcpy-options'
import { formatCommand } from '@shared/shell-quote'
import {
  err,
  ok,
  type Result,
  type ScrcpyListKind,
  type ScrcpySession,
  type ScrcpyState,
} from '@shared/types'
import { adbEnv } from './adb'
import { getBinaryPaths, isExecutable, isReadableFile } from './binaries'
import { failureText, runCommand } from './process'

type Listener = (sessions: ScrcpySession[]) => void

const MAX_LOG_LINES = 200
const MAX_SESSIONS = 20
const LIST_KINDS: readonly ScrcpyListKind[] = [
  'apps',
  'displays',
  'cameras',
  'camera-sizes',
  'encoders',
]

/** Supervises native scrcpy windows: each launch is one child process with its own argument vector. */
export class ScrcpyService {
  private sessions: ScrcpySession[] = []
  private readonly children = new Map<string, ChildProcess>()
  private readonly stopping = new Set<string>()
  private readonly listeners = new Set<Listener>()

  constructor(
    private readonly port: () => number,
    private readonly downloadDir: () => string,
  ) {}

  onSessions(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  list(): ScrcpySession[] {
    return this.sessions.map((session) => ({ ...session, log: [...session.log] }))
  }

  private changed(): void {
    const snapshot = this.list()
    for (const listener of this.listeners) listener(snapshot)
  }

  private appendLog(session: ScrcpySession, text: string): void {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trimEnd()
      if (!trimmed) continue
      session.log.push(trimmed)
    }
    if (session.log.length > MAX_LOG_LINES) {
      session.log.splice(0, session.log.length - MAX_LOG_LINES)
    }
  }

  private prune(): void {
    const ended = this.sessions.filter(
      (session) => session.status === 'stopped' || session.status === 'failed',
    )
    const excess = ended.length - MAX_SESSIONS
    if (excess > 0) {
      const remove = new Set(ended.slice(-excess).map((session) => session.id))
      this.sessions = this.sessions.filter((session) => !remove.has(session.id))
    }
  }

  launch(input: { serial: string; state: ScrcpyState }): Result<ScrcpySession> {
    const paths = getBinaryPaths()
    if (!isExecutable(paths.scrcpy)) {
      return err(
        'BINARY_MISSING',
        'The bundled scrcpy binary is missing. Run the binary fetch script or reinstall the app.',
        paths.scrcpy,
      )
    }
    if (!isReadableFile(paths.scrcpyServer)) {
      return err(
        'BINARY_MISSING',
        'The bundled scrcpy-server file is missing. Run the binary fetch script or reinstall the app.',
        paths.scrcpyServer,
      )
    }
    if (!isExecutable(paths.adb)) {
      return err('BINARY_MISSING', 'The bundled adb binary is missing.', paths.adb)
    }

    const args = buildScrcpyArgs(input.state, { serial: input.serial })
    const session: ScrcpySession = {
      id: randomUUID(),
      serial: input.serial,
      args,
      command: formatCommand('scrcpy', args),
      status: 'starting',
      startedAt: Date.now(),
      log: [],
    }
    this.sessions.unshift(session)
    this.prune()

    let child: ChildProcess
    try {
      child = spawn(paths.scrcpy, args, {
        shell: false,
        cwd: this.downloadDir(),
        env: {
          ...adbEnv(this.port()),
          ADB: paths.adb,
          SCRCPY_SERVER_PATH: paths.scrcpyServer,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      session.status = 'failed'
      session.error = error instanceof Error ? error.message : String(error)
      session.endedAt = Date.now()
      this.changed()
      return ok(this.list().find((s) => s.id === session.id) as ScrcpySession)
    }

    this.children.set(session.id, child)
    this.changed()

    child.stdout?.on('data', (chunk: Buffer) => {
      this.appendLog(session, chunk.toString('utf8'))
      this.changed()
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      this.appendLog(session, chunk.toString('utf8'))
      this.changed()
    })
    child.on('spawn', () => {
      if (session.status === 'starting') {
        session.status = 'running'
        this.changed()
      }
    })
    child.on('error', (error) => {
      this.children.delete(session.id)
      session.status = 'failed'
      session.error = error.message
      session.endedAt = Date.now()
      this.appendLog(session, error.message)
      this.prune()
      this.changed()
    })
    child.on('close', (code) => {
      this.children.delete(session.id)
      if (session.endedAt !== undefined) return
      const wasStopped = this.stopping.has(session.id)
      this.stopping.delete(session.id)
      session.exitCode = code
      session.endedAt = Date.now()
      if (wasStopped) {
        session.status = 'stopped'
      } else if (code === 0) {
        session.status = 'stopped'
      } else {
        session.status = 'failed'
        session.error =
          session.log[session.log.length - 1] ?? `scrcpy exited with code ${code ?? 'unknown'}.`
      }
      this.prune()
      this.changed()
    })

    return ok(this.list().find((s) => s.id === session.id) as ScrcpySession)
  }

  stop(id: string): Result<null> {
    const child = this.children.get(id)
    if (!child) return err('NOT_FOUND', 'That mirror session is not running.')
    this.stopping.add(id)
    child.kill('SIGTERM')
    setTimeout(() => {
      if (this.children.has(id)) child.kill('SIGKILL')
    }, 1500).unref()
    return ok(null)
  }

  stopAll(): void {
    for (const [id, child] of this.children) {
      this.stopping.add(id)
      child.kill('SIGTERM')
    }
  }

  async listAction(serial: string, kind: ScrcpyListKind): Promise<Result<string[]>> {
    if (!LIST_KINDS.includes(kind)) return err('INVALID_INPUT', 'Unknown scrcpy list kind.')
    const paths = getBinaryPaths()
    if (!isExecutable(paths.scrcpy))
      return err('BINARY_MISSING', 'The bundled scrcpy binary is missing.')
    const result = await runCommand(paths.scrcpy, listActionArgs(kind, serial), {
      env: { ...adbEnv(this.port()), ADB: paths.adb, SCRCPY_SERVER_PATH: paths.scrcpyServer },
      timeoutMs: 30_000,
    })
    if (!result.ok) {
      return err('PROCESS_FAILED', `Could not list ${kind} from the device.`, failureText(result))
    }
    return ok(parseScrcpyList(kind, result.stdout))
  }
}
