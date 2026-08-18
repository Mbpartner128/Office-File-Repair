import process from 'node:process'
import type {
  WorkerRequestEnvelope,
  WorkerResponseEnvelope,
} from '@shared/worker-protocol'
import { handleRequest } from './handlers'

/**
 * Repair worker entry point. Runs inside an Electron utilityProcess (a real,
 * separate OS process) so a crash in the repair engine cannot take down the UI
 * (spec §81–82). All file reading/parsing will happen here in later phases;
 * for Phase 0 it only answers the ping round-trip.
 */

const port = process.parentPort
if (!port) {
  throw new Error('repair-worker must be launched as a utilityProcess (no parentPort found)')
}

port.on('message', (event) => {
  const req = event.data as WorkerRequestEnvelope
  void respond(req)
})

async function respond(req: WorkerRequestEnvelope): Promise<void> {
  try {
    const result = await handleRequest(req.op, req.payload)
    const ok: WorkerResponseEnvelope = { id: req.id, ok: true, result }
    port!.postMessage(ok)
  } catch (err) {
    const error = err as Error
    const fail: WorkerResponseEnvelope = {
      id: req.id,
      ok: false,
      error: { message: error?.message ?? String(err), stack: error?.stack },
    }
    port!.postMessage(fail)
  }
}
