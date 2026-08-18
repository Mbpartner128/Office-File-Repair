import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { utilityProcess, type UtilityProcess } from 'electron'
import type {
  WorkerOp,
  WorkerRequest,
  WorkerRequestEnvelope,
  WorkerResponseEnvelope,
  WorkerResult,
} from '@shared/worker-protocol'

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

const DEFAULT_TIMEOUT_MS = 60_000

/**
 * Owns the repair worker (utilityProcess) and provides a promise-based
 * request/response API to the rest of main. Correlates responses by id, times
 * out stuck requests, and restarts the worker on unexpected exit so the app
 * keeps working after an engine crash (spec §81–82).
 */
export class RepairWorkerHost {
  private child: UtilityProcess | null = null
  private readonly pending = new Map<string, Pending>()
  private disposed = false

  private get workerPath(): string {
    // Built as an extra input of the main pipeline → out/main/repair-worker.js,
    // which sits next to this file's compiled output (out/main/index.js).
    return join(__dirname, 'repair-worker.js')
  }

  private ensureStarted(): UtilityProcess {
    if (this.child) return this.child
    const child = utilityProcess.fork(this.workerPath, [], {
      serviceName: 'RepairWorker',
      stdio: 'inherit',
    })
    child.on('message', (msg: WorkerResponseEnvelope) => this.onMessage(msg))
    child.on('exit', (code) => this.onExit(code))
    this.child = child
    return child
  }

  /** Eagerly start the worker at app boot (optional; requests auto-start too). */
  start(): void {
    if (!this.disposed) this.ensureStarted()
  }

  request<Op extends WorkerOp>(
    op: Op,
    payload: WorkerRequest<Op>,
    timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ): Promise<WorkerResult<Op>> {
    if (this.disposed) return Promise.reject(new Error('RepairWorkerHost has been disposed'))
    const child = this.ensureStarted()
    const id = randomUUID()
    const envelope: WorkerRequestEnvelope<Op> = { id, op, payload }

    return new Promise<WorkerResult<Op>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Worker request '${op}' timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      child.postMessage(envelope)
    })
  }

  private onMessage(msg: WorkerResponseEnvelope): void {
    const entry = this.pending.get(msg.id)
    if (!entry) return
    this.pending.delete(msg.id)
    clearTimeout(entry.timer)
    if (msg.ok) {
      entry.resolve(msg.result)
    } else {
      const err = new Error(msg.error?.message ?? 'Unknown worker error')
      if (msg.error?.stack) err.stack = msg.error.stack
      entry.reject(err)
    }
  }

  private onExit(code: number): void {
    this.child = null
    // Fail every in-flight request; the caller (and UI) can surface §82's
    // "the original file was not modified" message.
    const err = new Error(`Repair worker exited unexpectedly (code ${code})`)
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(err)
    }
    this.pending.clear()
    // A fresh worker is lazily spawned on the next request via ensureStarted().
  }

  dispose(): void {
    this.disposed = true
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(new Error('Application is shutting down'))
    }
    this.pending.clear()
    this.child?.kill()
    this.child = null
  }
}
