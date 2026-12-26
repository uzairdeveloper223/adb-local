import { existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PRODUCT_NAME } from '@shared/constants'
import { app, BrowserWindow, dialog, net, protocol, session, shell } from 'electron'
import { killServer, startServer } from './adb'
import { registerIpc } from './ipc'
import { LogcatService } from './logcat'
import { PairingService } from './pairing'
import { killAllCommands } from './process'
import { ScrcpyService } from './scrcpy'
import { SettingsStore } from './settings'
import { SnapshotService } from './snapshot'
import { TerminalService } from './terminal'

const APP_ORIGIN = 'app://bundle'

let mainWindow: BrowserWindow | null = null

// Serve the built renderer from a privileged custom scheme so fetch() (WASM
// decoder) and the camera API work under a strict CSP in packaged builds.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

function contentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "form-action 'none'",
  ]
  return directives.join('; ')
}

function registerAppProtocol(rendererDir: string): void {
  const root = resolve(rendererDir)
  protocol.handle('app', (request) => {
    const url = new URL(request.url)
    if (url.host !== 'bundle') return new Response('Not found', { status: 404 })
    const relative = decodeURIComponent(url.pathname)
    const target = resolve(root, `.${relative === '/' ? '/index.html' : relative}`)
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      return new Response('Not found', { status: 404 })
    }
    if (!existsSync(target)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(target).toString())
  })
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: PRODUCT_NAME,
    backgroundColor: '#F2EFE6',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault()
    }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadURL(`${APP_ORIGIN}/index.html`)
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    const rendererDir = join(__dirname, '../renderer')
    if (!process.env.ELECTRON_RENDERER_URL) {
      registerAppProtocol(rendererDir)
    }

    if (!process.env.ELECTRON_RENDERER_URL) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [contentSecurityPolicy()],
          },
        })
      })
    }

    // Camera is only granted to this app's own window (QR scanning on Connect),
    // and only for video capture. Microphone and other media requests are denied.
    session.defaultSession.setPermissionRequestHandler(
      (webContents, permission, callback, details) => {
        if (permission !== 'media' || webContents !== mainWindow?.webContents) {
          callback(false)
          return
        }
        const mediaTypes = (details as { mediaTypes?: Array<'video' | 'audio'> }).mediaTypes ?? []
        callback(mediaTypes.length > 0 && mediaTypes.every((type) => type === 'video'))
      },
    )
    session.defaultSession.setPermissionCheckHandler(
      (webContents, permission, _origin, details) => {
        return (
          permission === 'media' &&
          webContents === mainWindow?.webContents &&
          details.mediaType !== 'audio'
        )
      },
    )

    const settings = new SettingsStore()
    const port = () => settings.get().adbPort
    const pairing = new PairingService(port)
    const scrcpy = new ScrcpyService(port, () => settings.downloadDir())
    const terminal = new TerminalService(port)
    const logcat = new LogcatService(port)
    const snapshot = new SnapshotService(port)

    const disposeIpc = registerIpc({ settings, pairing, scrcpy, terminal, logcat, snapshot })

    let cleanedUp = false
    const cleanup = async () => {
      if (cleanedUp) return
      cleanedUp = true
      disposeIpc()
      snapshot.stop()
      pairing.dispose()
      scrcpy.stopAll()
      terminal.closeAll()
      logcat.dispose()
      killAllCommands()
      await killServer(port())
    }

    let quitting = false
    app.on('before-quit', (event) => {
      if (quitting) return
      quitting = true
      event.preventDefault()
      void cleanup()
        .catch(() => undefined)
        .finally(() => app.exit(0))
    })

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })

    // Start the app's private adb server and load the first snapshot.
    void (async () => {
      await startServer(port())
      await snapshot.initialize()
      snapshot.start()
    })().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      console.error('ADB Local failed to start the adb server or load the initial snapshot:', error)
      dialog.showErrorBox(
        'ADB Local could not start',
        `The private ADB server or device snapshot failed to start.\n\n${message}\n\nRestart the app, or open Settings to check the bundled tools.`,
      )
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
