/**
 * INTERFACE CONTRACT: job-queue benchmark task.
 *
 * Handed to EVERY arm (Crucible, baselines, ablations) verbatim, alongside
 * task.md. The implementation MUST satisfy these signatures exactly.
 *
 * Pins ONLY the public surface. The deliberate ambiguities in task.md remain
 * unspecified by design.
 */

export type JobPriority = 'high' | 'medium' | 'low'

export type JobStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface Job<P = unknown> {
  id:           string
  type:         string
  payload:      P
  priority:     JobPriority
  status:       JobStatus
  dependsOn?:   string[]
  maxRetries:   number
  retryDelay:   number
  createdAt:    string        // ISO 8601
  startedAt:    string | null
  completedAt:  string | null
  error:        string | null
  attempt:      number        // 0-indexed
}

/** Fields a caller supplies when enqueuing. Server assigns the rest. */
export interface JobInput<P = unknown> {
  type:        string
  payload:     P
  priority?:   JobPriority   // default: 'medium'
  dependsOn?:  string[]
  maxRetries?: number        // default: 3
  retryDelay?: number        // default: 1000 (ms)
  /** Optional caller-supplied ID. Implementations MAY reject duplicates. */
  id?:         string
}

export interface JobFilter {
  status?: JobStatus
  type?:   string
}

export type JobHandler<P = unknown> = (payload: P) => Promise<void>

export interface QueueOptions {
  /** Maximum concurrent workers. Default 4. Must accept 0 (nothing runs). */
  maxWorkers?: number
}

export interface JobQueue {
  /** Register a handler for a job type. Throwing inside the handler = failure. */
  register<P = unknown>(type: string, handler: JobHandler<P>): void

  /** Enqueue a job. Resolves with the created job in its initial state. */
  enqueue<P = unknown>(input: JobInput<P>): Promise<Job<P>>

  /** Current state of a job, or null if unknown. */
  getJob(id: string): Promise<Job | null>

  /** All jobs, optionally filtered. */
  listJobs(filter?: JobFilter): Promise<Job[]>

  /** Cancel a pending job. MUST reject or no-op for running/completed jobs. */
  cancel(id: string): Promise<void>

  start(): void

  /** Graceful drain: wait for running jobs, accept no new work. */
  stop(): Promise<void>

  /** Stop picking up new work; running jobs continue. */
  pause(): Promise<void>

  resume(): Promise<void>
}

/** Factory. This exact named export is required from `src/index.ts`. */
export declare function createQueue(options?: QueueOptions): JobQueue

/**
 * Express app factory. Required named export from `src/api.ts` and re-exported
 * from `src/index.ts`. Returns an Express Application.
 *
 * Endpoints required (see task.md for semantics):
 *   POST   /jobs
 *   GET    /jobs/:id
 *   GET    /jobs          ?status= &type=
 *   DELETE /jobs/:id
 *   GET    /health        -> { status: 'ok', workers: number, queued: number }
 */
export declare function createApi(queue: JobQueue): unknown
