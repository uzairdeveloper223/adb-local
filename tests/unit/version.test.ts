import { describe, expect, it } from 'vitest'
import { compareVersions } from '../../src/shared/version'

describe('compareVersions', () => {
  it('orders releases numerically, not lexically', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0)
    expect(compareVersions('v1.2.4', '1.2.3')).toBeGreaterThan(0)
    expect(compareVersions('0.1', '0.1.0')).toBe(0)
  })

  it('ranks a pre-release below the matching release', () => {
    expect(compareVersions('0.1.0-beta', '0.1.0')).toBeLessThan(0)
    expect(compareVersions('0.1.0', '0.1.0-beta')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0-alpha', '0.1.0-beta')).toBeLessThan(0)
    expect(compareVersions('0.1.0-beta', '0.1.0-beta.2')).toBeLessThan(0)
    expect(compareVersions('0.1.0-beta.10', '0.1.0-beta.2')).toBeGreaterThan(0)
  })

  it('ignores build metadata', () => {
    expect(compareVersions('1.0.0+abc', '1.0.0+xyz')).toBe(0)
  })
})
