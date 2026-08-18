import { describe, it, expect } from 'vitest'
import { handleRequest } from '../src/worker/handlers'

describe('worker handlers (Phase 0)', () => {
  it('answers ping with a pong echo and the worker pid', async () => {
    const res = await handleRequest('ping', { message: 'hello' })
    expect(res.message).toBe('pong: hello')
    expect(typeof res.workerPid).toBe('number')
    expect(res.workerPid).toBeGreaterThan(0)
  })

  it('rejects an unknown op', async () => {
    // @ts-expect-error deliberately passing an invalid op
    await expect(handleRequest('nope', {})).rejects.toThrow(/Unknown worker op/)
  })
})
