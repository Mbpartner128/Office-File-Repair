/**
 * Typed contract between the Electron main process and the repair worker
 * (utilityProcess). Both sides import this file so requests/responses stay in
 * sync. Add new operations to WorkerRequestMap; the request/response payloads
 * are then enforced on both ends.
 *
 * IMPORTANT: only plain JSON-serializable data crosses this boundary. Per the
 * security model, file *bytes* never travel to the renderer — only diagnosis
 * results. The worker reads files itself; callers pass path strings.
 */

import type { DiagnosisResult } from '../core/diagnose/types'
import type { FileInfo, PreviewResult } from './preview'

export interface DiagnoseResponse {
  fileInfo: FileInfo
  diagnosis: DiagnosisResult
  preview: PreviewResult | null
}

export interface WorkerRequestMap {
  /** Phase 0 connectivity check: renderer → main → worker → main → renderer. */
  ping: {
    request: { message: string }
    response: { message: string; workerPid: number }
  }
  /**
   * Diagnose a file by path. The worker opens the file READ-ONLY, analyzes it,
   * and returns only JSON — never the file's bytes (dev prompt §6).
   */
  diagnose: {
    request: { path: string }
    response: DiagnoseResponse
  }
}

export type WorkerOp = keyof WorkerRequestMap

export type WorkerRequest<Op extends WorkerOp = WorkerOp> = WorkerRequestMap[Op]['request']
export type WorkerResult<Op extends WorkerOp = WorkerOp> = WorkerRequestMap[Op]['response']

/** Envelope main → worker. `id` correlates the eventual response. */
export interface WorkerRequestEnvelope<Op extends WorkerOp = WorkerOp> {
  id: string
  op: Op
  payload: WorkerRequest<Op>
}

/** Envelope worker → main. Mirrors `id`; carries a result or a serialized error. */
export interface WorkerResponseEnvelope {
  id: string
  ok: boolean
  result?: unknown
  error?: { message: string; stack?: string }
}
