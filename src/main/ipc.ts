import { app, dialog, ipcMain } from 'electron'
import { IpcChannels } from '@shared/ipc'
import type { RepairWorkerHost } from './worker-host'

const OFFICE_EXTENSIONS = [
  'xlsx', 'xlsm', 'xltx', 'xltm',
  'docx', 'docm', 'dotx', 'dotm',
  'pptx', 'pptm', 'potx', 'potm', 'ppsx', 'ppsm',
]

/**
 * Registers all IPC handlers. File-touching handlers forward to the worker;
 * main itself never parses Office files. The renderer can only reach these
 * named channels through the preload contextBridge.
 */
export function registerIpc(worker: RepairWorkerHost): void {
  ipcMain.handle(IpcChannels.ping, async (_event, message: unknown) => {
    const text = typeof message === 'string' ? message : String(message)
    return worker.request('ping', { message: text })
  })

  ipcMain.handle(IpcChannels.diagnose, async (_event, path: unknown) => {
    if (typeof path !== 'string' || path.length === 0) {
      throw new Error('diagnose: a file path string is required')
    }
    return worker.request('diagnose', { path }, 180_000)
  })

  ipcMain.handle(IpcChannels.openFiles, async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Office Files', extensions: OFFICE_EXTENSIONS },
        { name: 'All Files', extensions: ['*'] },
      ],
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle(IpcChannels.getLocale, async () => app.getLocale())
}
