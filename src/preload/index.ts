import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IpcChannels } from '@shared/ipc'
import type { OfrApi } from '@shared/api'

/**
 * Preload runs in the isolated world (contextIsolation + sandbox). It exposes a
 * small, explicit API to the renderer and nothing else — no Node, no fs.
 * Dropped files are resolved to path strings here via webUtils; the renderer
 * never receives file contents (dev prompt §6).
 */
const api: OfrApi = {
  ping: (message) => ipcRenderer.invoke(IpcChannels.ping, message),
  diagnose: (path) => ipcRenderer.invoke(IpcChannels.diagnose, path),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  openFiles: () => ipcRenderer.invoke(IpcChannels.openFiles),
  getLocale: () => ipcRenderer.invoke(IpcChannels.getLocale),
}

contextBridge.exposeInMainWorld('api', api)
