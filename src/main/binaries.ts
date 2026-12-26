import { accessSync, constants, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { BinaryStatus, RuntimeStatus } from '@shared/types'
import { app } from 'electron'
import { runCommand } from './process'

export interface BinaryPaths {
  dir: string
  adb: string
  fastboot: string
  scrcpy: string
  scrcpyServer: string
  source: 'env' | 'packaged' | 'dev'
}

let cached: BinaryPaths | null = null

/**
 * Repository root in development. When Electron is launched with a bare main
 * script path, app.getAppPath() can point at out/main instead of the package.
 */
function devAppRoot(): string {
  let dir = app.getAppPath()
  for (let depth = 0; depth < 4; depth += 1) {
    if (existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'resources'))) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return process.cwd()
}

/**
 * Resolve bundled tool paths.
 * Precedence: ADB_LOCAL_BIN_DIR override, packaged resources, repository resources.
 * Tests and e2e use the override to inject fixture binaries.
 */
export function getBinaryPaths(): BinaryPaths {
  if (cached) return cached
  const override = process.env.ADB_LOCAL_BIN_DIR?.trim()
  let dir: string
  let source: BinaryPaths['source']
  if (override) {
    dir = resolve(override)
    source = 'env'
  } else if (app.isPackaged) {
    dir = join(process.resourcesPath, 'bin')
    source = 'packaged'
  } else {
    dir = join(devAppRoot(), 'resources', 'bin')
    source = 'dev'
  }
  cached = {
    dir,
    adb: join(dir, 'adb'),
    fastboot: join(dir, 'fastboot'),
    scrcpy: join(dir, 'scrcpy'),
    scrcpyServer: join(dir, 'scrcpy-server'),
    source,
  }
  return cached
}

export function resetBinaryPathsCache(): void {
  cached = null
}

/** Path to the udev rules file that ships with the app. */
export function getUdevRulesPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'udev', '51-android.rules')
  return join(devAppRoot(), 'resources', 'udev', '51-android.rules')
}

export function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function isReadableFile(path: string): boolean {
  return existsSync(path)
}

async function readVersion(
  bin: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const result = await runCommand(bin, args, { timeoutMs: 5000, ...(env ? { env } : {}) })
  if (!result.ok && !result.stdout && !result.stderr) return undefined
  const text = `${result.stdout}\n${result.stderr}`
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (bin.endsWith('adb')) {
    // "Android Debug Bridge version 1.0.41" / "Version 37.0.4-17106620"
    const versionLine = lines.find((l) => /^Version\s+/i.test(l)) ?? lines[0]
    return versionLine?.replace(/^Version\s+/i, '')
  }
  if (bin.endsWith('fastboot')) {
    // "fastboot version 37.0.4-17106620"
    return lines[0]?.replace(/^fastboot version\s+/i, '')
  }
  if (bin.endsWith('scrcpy')) {
    return lines[0]?.replace(/^scrcpy\s+/i, '').replace(/\s*<https?:\/\/\S+>\s*$/, '')
  }
  return lines[0]
}

export async function getRuntimeStatus(
  adbPort: number,
  mdnsBackend?: string,
): Promise<RuntimeStatus> {
  const paths = getBinaryPaths()
  const [adbVersion, fastbootVersion, scrcpyVersion] = await Promise.all([
    isExecutable(paths.adb)
      ? readVersion(paths.adb, ['version'], {
          ...process.env,
          ANDROID_ADB_SERVER_PORT: String(adbPort),
        })
      : undefined,
    isExecutable(paths.fastboot) ? readVersion(paths.fastboot, ['--version']) : undefined,
    isExecutable(paths.scrcpy) ? readVersion(paths.scrcpy, ['--version']) : undefined,
  ])

  const binaries: BinaryStatus[] = [
    { name: 'adb', path: paths.adb, available: isExecutable(paths.adb), version: adbVersion },
    {
      name: 'fastboot',
      path: paths.fastboot,
      available: isExecutable(paths.fastboot),
      version: fastbootVersion,
    },
    {
      name: 'scrcpy',
      path: paths.scrcpy,
      available: isExecutable(paths.scrcpy),
      version: scrcpyVersion,
    },
    {
      name: 'scrcpy-server',
      path: paths.scrcpyServer,
      available: isReadableFile(paths.scrcpyServer),
    },
  ]

  const runtime: RuntimeStatus = {
    binaries,
    binDir: paths.dir,
    binSource: paths.source,
    adbPort,
    udevRulesPath: getUdevRulesPath(),
  }
  if (mdnsBackend) runtime.mdnsBackend = mdnsBackend
  return runtime
}
