/**
 * SemVer 2.0 precedence comparison. Build metadata is ignored, and a
 * pre-release is lower than the matching release (`0.1.0-beta < 0.1.0`).
 */
interface ParsedVersion {
  core: number[]
  prerelease: string[] | null
}

function parseVersion(version: string): ParsedVersion {
  const cleaned = version.trim().replace(/^v/i, '').split('+')[0] ?? ''
  const dash = cleaned.indexOf('-')
  const coreText = dash >= 0 ? cleaned.slice(0, dash) : cleaned
  const prereleaseText = dash >= 0 ? cleaned.slice(dash + 1) : ''
  const core = coreText.split('.').map((part) => {
    const value = Number.parseInt(part, 10)
    return Number.isFinite(value) && /^\d+$/.test(part) ? value : 0
  })
  while (core.length < 3) core.push(0)
  return { core, prerelease: prereleaseText ? prereleaseText.split('.') : null }
}

function comparePrerelease(left: string[] | null, right: string[] | null): number {
  if (left === null && right === null) return 0
  if (left === null) return 1
  if (right === null) return -1
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    const a = left[i]
    const b = right[i]
    if (a === undefined) return -1
    if (b === undefined) return 1
    const aNumeric = /^\d+$/.test(a)
    const bNumeric = /^\d+$/.test(b)
    if (aNumeric && bNumeric) {
      const diff = Number(a) - Number(b)
      if (diff !== 0) return diff
    } else if (aNumeric) {
      return -1
    } else if (bNumeric) {
      return 1
    } else if (a !== b) {
      return a < b ? -1 : 1
    }
  }
  return 0
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  const coreLength = Math.max(left.core.length, right.core.length)
  for (let i = 0; i < coreLength; i += 1) {
    const diff = (left.core[i] ?? 0) - (right.core[i] ?? 0)
    if (diff !== 0) return diff
  }
  return comparePrerelease(left.prerelease, right.prerelease)
}
