import { writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import {
  apkInstallSchema,
  connectSchema,
  disconnectSchema,
  fastbootBootSchema,
  fastbootFlashSchema,
  fastbootRebootSchema,
  fastbootSetActiveSchema,
  fastbootTypedSchema,
  IPC,
  logcatExportSchema,
  pairStartSchema,
  rebootSchema,
  scrcpyLaunchSchema,
  scrcpyListSchema,
  scrcpyStopSchema,
  settingsPatchSchema,
  shellRunCancelSchema,
  shellRunSchema,
  tcpipSchema,
  terminalIdSchema,
  terminalOpenSchema,
  terminalResizeSchema,
  terminalWriteSchema,
} from '@shared/ipc'
import { err, ok, type Result } from '@shared/types'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { z } from 'zod'
import * as adb from './adb'
import { runDiagnostics } from './diagnostics'
import {
  fastbootBoot,
  fastbootFlash,
  fastbootLocking,
  fastbootReboot,
  fastbootSetActive,
  fastbootWipe,
  getFastbootInfo,
  hashFile,
} from './fastboot'
import type { LogcatService } from './logcat'
import type { PairingService } from './pairing'
import { failureText } from './process'
import type { ScrcpyService } from './scrcpy'
import { ensureWritableDirectory, type SettingsStore } from './settings'
import type { SnapshotService } from './snapshot'
import type { TerminalService } from './terminal'
import { checkForUpdate } from './updater'

export interface IpcDeps {
  settings: SettingsStore
  pairing: PairingService
  scrcpy: ScrcpyService
  terminal: TerminalService
  logcat: LogcatService
  snapshot: SnapshotService
}

const nothing = z.unknown()

export function registerIpc(deps: IpcDeps): () => void {
  const port = () => deps.settings.get().adbPort
  const channels: string[] = []
  const cleanups: Array<() => void> = []

  const broadcast = (channel: string, payload: unknown) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, payload)
    }
  }

  const handle = <S extends z.ZodTypeAny, T>(
    channel: string,
    schema: S,
    fn: (input: z.infer<S>) => Promise<Result<T>> | Result<T>,
  ) => {
    channels.push(channel)
    ipcMain.handle(channel, async (_event, payload: unknown) => {
      const parsed = schema.safeParse(payload)
      if (!parsed.success) {
        const detail = parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
          .join('; ')
        return err('INVALID_INPUT', 'Invalid request.', detail)
      }
      try {
        return await fn(parsed.data as z.infer<S>)
      } catch (error) {
        return err('INTERNAL', error instanceof Error ? error.message : String(error))
      }
    })
  }

  const openDialog = async (options: Electron.OpenDialogOptions) => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
  }

  const saveDialog = async (options: Electron.SaveDialogOptions) => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options)
  }

  /* ---------------------------------------------------------- snapshot */

  handle(IPC.snapshotGet, nothing, () => ok(deps.snapshot.get()))
  handle(IPC.snapshotRefresh, nothing, async () => ok(await deps.snapshot.refresh(true)))

  /* ---------------------------------------------------------- settings */

  handle(IPC.settingsGet, nothing, () => ok(deps.settings.get()))
  handle(IPC.settingsUpdate, settingsPatchSchema, async (patch) => {
    if (patch.downloadDir !== undefined) {
      try {
        ensureWritableDirectory(patch.downloadDir)
      } catch (error) {
        return err(
          'INVALID_INPUT',
          'The download folder cannot be created or written.',
          error instanceof Error ? error.message : String(error),
        )
      }
    }
    const previousPort = port()
    const updated = deps.settings.update(patch)
    if (updated.adbPort !== previousPort) {
      // Move the private adb server to the newly configured port.
      await adb.killServer(previousPort)
      await adb.startServer(updated.adbPort)
      await deps.snapshot.initialize()
      void deps.snapshot.refresh(true)
    }
    return ok(updated)
  })

  /* --------------------------------------------------------------- adb */

  handle(IPC.mdnsServices, nothing, async () => ok(await adb.mdnsServices(port())))

  handle(IPC.adbRestart, nothing, async () => {
    const result = await adb.restartServer(port())
    await deps.snapshot.refresh(true)
    return result.ok
      ? ok(null)
      : err('PROCESS_FAILED', 'Could not restart the ADB server.', failureText(result))
  })

  handle(IPC.adbConnect, connectSchema, async ({ host, port: targetPort }) => {
    const result = await adb.adbConnect(port(), host, targetPort)
    void deps.snapshot.refresh(true)
    return result.ok
      ? ok(result.message)
      : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
  })

  handle(IPC.adbDisconnect, disconnectSchema, async (input) => {
    const result = await adb.adbDisconnect(port(), input?.address)
    void deps.snapshot.refresh(true)
    return result.ok
      ? ok(result.message)
      : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
  })

  handle(IPC.adbTcpip, tcpipSchema, async ({ serial, port: tcpPort }) => {
    const result = await adb.adbTcpip(port(), serial, tcpPort ?? 5555)
    void deps.snapshot.refresh(true)
    return result.ok
      ? ok(result.message)
      : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
  })

  handle(
    IPC.adbUsb,
    z.object({ serial: z.string().trim().min(1).max(255) }),
    async ({ serial }) => {
      const result = await adb.adbUsb(port(), serial)
      void deps.snapshot.refresh(true)
      return result.ok
        ? ok(result.message)
        : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
    },
  )

  handle(IPC.adbReboot, rebootSchema, async ({ serial, mode }) => {
    const result = await adb.adbReboot(port(), serial, mode)
    void deps.snapshot.refresh(true)
    return result.ok
      ? ok(result.message)
      : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
  })

  handle(
    IPC.adbProps,
    z.object({ serial: z.string().trim().min(1).max(255) }),
    async ({ serial }) => ok(await adb.getDeviceProps(port(), serial)),
  )

  handle(
    IPC.adbPackages,
    z.object({ serial: z.string().trim().min(1).max(255) }),
    async ({ serial }) => ok(await adb.listPackages(port(), serial)),
  )

  handle(
    IPC.adbScreenshot,
    z.object({ serial: z.string().trim().min(1).max(255) }),
    async ({ serial }) => {
      try {
        const target = await adb.captureScreenshot(port(), serial, deps.settings.downloadDir())
        return ok(target)
      } catch (error) {
        return err(
          'PROCESS_FAILED',
          'Screenshot failed.',
          error instanceof Error ? error.message : String(error),
        )
      }
    },
  )

  handle(IPC.adbPickApk, nothing, async () => {
    const result = await openDialog({
      title: 'Choose an APK',
      properties: ['openFile'],
      filters: [{ name: 'Android packages', extensions: ['apk'] }],
    })
    if (result.canceled || result.filePaths.length === 0) return ok(null)
    return ok(result.filePaths[0] ?? null)
  })

  handle(IPC.adbInstallApk, apkInstallSchema, async ({ serial, path }) => {
    const result = await adb.adbInstallApk(port(), serial, path)
    void deps.snapshot.refresh(true)
    return result.ok
      ? ok(result.message)
      : err('PROCESS_FAILED', result.message, `${result.raw.stdout}\n${result.raw.stderr}`.trim())
  })

  /* ----------------------------------------------------------- pairing */

  handle(IPC.pairingStart, pairStartSchema, async (input) => {
    const result = await deps.pairing.pair(input)
    void deps.snapshot.refresh(true)
    return result.paired ? ok(result) : err('PAIRING_FAILED', result.message)
  })

  handle(IPC.pairingCancel, nothing, () => {
    deps.pairing.cancel()
    return ok(null)
  })

  handle(IPC.pairQrStart, nothing, () =>
    deps.pairing.startPairQr({
      onOutput: (chunk) => broadcast(IPC.pairQrOutput, chunk),
      onExit: (event) => broadcast(IPC.pairQrExit, event),
    }),
  )

  handle(IPC.pairQrCancel, nothing, () => {
    deps.pairing.cancelPairQr()
    return ok(null)
  })

  /* ------------------------------------------------------------ scrcpy */

  handle(IPC.scrcpyLaunch, scrcpyLaunchSchema, ({ serial, state }) =>
    deps.scrcpy.launch({ serial, state }),
  )
  handle(IPC.scrcpyStop, scrcpyStopSchema, ({ id }) => deps.scrcpy.stop(id))
  handle(IPC.scrcpySessionsGet, nothing, () => ok(deps.scrcpy.list()))
  handle(IPC.scrcpyList, scrcpyListSchema, ({ serial, kind }) =>
    deps.scrcpy.listAction(serial, kind),
  )

  /* ---------------------------------------------------------- terminal */

  handle(IPC.terminalOpen, terminalOpenSchema, ({ serial }) => deps.terminal.open(serial))
  handle(IPC.terminalWrite, terminalWriteSchema, ({ id, data }) => deps.terminal.write(id, data))
  handle(IPC.terminalResize, terminalResizeSchema, ({ id, cols, rows }) =>
    deps.terminal.resize(id, cols, rows),
  )
  handle(IPC.terminalClose, terminalIdSchema, ({ id }) => deps.terminal.close(id))

  const shellRuns = new Map<string, AbortController>()
  handle(IPC.shellRun, shellRunSchema, async ({ serial, command, runId }) => {
    shellRuns.get(runId)?.abort()
    const controller = new AbortController()
    shellRuns.set(runId, controller)
    try {
      return ok(
        await adb.adbExec(['-s', serial, 'shell', command], port(), {
          timeoutMs: 30_000,
          signal: controller.signal,
        }),
      )
    } finally {
      if (shellRuns.get(runId) === controller) shellRuns.delete(runId)
    }
  })
  handle(IPC.shellRunCancel, shellRunCancelSchema, ({ runId }) => {
    shellRuns.get(runId)?.abort()
    return ok(null)
  })
  cleanups.push(() => {
    for (const controller of shellRuns.values()) controller.abort()
    shellRuns.clear()
  })

  /* ------------------------------------------------------------ logcat */

  handle(IPC.logcatStart, z.object({ serial: z.string().trim().min(1).max(255) }), ({ serial }) =>
    deps.logcat.start(serial),
  )
  handle(IPC.logcatStop, nothing, () => deps.logcat.stop())

  handle(IPC.logcatExport, logcatExportSchema, async ({ text }) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const result = await saveDialog({
      title: 'Export logcat',
      defaultPath: join(deps.settings.downloadDir(), `adb-local-logcat-${stamp}.log`),
      filters: [{ name: 'Log file', extensions: ['log', 'txt'] }],
    })
    if (result.canceled || !result.filePath) return ok(null)
    try {
      writeFileSync(result.filePath, text, 'utf8')
      return ok(result.filePath)
    } catch (error) {
      return err(
        'PROCESS_FAILED',
        'Could not write the log file.',
        error instanceof Error ? error.message : String(error),
      )
    }
  })

  /* ---------------------------------------------------------- fastboot */

  handle(IPC.fastbootInfo, z.object({ serial: z.string().trim().min(1).max(255) }), ({ serial }) =>
    getFastbootInfo(serial),
  )

  handle(IPC.fastbootReboot, fastbootRebootSchema, async ({ serial, target }) => {
    const result = await fastbootReboot(serial, target)
    void deps.snapshot.refresh(true)
    return result
  })

  handle(IPC.fastbootSetActive, fastbootSetActiveSchema, ({ serial, slot, confirmSerial }) =>
    fastbootSetActive(serial, slot, confirmSerial),
  )

  handle(IPC.fastbootPickImage, nothing, async () => {
    const result = await openDialog({
      title: 'Choose an image file',
      properties: ['openFile'],
      filters: [
        { name: 'Partition images', extensions: ['img', 'bin'] },
        { name: 'All files', extensions: ['*'] },
      ],
    })
    if (result.canceled || result.filePaths.length === 0) return ok(null)
    const filePath = result.filePaths[0] as string
    try {
      const info = await hashFile(filePath)
      return ok({ path: filePath, name: basename(filePath), size: info.size, sha256: info.sha256 })
    } catch (error) {
      return err(
        'PROCESS_FAILED',
        'Could not read the selected file.',
        error instanceof Error ? error.message : String(error),
      )
    }
  })

  handle(IPC.fastbootFlash, fastbootFlashSchema, async (input) => {
    const result = await fastbootFlash(input)
    void deps.snapshot.refresh(true)
    return result
  })

  handle(
    IPC.fastbootBoot,
    fastbootBootSchema,
    async ({ serial, imagePath, sha256, confirmSerial }) => {
      const result = await fastbootBoot(serial, imagePath, sha256, confirmSerial)
      void deps.snapshot.refresh(true)
      return result
    },
  )

  handle(IPC.fastbootWipe, fastbootTypedSchema, async ({ serial, confirmSerial }) => {
    const result = await fastbootWipe(serial, confirmSerial)
    void deps.snapshot.refresh(true)
    return result
  })

  handle(IPC.fastbootUnlock, fastbootTypedSchema, async ({ serial, confirmSerial }) => {
    const result = await fastbootLocking('unlock', serial, confirmSerial)
    void deps.snapshot.refresh(true)
    return result
  })

  handle(IPC.fastbootLock, fastbootTypedSchema, async ({ serial, confirmSerial }) => {
    const result = await fastbootLocking('lock', serial, confirmSerial)
    void deps.snapshot.refresh(true)
    return result
  })

  /* --------------------------------------------------------- diagnostics */

  handle(IPC.diagnosticsRun, nothing, async () =>
    ok(await runDiagnostics({ port: port(), settings: deps.settings })),
  )

  /* ------------------------------------------------------------ update */

  handle(IPC.updateCheck, nothing, () => checkForUpdate())

  /* ------------------------------------------------------------ events */

  cleanups.push(
    deps.snapshot.onChange((snapshot) => broadcast(IPC.snapshotChanged, snapshot)),
    deps.pairing.onProgress((progress) => broadcast(IPC.pairingProgress, progress)),
    deps.scrcpy.onSessions((sessions) => broadcast(IPC.scrcpySessionsChanged, sessions)),
    deps.terminal.onData((event) => broadcast(IPC.terminalData, event)),
    deps.terminal.onExit((event) => broadcast(IPC.terminalExit, event)),
    deps.logcat.onEntries((entries) => broadcast(IPC.logcatEntries, entries)),
    deps.logcat.onEnded((event) => broadcast(IPC.logcatEnded, event)),
  )

  return () => {
    for (const cleanup of cleanups) cleanup()
    for (const channel of channels) ipcMain.removeHandler(channel)
  }
}
