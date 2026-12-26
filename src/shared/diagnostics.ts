import { PRODUCT_NAME } from './constants'
import type { DiagnosticsReport } from './types'

/** Render a diagnostics report as plain text suitable for copying into a bug report. */
export function formatDiagnosticsReport(report: DiagnosticsReport): string {
  const lines = [
    `${PRODUCT_NAME} diagnostics`,
    `Generated: ${report.generatedAt}`,
    `Version: ${report.version}`,
    `Platform: ${report.platform}`,
    '',
  ]
  for (const check of report.checks) {
    lines.push(`[${check.status.toUpperCase()}] ${check.label}: ${check.summary}`)
    if (check.detail) {
      for (const line of check.detail.split(/\r?\n/)) lines.push(`    ${line}`)
    }
  }
  return lines.join('\n')
}
