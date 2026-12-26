import { describe, expect, it } from 'vitest'
import { formatDiagnosticsReport } from '../../src/shared/diagnostics'

describe('formatDiagnosticsReport', () => {
  it('renders status lines and indented details as plain text', () => {
    const text = formatDiagnosticsReport({
      generatedAt: '2026-12-26T10:00:00.000Z',
      version: '0.1.0',
      platform: 'linux x64',
      checks: [
        {
          id: 'tools',
          label: 'Bundled tools',
          status: 'ok',
          summary: 'All 4 tools are ready',
          detail: 'adb: 37.0.4\nfastboot: 37.0.4',
        },
        {
          id: 'mdns',
          label: 'mDNS check',
          status: 'warn',
          summary: 'mDNS check did not report a working backend',
        },
      ],
    })
    expect(text.split('\n')).toEqual([
      'ADB Local diagnostics',
      'Generated: 2026-12-26T10:00:00.000Z',
      'Version: 0.1.0',
      'Platform: linux x64',
      '',
      '[OK] Bundled tools: All 4 tools are ready',
      '    adb: 37.0.4',
      '    fastboot: 37.0.4',
      '[WARN] mDNS check: mDNS check did not report a working backend',
    ])
  })
})
