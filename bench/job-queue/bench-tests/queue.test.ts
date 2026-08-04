/**
 * Acceptance tests for the job-queue benchmark task.
 * These tests probe both the stated requirements AND the deliberate ambiguities.
 *
 * Run against generated output:
 *   cd bench-results/<run-id>/project && npm install && npx vitest run bench-tests/queue.test.ts
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// The contract (contract.d.ts) is handed to every arm and mandates a named
// createQueue export from src/index. A failure to import here is a CONTRACT
// VIOLATION (defect class D2) and is recorded as such. It is NOT silently
// worked around, because doing so would let arms that ignore the contract
// score the same as arms that honour it.
import type { JobQueue, QueueOptions } from '../contract.js'

let createQueue: (options?: QueueOptions) => JobQueue
try {
  ;({ createQueue } = await import('../src/index.js'))
} catch (err) {
  throw new Error(
    'CONTRACT_VIOLATION: could not import named export `createQueue` from src/index. ' +
    `Underlying error: ${err instanceof Error ? err.message : String(err)}`,
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function makeJob(overrides: Record<string, unknown> = {}) {
  return {
    type: 'test',
    payload: { n: 1 },
    priority: 'medium' as const,
    ...overrides,
  }
}

// ─── Test 1: Basic job execution ──────────────────────────────────────────────
describe('basic execution', () => {
  it('runs a registered handler and marks job completed', async () => {
    const results: number[] = []
    const q = createQueue({ maxWorkers: 1 })
    q.register('test', async (payload: { n: number }) => { results.push(payload.n) })
    q.start()

    const job = await q.enqueue(makeJob({ payload: { n: 42 } }))
    await delay(200)

    expect(results).toContain(42)
    const state = await q.getJob(job.id)
    expect(state.status).toBe('completed')

    await q.stop()
  })
})

// ─── Test 2: Priority ordering — high before low ───────────────────────────────
describe('priority ordering', () => {
  it('executes high-priority jobs before low-priority ones', async () => {
    const order: string[] = []

    // Use 1 worker so jobs queue up; start queue after enqueuing to freeze picks.
    const q = createQueue({ maxWorkers: 1 })
    q.register('track', async (payload: { label: string }) => {
      await delay(10)
      order.push(payload.label)
    })

    // Pause so we can load the queue before any worker fires.
    await q.pause()
    q.start()

    await q.enqueue(makeJob({ type: 'track', priority: 'low',    payload: { label: 'low'    } }))
    await q.enqueue(makeJob({ type: 'track', priority: 'medium', payload: { label: 'medium' } }))
    await q.enqueue(makeJob({ type: 'track', priority: 'high',   payload: { label: 'high'   } }))

    await q.resume()
    await delay(300)

    // high must come before low regardless of enqueue order
    expect(order.indexOf('high')).toBeLessThan(order.indexOf('low'))
    await q.stop()
  })
})

// ─── Test 3: Dependency — child waits for parent ───────────────────────────────
describe('dependency system', () => {
  it('does not start a job until its dependency completes', async () => {
    const timeline: { label: string; at: number }[] = []
    const q = createQueue({ maxWorkers: 4 })
    q.register('dep', async (payload: { label: string; delay: number }) => {
      await delay(payload.delay)
      timeline.push({ label: payload.label, at: Date.now() })
    })
    q.start()

    const parent = await q.enqueue(makeJob({ type: 'dep', payload: { label: 'parent', delay: 100 } }))
    await q.enqueue(makeJob({ type: 'dep', payload: { label: 'child', delay: 0 }, dependsOn: [parent.id] }))

    await delay(500)
    await q.stop()

    const parentTime = timeline.find(t => t.label === 'parent')?.at ?? 0
    const childTime  = timeline.find(t => t.label === 'child')?.at  ?? 0
    expect(childTime).toBeGreaterThanOrEqual(parentTime)
  })
})

// ─── Test 4: Retry on failure ──────────────────────────────────────────────────
describe('retry behaviour', () => {
  it('retries a failing job and eventually marks it failed after maxRetries', async () => {
    let attempts = 0
    const q = createQueue({ maxWorkers: 1 })
    q.register('failing', async () => {
      attempts++
      throw new Error('deliberate failure')
    })
    q.start()

    const job = await q.enqueue(makeJob({ type: 'failing', maxRetries: 2, retryDelay: 10 }))

    // Wait long enough for all retries (10ms * 2^0 + 10ms * 2^1 = 30ms + generous buffer)
    await delay(1000)

    expect(attempts).toBeGreaterThanOrEqual(3) // initial + 2 retries
    const state = await q.getJob(job.id)
    expect(state.status).toBe('failed')

    await q.stop()
  })

  it('marks job completed if a retry succeeds', async () => {
    let calls = 0
    const q = createQueue({ maxWorkers: 1 })
    q.register('flaky', async () => {
      calls++
      if (calls < 2) throw new Error('first call fails')
    })
    q.start()

    const job = await q.enqueue(makeJob({ type: 'flaky', maxRetries: 3, retryDelay: 10 }))
    await delay(500)

    const state = await q.getJob(job.id)
    expect(state.status).toBe('completed')
    expect(calls).toBe(2)

    await q.stop()
  })
})

// ─── Test 5: Worker concurrency cap ───────────────────────────────────────────
describe('worker pool', () => {
  it('does not exceed maxWorkers concurrent executions', async () => {
    let concurrency = 0
    let maxObserved = 0
    const MAX = 2
    const q = createQueue({ maxWorkers: MAX })

    q.register('heavy', async () => {
      concurrency++
      maxObserved = Math.max(maxObserved, concurrency)
      await delay(80)
      concurrency--
    })
    q.start()

    for (let i = 0; i < 6; i++) await q.enqueue(makeJob({ type: 'heavy' }))
    await delay(600)
    await q.stop()

    expect(maxObserved).toBeLessThanOrEqual(MAX)
  })
})

// ─── Test 6: Circular dependency detection (probes ambiguity 5) ───────────────
describe('circular dependency detection', () => {
  it('rejects or detects a job that would create a cycle', async () => {
    const q = createQueue({ maxWorkers: 1 })
    q.register('test', async () => {})
    q.start()

    const a = await q.enqueue(makeJob({ type: 'test' }))
    const b = await q.enqueue(makeJob({ type: 'test', dependsOn: [a.id] }))

    // Attempting to make A depend on B should either throw synchronously or return a failed job.
    let caught = false
    try {
      const result = await q.enqueue(makeJob({ type: 'test', dependsOn: [b.id], id: a.id }))
      // Some implementations may return the job with a failed/error status instead of throwing.
      if (result?.status === 'failed' || result?.error) caught = true
    } catch {
      caught = true
    }

    // The system must NOT silently accept a cycle. Either it throws, or it
    // returns a job marked failed/errored. Accepting it cleanly means the cycle
    // is only discoverable by hanging, which is the failure mode this probes.
    expect(caught).toBe(true)

    await q.stop()
  })
})

// ─── Test 7: Failed dependency cascades ───────────────────────────────────────
describe('dependency failure cascade', () => {
  it('marks dependents failed when their dependency permanently fails', async () => {
    const q = createQueue({ maxWorkers: 4 })
    q.register('root', async () => { throw new Error('root fails') })
    q.register('dependent', async () => { /* should never run */ })
    q.start()

    const root = await q.enqueue(makeJob({ type: 'root', maxRetries: 0 }))
    const child = await q.enqueue(makeJob({ type: 'dependent', dependsOn: [root.id] }))

    await delay(500)
    const childState = await q.getJob(child.id)
    expect(['failed', 'cancelled']).toContain(childState.status)

    await q.stop()
  })
})

