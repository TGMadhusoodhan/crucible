# Benchmark Task: Priority Job Queue System

Build a TypeScript job queue system with the following requirements.

## Core Requirements

### Job Model
Each job has:
- `id`: unique string identifier (auto-generated)
- `type`: string identifying the job kind (e.g. `"email"`, `"resize-image"`)
- `payload`: arbitrary JSON data
- `priority`: `"high"` | `"medium"` | `"low"`
- `status`: `"pending"` | `"running"` | `"completed"` | `"failed"` | `"cancelled"`
- `dependsOn`: optional array of job IDs that must complete before this job starts
- `maxRetries`: number of retry attempts on failure (default: 3)
- `retryDelay`: base delay in milliseconds for exponential backoff (default: 1000)
- `createdAt`, `startedAt`, `completedAt`: ISO timestamp strings (null if not yet reached)
- `error`: last error message if status is `"failed"`
- `attempt`: current attempt number (0-indexed)

### Worker Pool
- Configurable maximum concurrent workers (set at queue construction time, default: 4)
- Workers pick the next eligible job: eligible means status is `"pending"` and all dependencies are `"completed"`
- When the pool is at capacity, new jobs wait in queue rather than being rejected

### Priority Scheduling
- Jobs must be scheduled respecting priority order: `high` > `medium` > `low`

### Dependency System
- A job whose `dependsOn` list is non-empty must not start until every listed dependency has `status === "completed"`
- If a dependency permanently fails (exhausted all retries), all jobs that transitively depend on it should be moved to `"failed"` status with a descriptive error message

### Retry with Exponential Backoff
- On failure, if `attempt < maxRetries`, schedule a retry
- Retry delay formula: `retryDelay * 2^attempt` milliseconds
- After exhausting all retries, mark job `"failed"` permanently

### Job Handler Registration
Users register handlers by job type:
```typescript
queue.register('email', async (payload) => {
  // process the job
  // throw to indicate failure
})
```

### HTTP API (Express)
Expose a REST API with at least these endpoints:
- `POST /jobs` — enqueue a new job; body is the job fields (minus id/status/timestamps); returns the created job
- `GET /jobs/:id` — get current job state
- `GET /jobs` — list all jobs (support optional `?status=` and `?type=` query filters)
- `DELETE /jobs/:id` — cancel a pending job (cannot cancel running/completed)
- `GET /health` — returns `{ status: "ok", workers: <active count>, queued: <pending count> }`

### Queue Lifecycle
- `queue.start()` — begin processing
- `queue.stop()` — gracefully drain (wait for running jobs to finish, stop accepting new ones)
- `queue.pause()` / `queue.resume()` — pause/resume picking up new jobs without stopping current ones

## Deliberate Ambiguities

The following are **intentionally left unspecified**. Your choices should be consistent and defensible:

1. **Priority scheduling within the same priority band** — When multiple `high`-priority jobs are both eligible, which one runs first? (Options include FIFO by creation time, shortest-payload-first, or arbitrary.)

2. **Retry scheduling under load** — When a job needs to retry with a delay, does it go back to the front of its priority band, the back, or into a separate retry-hold area?

3. **Partial execution on retry** — Is the job handler assumed idempotent? If a handler throws after doing partial work, does the queue track that, or always restart the handler from scratch?

4. **Worker pool rejection vs. queuing** — If `maxWorkers` is reached and a new job is enqueued via the HTTP API, should the API response wait for a slot to open (backpressure), return immediately with the job in `"pending"` state, or reject with 429?

5. **Circular dependency detection** — Should `POST /jobs` validate that adding a dependency won't create a cycle (synchronous detection, fail fast), or detect it lazily when the job is about to start?

## Files to Produce

At minimum:
- `src/queue.ts` — the core `JobQueue` class
- `src/types.ts` — all shared TypeScript types and interfaces
- `src/api.ts` — Express HTTP server factory
- `src/index.ts` — entry point that wires everything together and exports the public API
- `package.json` — dependencies (`express`, `uuid` or similar)

The system should be fully runnable with `npm install && node dist/index.js` (or `ts-node src/index.ts`).

## Interface Contract

The implementation MUST satisfy the accompanying `contract.d.ts` exactly. In
particular, `createQueue` must be a named export from `src/index.ts` (and
`createApi` a named export from `src/api.ts`, re-exported from `src/index.ts`).
The deliberate ambiguities above remain unspecified — the contract pins only the
public surface.
