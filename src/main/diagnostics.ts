import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { release, type } from 'node:os'
import { join } from 'node:path'
import { APP_VERSION } from '@shared/constants'
import type { DiagnosticsCheck, DiagnosticsReport } from '@shared/types'
import { mdnsCheck, serverStatus } from './adb'
import { getRuntimeStatus, getUdevRulesPath } from './binaries'
import { ensureWritableDirectory, type SettingsStore } from './settings'

const UDEV_DIRS = ['/etc/udev/rules.d', '/usr/lib/udev/rules.d', '/lib/udev/rules.d']

function findInstalledUdevRules(): string | undefined {
  for (const dir of UDEV_DIRS) {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.endsWith('.rules')) continue
      if (!/android|adb/i.test(name)) continue
      const full = join(dir, name)
      try {
        const content = readFileSync(full, 'utf8')
        if (/android|adb/i.test(content)) return full
      } catch {
        // Unreadable rules files are skipped.
      }
    }
  }
  return undefined
}

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? ''
  )
}

/** Collect read-only environment checks for the Settings diagnostics panel. */
export async function runDiagnostics(options: {
  port: number
  settings: SettingsStore
}): Promise<DiagnosticsReport> {
  const { port, settings } = options
  const [runtime, server, mdnsText] = await Promise.all([
    getRuntimeStatus(port),
    serverStatus(port),
    mdnsCheck(port).catch((error: unknown) =>
      error instanceof Error ? error.message : String(error),
    ),
  ])

  const checks: DiagnosticsCheck[] = []

  const missing = runtime.binaries.filter((binary) => !binary.available)
  checks.push({
    id: 'tools',
    label: 'Bundled tools',
    status: missing.length > 0 ? 'fail' : 'ok',
    summary:
      missing.length > 0
        ? `Missing: ${missing.map((binary) => binary.name).join(', ')}`
        : `All ${runtime.binaries.length} tools are ready`,
    detail: runtime.binaries
      .map(
        (binary) =>
          `${binary.name}: ${binary.available ? (binary.version ?? 'ready') : 'missing'} (${binary.path})`,
      )
      .join('\n'),
  })

  checks.push({
    id: 'adb-server',
    label: 'ADB server',
    status: server.running ? 'ok' : 'warn',
    summary: server.running ? `Running on private port ${port}` : `Stopped on private port ${port}`,
    detail: server.running
      ? `mDNS backend: ${server.mdnsBackend ?? (server.mdnsAvailable ? 'available' : 'not reported')}`
      : 'Start or restart the ADB server from Settings. Another adb server on the default port is not affected.',
  })

  const mdnsClean = mdnsText.trim()
  const mdnsHealthy =
    mdnsClean.length > 0 &&
    !/missing|error|not supported|failed|unable|cannot|unavailable/i.test(mdnsClean)
  checks.push({
    id: 'mdns',
    label: 'mDNS check',
    status: mdnsHealthy ? 'ok' : 'warn',
    summary: mdnsHealthy
      ? firstLine(mdnsClean).slice(0, 160)
      : 'mDNS check did not report a working backend',
    detail: mdnsClean.slice(0, 2000) || 'adb mdns check returned no output.',
  })

  const rulesPath = getUdevRulesPath()
  const shippedRules = existsSync(rulesPath)
  const installedRules = findInstalledUdevRules()
  if (!shippedRules) {
    checks.push({
      id: 'udev',
      label: 'USB udev rules',
      status: 'fail',
      summary: 'The bundled udev rules file is missing',
      detail: rulesPath,
    })
  } else if (installedRules) {
    checks.push({
      id: 'udev',
      label: 'USB udev rules',
      status: 'ok',
      summary: `Android USB rules found at ${installedRules}`,
      detail: `Bundled helper: ${rulesPath}`,
    })
  } else {
    checks.push({
      id: 'udev',
      label: 'USB udev rules',
      status: 'warn',
      summary: 'No installed Android USB rules found',
      detail: `Bundled helper: ${rulesPath}\nInstall: sudo cp "${rulesPath}" /etc/udev/rules.d/51-adb-local.rules && sudo udevadm control --reload-rules && sudo udevadm trigger`,
    })
  }

  const downloadDir = settings.get().downloadDir
  try {
    ensureWritableDirectory(downloadDir)
    checks.push({
      id: 'download-folder',
      label: 'Download folder',
      status: 'ok',
      summary: downloadDir,
      detail: 'Folder exists and is writable.',
    })
  } catch (error) {
    checks.push({
      id: 'download-folder',
      label: 'Download folder',
      status: 'fail',
      summary: `Cannot write to ${downloadDir}`,
      detail: error instanceof Error ? error.message : String(error),
    })
  }

  checks.push({
    id: 'platform',
    label: 'Platform',
    status: 'ok',
    summary: `${process.platform} ${process.arch}`,
    detail: `Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}\n${type()} ${release()}`,
  })

  return {
    generatedAt: new Date().toISOString(),
    version: APP_VERSION,
    platform: `${process.platform} ${process.arch}`,
    checks,
  }
}
