import process from 'node:process'
import type { WorkerOp, WorkerRequest, WorkerResult } from '@shared/worker-protocol'
import { diagnoseFile } from './diagnose-file'

/**
 * Pure request dispatcher for the repair worker. Kept free of any
 * utilityProcess / parentPort wiring so it can be unit-tested directly (see
 * tests/worker-handlers.test.ts). The transport layer lives in
 * repair-worker.ts and only forwards to this function.
 */
export async function handleRequest<Op extends WorkerOp>(
  op: Op,
  payload: WorkerRequest<Op>,
): Promise<WorkerResult<Op>> {
  switch (op) {
    case 'ping': {
      const p = payload as WorkerRequest<'ping'>
      const response: WorkerResult<'ping'> = {
        message: `pong: ${p.message}`,
        workerPid: process.pid,
      }
      return response as WorkerResult<Op>
    }
    case 'diagnose': {
      const p = payload as WorkerRequest<'diagnose'>
      const response = await diagnoseFile(p.path)
      return response as WorkerResult<Op>
    }
    default: {
      // Exhaustiveness guard — every WorkerOp must be handled above.
      throw new Error(`Unknown worker op: ${String(op)}`)
    }
  }
}
