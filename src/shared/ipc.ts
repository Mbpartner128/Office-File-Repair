/**
 * IPC channel names shared between preload and main. Keeping them in one place
 * avoids stringly-typed drift between the two sides.
 */
export const IpcChannels = {
  /** Phase 0 round-trip ping. */
  ping: 'worker:ping',
  /** Diagnose a file by path (runs in the worker). */
  diagnose: 'worker:diagnose',
  /** Open the native file picker; returns selected paths. */
  openFiles: 'dialog:open-files',
  /** Get the OS/app locale for first-run language selection (§5). */
  getLocale: 'app:get-locale',
} as const

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels]
