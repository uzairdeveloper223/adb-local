import { GITHUB_REPO } from '@shared/constants'
import { err, ok, type Result, type UpdateStatus } from '@shared/types'
import { app, net } from 'electron'

function parseVersion(version: string): number[] {
  return version
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0))
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

interface ReleaseInfo {
  tag_name?: string
  html_url?: string
  body?: string
}

/** Manual update check against GitHub Releases. No download, no telemetry. */
export async function checkForUpdate(): Promise<Result<UpdateStatus>> {
  const current = app.getVersion()
  try {
    const response = await net.fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'ADB-Local',
        },
      },
    )
    if (!response.ok) {
      return err(
        'PROCESS_FAILED',
        response.status === 404
          ? 'No published release was found on GitHub yet.'
          : `GitHub returned HTTP ${response.status} for the release check.`,
      )
    }
    const data = (await response.json()) as ReleaseInfo
    const latest = (data.tag_name ?? '').replace(/^v/, '') || undefined
    const status: UpdateStatus = {
      current,
      available: latest !== undefined && compareVersions(latest, current) > 0,
      checkedAt: Date.now(),
    }
    if (latest) status.latest = latest
    if (data.html_url) status.url = data.html_url
    if (data.body) status.notes = data.body.slice(0, 1500)
    return ok(status)
  } catch (error) {
    return err(
      'PROCESS_FAILED',
      'Could not reach GitHub to check for updates.',
      error instanceof Error ? error.message : String(error),
    )
  }
}
