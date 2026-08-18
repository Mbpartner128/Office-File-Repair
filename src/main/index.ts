import { join } from 'node:path'
import { app, BrowserWindow, shell, session } from 'electron'
import { registerIpc } from './ipc'
import { RepairWorkerHost } from './worker-host'

let workerHost: RepairWorkerHost | null = null

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1024,
    height: 720,
    minWidth: 820,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Hard security model (dev prompt §6): renderer is fully sandboxed and
      // can only talk to main through the preload contextBridge.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  win.on('ready-to-show', () => win.show())

  // Open external links in the OS browser, never in-app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    // In dev the renderer server may not be ready the instant we load; retry a
    // few times on connection-refused so the window never stays blank.
    let attempts = 0
    const loadDev = (): void => {
      void win.loadURL(devUrl)
    }
    win.webContents.on('did-fail-load', (_e, errorCode) => {
      // -102 = ERR_CONNECTION_REFUSED, -105 = ERR_NAME_NOT_RESOLVED
      if ((errorCode === -102 || errorCode === -105) && attempts < 20) {
        attempts++
        setTimeout(loadDev, 400)
      }
    })
    loadDev()
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/** Restrict what the renderer may load. Relaxed in dev so Vite HMR works. */
function applyContentSecurityPolicy(): void {
  if (process.env['ELECTRON_RENDERER_URL']) return // dev: let Vite manage CSP/HMR
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
        ],
      },
    })
  })
}

app.whenReady().then(() => {
  applyContentSecurityPolicy()

  workerHost = new RepairWorkerHost()
  workerHost.start()
  registerIpc(workerHost)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  workerHost?.dispose()
  workerHost = null
})