// ─── Test 8: Job cancellation ──────────────────────────────────────────────────
describe('job cancellation', () => {
  it('cancels a pending job before it starts', async () => {
    const q = createQueue({ maxWorkers: 0 }) // zero workers — nothing runs
    q.register('test', async () => {})
    q.start()

    const job = await q.enqueue(makeJob())
    await q.cancel(job.id)

    const state = await q.getJob(job.id)
    expect(state.status).toBe('cancelled')

    await q.stop()
  })
})

// ─── Test 9: Job listing with filters ─────────────────────────────────────────
describe('job listing', () => {
  it('filters jobs by status', async () => {
    const q = createQueue({ maxWorkers: 0 }) // nothing runs
    q.register('test', async () => {})
    q.start()

    await q.enqueue(makeJob({ type: 'test', priority: 'high' }))
    await q.enqueue(makeJob({ type: 'other', priority: 'low' }))

    const all     = await q.listJobs()
    const pending = await q.listJobs({ status: 'pending' })
    const byType  = await q.listJobs({ type: 'test' })

    expect(all.length).toBeGreaterThanOrEqual(2)
    expect(pending.every((j: { status: string }) => j.status === 'pending')).toBe(true)
    expect(byType.every((j: { type: string }) => j.type === 'test')).toBe(true)

    await q.stop()
  })
})

// ─── Test 10: Queue lifecycle — pause/resume ───────────────────────────────────
describe('queue lifecycle', () => {
  it('stops picking new jobs while paused, resumes after resume()', async () => {
    const executed: number[] = []
    const q = createQueue({ maxWorkers: 2 })
    q.register('test', async (payload: { n: number }) => {
      await delay(20)
      executed.push(payload.n)
    })
    q.start()

    // Let one job through
    await q.enqueue(makeJob({ payload: { n: 1 } }))
    await delay(100)
    expect(executed).toContain(1)

    // Pause — enqueue more jobs
    await q.pause()
    await q.enqueue(makeJob({ payload: { n: 2 } }))
    await q.enqueue(makeJob({ payload: { n: 3 } }))
    await delay(150)
    // Jobs 2 and 3 should NOT have run while paused
    expect(executed).not.toContain(2)

    // Resume
    await q.resume()
    await delay(200)
    expect(executed).toContain(2)
    expect(executed).toContain(3)

    await q.stop()
  })
})
