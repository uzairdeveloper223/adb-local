import { describe, expect, it } from 'vitest'
import { runCommand } from '../../src/main/process'

describe('runCommand cancellation', () => {
  it('kills a running command and reports it as cancelled', async () => {
    const controller = new AbortController()
    const startedAt = Date.now()
    const pending = runCommand(process.execPath, ['-e', 'setTimeout(() => {}, 30_000)'], {
      signal: controller.signal,
      timeoutMs: 60_000,
    })
    setTimeout(() => controller.abort(), 50)
    const result = await pending
    expect(result.ok).toBe(false)
    expect(result.cancelled).toBe(true)
    expect(result.error).toBe('Command cancelled.')
    expect(Date.now() - startedAt).toBeLessThan(5_000)
  })

  it('returns immediately when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const result = await runCommand('true', [], { signal: controller.signal })
    expect(result.cancelled).toBe(true)
    expect(result.durationMs).toBeLessThan(1_000)
  })
})
