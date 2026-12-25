import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { CommandResult } from '@shared/types'

export interface RunOptions {
  timeoutMs?: number
  env?: NodeJS.ProcessEnv
  cwd?: string
  input?: string
  maxChars?: number
}

const DEFAULT_TIMEOUT_MS = 20_000
const DEFAULT_MAX_CHARS = 4 * 1024 * 1024

/** Run a binary with an argument array (never a shell). Resolves with the captured result. */
export function runCommand(
  bin: string,
  args: string[],
  options: RunOptions = {},
): Promise<CommandResult> {
  return new Promise((resolvePromise) => {
    const startedAt = Date.now()
    const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS
    if (!existsSync(bin)) {
      resolvePromise({
        ok: false,
        code: null,
        stdout: '',
        stderr: '',
        durationMs: 0,
        error: `Executable not found: ${bin}`,
      })
      return
    }

    let child: ChildProcess
    try {
      child = spawn(bin, args, {
        shell: false,
        env: options.env ?? process.env,
        ...(options.cwd ? { cwd: options.cwd } : {}),
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolvePromise({
        ok: false,
        code: null,
        stdout: '',
        stderr: '',
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      return
    }

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let spawnError: string | undefined
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < maxChars) stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < maxChars) stderr += chunk.toString('utf8')
    })

    child.on('error', (error) => {
      spawnError = error.message
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      const result: CommandResult = {
        ok: !spawnError && !timedOut && code === 0,
        code,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
      }
      if (timedOut) result.timedOut = true
      if (spawnError) result.error = spawnError
      resolvePromise(result)
    })

    if (options.input !== undefined) {
      child.stdin?.end(options.input)
    } else {
      child.stdin?.end()
    }
  })
}

export interface CaptureResult {
  ok: boolean
  code: number | null
  stdout: Buffer
  stderr: string
  error?: string
  durationMs: number
}

/** Run a binary and capture raw stdout bytes (used for screenshots). */
export function runCapture(
  bin: string,
  args: string[],
  options: RunOptions = {},
): Promise<CaptureResult> {
  return new Promise((resolvePromise) => {
    const startedAt = Date.now()
    if (!existsSync(bin)) {
      resolvePromise({
        ok: false,
        code: null,
        stdout: Buffer.alloc(0),
        stderr: '',
        durationMs: 0,
        error: `Executable not found: ${bin}`,
      })
      return
    }
    let child: ChildProcess
    try {
      child = spawn(bin, args, {
        shell: false,
        env: options.env ?? process.env,
        ...(options.cwd ? { cwd: options.cwd } : {}),
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolvePromise({
        ok: false,
        code: null,
        stdout: Buffer.alloc(0),
        stderr: '',
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      return
    }

    const chunks: Buffer[] = []
    let stderr = ''
    let timedOut = false
    let spawnError: string | undefined
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, options.timeoutMs ?? 20_000)

    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 65_536) stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      spawnError = error.message
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      const result: CaptureResult = {
        ok: !spawnError && !timedOut && code === 0,
        code,
        stdout: Buffer.concat(chunks),
        stderr,
        durationMs: Date.now() - startedAt,
      }
      if (spawnError) result.error = spawnError
      else if (timedOut) result.error = 'Command timed out'
      resolvePromise(result)
    })
  })
}

/** Short human-readable failure summary for a CommandResult. */
export function failureText(result: CommandResult): string {
  if (result.timedOut) return 'Command timed out.'
  if (result.error) return result.error
  const parts = `${result.stderr}\n${result.stdout}`
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const meaningful = parts.filter((l) => !/^adb server version/i.test(l)).slice(-2)
  return meaningful.join(' ') || `Exited with code ${result.code ?? 'unknown'}.`
}
