import type { WorkerResult } from './worker-protocol'

/**
 * The contextBridge surface exposed to the renderer as `window.api`.
 * This is the ONLY channel the renderer has to the rest of the app — no Node,
 * no fs, no file bytes. It grows one method per user-facing capability.
 */
export interface OfrApi {
  /** Phase 0: round-trip a message through main → worker → main. */
  ping: (message: string) => Promise<WorkerResult<'ping'>>

  /** Diagnose a file by path; returns diagnosis + preview JSON only. */
  diagnose: (path: string) => Promise<WorkerResult<'diagnose'>>

  /**
   * Resolve the absolute path of a File dropped onto the window. The renderer
   * only ever handles paths, never file contents (dev prompt §6).
   */
  getPathForFile: (file: File) => string

  /** Open the native file picker; returns selected absolute paths. */
  openFiles: () => Promise<string[]>

  /** The OS/app locale string (e.g. "ja-JP") for first-run language (§5). */
  getLocale: () => Promise<string>
}
