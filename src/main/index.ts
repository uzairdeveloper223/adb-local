import { join } from 'node:path'
import { PRODUCT_NAME } from '@shared/constants'
import { app, BrowserWindow, session, shell } from 'electron'
import { killServer, startServer } from './adb'
import { registerIpc } from './ipc'
import { LogcatService } from './logcat'
import { PairingService } from './pairing'
import { ScrcpyService } from './scrcpy'
import { SettingsStore } from './settings'
import { SnapshotService } from './snapshot'
import { TerminalService } from './terminal'

let mainWindow: BrowserWindow | null = null

function contentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self'",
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
    const current = mainWindow?.webContents.getURL() ?? ''
    if (url !== current) {
      event.preventDefault()
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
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
    if (app.isPackaged) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [contentSecurityPolicy()],
          },
        })
      })
    }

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
    })()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
