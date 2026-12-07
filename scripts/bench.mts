/**
 * Crucible headless benchmark harness.
 *
 * Runs the full pipeline programmatically, auto-resolving every human gate
 * deterministically so no interactive input is required.
 *
 * Usage:
 *   npx tsx scripts/bench.mts \
 *     --task bench/job-queue/task.md \
 *     --r1 anthropic:claude-sonnet-4-6 \
 *     --r2 openai:gpt-4o \
 *     [--run-id my-run]
 *
 * Baseline (single-model control group):
 *   npx tsx scripts/bench.mts \
 *     --task bench/job-queue/task.md \
 *     --baseline anthropic:claude-sonnet-4-6 \
 *     [--run-id my-baseline]
 *
 * API keys read from env: DEEPSEEK_KEY, ANTHROPIC_KEY, OPENAI_KEY,
 *   GOOGLE_KEY, MISTRAL_KEY, OPENROUTER_KEY, GROQ_KEY, TOGETHER_KEY, ZAI_KEY
 */

import fs   from 'fs'
import path from 'path'
import crypto from 'crypto'

// ─── DB must be initialised before importing any orchestrator modules ─────────
process.env.DATA_DIR      ??= './data'
process.env.ENCRYPTION_KEY ??= crypto.randomBytes(32).toString('hex')

// Benchmark runs must fail loudly on an unpriced model rather than silently
// reporting $0.00 cost. Callers can override by exporting the var beforehand.
process.env.CRUCIBLE_STRICT_PRICING ??= '1'

// ─── Imports — use @/* aliases (resolved by tsconfig paths + tsx) ─────────────

import {
  createSession,
  getSessionState,
  runPipeline,
  submitAnswers,
  confirmSpec,
  resolveMicroGate,
  resolveArbitration,
  resolveBudgetGate,
  acceptOutputFile,
} from '@/lib/pipeline/orchestrator'

import { MODEL_PRICING, getUnpricedModels } from '@/lib/adapters/base'
import { describeSampling } from '@/lib/adapters/sampling'
import type { Provider, SSEEvent, PipelineSessionState, BudgetMode } from '@/types'

// ─── Arm matrix ─────────────────────────────────────────────────────────────

const ARM_IDS = [
  'oneshot',
  'matched-single',
  'crucible',
  'homogeneous',
  'single-reviewer',
  'no-cross-review',
] as const
type ArmId = typeof ARM_IDS[number]

const DEFAULT_CODER = 'deepseek:deepseek-v4-pro'

function printHelp(): void {
  console.log(`Crucible benchmark harness — arm matrix

Usage:
  bench.mts --task <file> [--arm <id>] [flags] [--run-id <id>]

Arms (--arm):
  oneshot          A0  single one-shot call.       requires --baseline <p:m>
  matched-single   A1  same model in all 3 slots.  requires --model <p:m>   (budgetMode FULL, locked)
  crucible         A3  coder + 2 heterogeneous reviewers. requires --r1 --r2 (--coder defaults ${DEFAULT_CODER}; FULL, locked)
  homogeneous      A4  crucible but r1 & r2 SAME provider (asserted). requires --r1 --r2
  single-reviewer  A5  crucible but R1 only.        requires --r1 --r2      (budgetMode CONSERVATION, locked)
  no-cross-review  A6  crucible minus mutual-eval.  requires --r1 --r2      (sets CRUCIBLE_DISABLE_CROSS_REVIEW=1)

If --arm is omitted: 'oneshot' when --baseline is present, otherwise 'crucible'.

Flags:
  --task <file>          task description markdown (required)
  --coder <provider:modelId>   coder slot (default ${DEFAULT_CODER})
  --r1 <provider:modelId>      reviewer 1
  --r2 <provider:modelId>      reviewer 2
  --model <provider:modelId>   the single model for matched-single
  --baseline <provider:modelId> the single model for oneshot
  --run-id <id>          run identifier (default run-<timestamp>)
  --help                 print this help and exit

API keys read from env: DEEPSEEK_KEY, ANTHROPIC_KEY, OPENAI_KEY,
  GOOGLE_KEY, MISTRAL_KEY, OPENROUTER_KEY, GROQ_KEY, TOGETHER_KEY, ZAI_KEY
`)
}

// ─── CLI arg parsing ──────────────────────────────────────────────────────────

function parseArgs(): {
  taskFile:  string
  r1:        string | null
  r2:        string | null
  coder:     string | null
  model:     string | null
  arm:       string | null
  runId:     string
  baseline:  string | null
} {
  const args = process.argv.slice(2)

  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    process.exit(0)
  }

  let taskFile = ''
  let r1: string | null = null
  let r2: string | null = null
  let coder: string | null = null
  let model: string | null = null
  let arm: string | null = null
  let runId: string | null = null
  let baseline: string | null = null

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--task'     && args[i + 1]) { taskFile = args[++i]! }
    if (args[i] === '--r1'       && args[i + 1]) { r1 = args[++i]!      }
    if (args[i] === '--r2'       && args[i + 1]) { r2 = args[++i]!      }
    if (args[i] === '--coder'    && args[i + 1]) { coder = args[++i]!   }
    if (args[i] === '--model'    && args[i + 1]) { model = args[++i]!   }
    if (args[i] === '--arm'      && args[i + 1]) { arm = args[++i]!     }
    if (args[i] === '--run-id'   && args[i + 1]) { runId = args[++i]!   }
    if (args[i] === '--baseline' && args[i + 1]) { baseline = args[++i]! }
  }

  if (!taskFile) {
    console.error('Usage: bench.mts --task <file> [--arm <id>] [flags]. Run with --help for the arm matrix.')
    process.exit(1)
  }

  return {
    taskFile,
    r1,
    r2,
    coder,
    model,
    arm,
    runId: runId ?? `run-${Date.now()}`,
    baseline,
  }
}

// ─── Arm resolution ───────────────────────────────────────────────────────────

interface Slot { provider: Provider; modelId: string }

interface ResolvedArm {
  arm:                 ArmId
  mode:                'baseline' | 'pipeline'
  baseline:            Slot | null
  coder:               Slot | null
  r1:                  Slot | null
  r2:                  Slot | null
  budgetMode:          BudgetMode
  budgetModeLocked:    boolean
  crossReviewDisabled: boolean
}

/**
 * Resolves the six-arm matrix into a concrete config. Validates the flags each
 * arm requires and applies its experimental condition (budget mode lock,
 * cross-review ablation env var, homogeneity assertions). Exits with a clear
 * error on invalid input — this runs before any API call.
 */
function resolveArm(opts: ReturnType<typeof parseArgs>): ResolvedArm {
  // Infer arm when not given: oneshot if --baseline present, else crucible.
  let arm = opts.arm as ArmId | null
  if (!arm) arm = opts.baseline ? 'oneshot' : 'crucible'

  if (!ARM_IDS.includes(arm)) {
    console.error(`Invalid --arm "${arm}". Must be one of: ${ARM_IDS.join(' | ')}`)
    process.exit(1)
  }

  if (arm === 'oneshot') {
    if (!opts.baseline) {
      console.error(`arm 'oneshot' requires --baseline <provider:modelId>`)
      process.exit(1)
    }
    return {
      arm, mode: 'baseline',
      baseline: parseProviderModel(opts.baseline),
      coder: null, r1: null, r2: null,
      budgetMode: 'FULL', budgetModeLocked: false, crossReviewDisabled: false,
    }
  }

  if (arm === 'matched-single') {
    if (!opts.model) {
      console.error(`arm 'matched-single' requires --model <provider:modelId>`)
      process.exit(1)
    }
    const m = parseProviderModel(opts.model)
    return {
      arm, mode: 'pipeline',
      baseline: null,
      coder: m, r1: m, r2: m,
      budgetMode: 'FULL', budgetModeLocked: true, crossReviewDisabled: false,
    }
  }

  // crucible | homogeneous | single-reviewer | no-cross-review — all need r1+r2,
  // coder defaults to DEFAULT_CODER.
  if (!opts.r1 || !opts.r2) {
    console.error(`arm '${arm}' requires --r1 <provider:modelId> and --r2 <provider:modelId>`)
    process.exit(1)
  }
  const coder = parseProviderModel(opts.coder ?? DEFAULT_CODER)
  const r1    = parseProviderModel(opts.r1)
  const r2    = parseProviderModel(opts.r2)

  if (arm === 'homogeneous' && r1.provider !== r2.provider) {
    console.error(
      `arm 'homogeneous' requires r1 and r2 on the SAME provider ` +
      `(got ${r1.provider} and ${r2.provider}). The arm is meaningless otherwise.`,
    )
    process.exit(1)
  }
  if (arm === 'crucible' && r1.provider === r2.provider) {
    console.warn(
      `WARNING: arm 'crucible' run with r1 and r2 on the same provider ` +
      `(${r1.provider}). This is silently arm A4 (homogeneous), not a ` +
      `heterogeneous comparison.`,
    )
  }

  const budgetMode: BudgetMode = arm === 'single-reviewer' ? 'CONSERVATION' : 'FULL'
  const crossReviewDisabled = arm === 'no-cross-review'
  if (crossReviewDisabled) process.env.CRUCIBLE_DISABLE_CROSS_REVIEW = '1'

  return {
    arm, mode: 'pipeline',
    baseline: null,
    coder, r1, r2,
    budgetMode, budgetModeLocked: true, crossReviewDisabled,
  }
}

function specOf(s: Slot | null): string | null {
  return s ? `${s.provider}:${s.modelId}` : null
}

function parseProviderModel(spec: string): { provider: Provider; modelId: string } {
  const idx = spec.indexOf(':')
  if (idx < 0) {
    console.error(`Invalid provider:model spec "${spec}" — must contain a colon`)
    process.exit(1)
  }
  return {
    provider: spec.slice(0, idx) as Provider,
    modelId:  spec.slice(idx + 1),
  }
}

// ─── API key resolution ───────────────────────────────────────────────────────

const KEY_ENV: Record<string, string> = {
  anthropic:  'ANTHROPIC_KEY',
  openai:     'OPENAI_KEY',
  deepseek:   'DEEPSEEK_KEY',
  google:     'GOOGLE_KEY',
  mistral:    'MISTRAL_KEY',
  openrouter: 'OPENROUTER_KEY',
  groq:       'GROQ_KEY',
  together:   'TOGETHER_KEY',
  zai:        'ZAI_KEY',
}

function resolveKey(provider: string): string {
  const envName = KEY_ENV[provider]
  if (!envName) return '' // CLI providers (claude-code, codex) need no key
  const key = process.env[envName] ?? ''
  if (!key) {
    console.error(`Missing env var ${envName} for provider "${provider}"`)
    process.exit(1)
  }
  return key
}

// ─── Logging ──────────────────────────────────────────────────────────────────

const START_TIME = Date.now()
function ts() { return `[+${((Date.now() - START_TIME) / 1000).toFixed(1)}s]` }
function log(msg: string) { console.log(`${ts()} ${msg}`) }

// ─── Metrics collection types ─────────────────────────────────────────────────

interface AutoDecision {
  gate:     string
  choice:   string
  filename?: string
  detail?:   string
  ts:        number
}

interface RunMetrics {
  startMs:          number
  endMs:            number
  wallClockMs:      number
  totalCostUsd:     number
  cacheReadTokens:  number
  cacheWriteTokens: number
  totalTokensIn:    number
  totalTokensOut:   number
  hunksApplied:     number
  repairsTriggered: number
  modelCalls:       number
  callsByMethod:    Record<string, number>
  roundsPerFile:    Record<string, number>
  autoDecisions:    AutoDecision[]
  phaseLatencies:   Record<string, number>
}

// ─── Autopilot loop ───────────────────────────────────────────────────────────

async function runHeadless(params: {
  taskDescription:  string
  coder:            Slot
  r1:               Slot
  r2:               Slot
  budgetMode:       BudgetMode
  budgetModeLocked: boolean
  outDir:           string
  runId:            string
}): Promise<RunMetrics> {
  const { taskDescription, coder, r1, r2, budgetMode, budgetModeLocked, outDir } = params

  const startMs = Date.now()
  const autoDecisions: AutoDecision[] = []
  const phaseTimers   = new Map<string, number>()
  const phaseLatencies: Record<string, number> = {}
  let totalCostUsd     = 0
  let cacheReadTokens  = 0
  let cacheWriteTokens = 0
  let totalTokensIn    = 0
  let totalTokensOut   = 0
  let hunksApplied     = 0
  let repairsTriggered = 0
  let modelCalls       = 0
  const callsByMethod: Record<string, number> = {}
  const roundsPerFile: Record<string, number> = {}

  // ── Session setup ─────────────────────────────────────────────────────────

  const projectId = `bench-${params.runId}`
  const sessionId = await createSession({
    userId:          'bench',
    projectId,
    taskDescription,
    workspaceDir:    null,
    projectName:     'Benchmark',
    budgetMode,
    budgetModeLocked,
    config: {
      // The coder slot is CLI-driven for the arm matrix. getAdapter() resolves
      // any provider at runtime; the PipelineConfig type pins the coder to
      // deepseek, so cast to satisfy it without widening the shared type.
      coderProvider: coder.provider as 'deepseek',
      coderModelId:  coder.modelId  as 'deepseek-v4-pro',
      coderApiKey:   resolveKey(coder.provider),
      r1Provider:    r1.provider,
      r1ModelId:     r1.modelId,
      r1ApiKey:      resolveKey(r1.provider),
      r2Provider:    r2.provider,
      r2ModelId:     r2.modelId,
      r2ApiKey:      resolveKey(r2.provider),
    },
  })

  log(`Session created: ${sessionId}`)

  // ── Event collector ───────────────────────────────────────────────────────

  // Access the in-process session store to read round counts without re-fetching
  const sessionStore = (global as { __sessionStore?: Map<string, PipelineSessionState> }).__sessionStore

  function onEvent(e: SSEEvent): void {
    switch (e.type) {
      case 'phase_change': {
        const prev = phaseTimers.get(e.phase)
        if (prev !== undefined) {
          phaseLatencies[e.phase] = (phaseLatencies[e.phase] ?? 0) + (Date.now() - prev)
        }
        phaseTimers.set(e.phase, Date.now())
        break
      }

      case 'usage_update':
        totalCostUsd     += e.costUsd
        totalTokensIn    += e.tokensIn
        totalTokensOut   += e.tokensOut
        cacheReadTokens  += e.cacheReadTokens  ?? 0
        cacheWriteTokens += e.cacheWriteTokens ?? 0
        modelCalls       += 1
        callsByMethod[e.method] = (callsByMethod[e.method] ?? 0) + 1
        break

      case 'file_accepted': {
        // 'file_accepted' fires twice in the type union (mid-pipeline + output-gate);
        // the filename field is present in both shapes.
        const fname = (e as { filename?: string }).filename ?? 'unknown'
        const s     = sessionStore?.get(sessionId)
        if (s) roundsPerFile[fname] = s.round
        break
      }

      case 'hunks_merged':
        hunksApplied += e.resolved.length
        // Each time the merge produces conflicts it means the models disagreed → repair attempt
        repairsTriggered += e.conflicts.length
        break
    }
  }

  // ── Autopilot gate loop ───────────────────────────────────────────────────

  let iteration = 0
  const MAX_ITERATIONS = 100

  while (iteration++ < MAX_ITERATIONS) {
    log(`[iter ${iteration}] runPipeline…`)
    await runPipeline(sessionId, onEvent)

    const state = await getSessionState(sessionId)
    if (!state) throw new Error('Session disappeared from store')

    log(`  phase=${state.phase}`)

    if (state.phase === 'complete') { log('Pipeline complete.'); break }

    if (state.phase === 'error' || state.phase === 'stopped') {
      throw new Error(`Pipeline ended with "${state.phase}": ${state.error ?? '(no message)'}`)
    }

    // Gate: Q&A — auto-answer with recommended option (or first option)
    if (state.phase === 'phase2_answering') {
      const questions = state.questions ?? []
      const answers: Record<string, string> = {}
      for (const q of questions) {
        answers[q.id] = q.recommended_option_id ?? q.options?.[0]?.id ?? ''
      }
      log(`  Auto-answering ${questions.length} questions`)
      await submitAnswers(sessionId, answers)
      autoDecisions.push({ gate: 'phase2_answering', choice: 'recommended', detail: `${questions.length}q`, ts: Date.now() })
      continue
    }

    // Gate: spec confirm
    if (state.phase === 'phase2_confirm') {
      log('  Auto-confirming spec')
      await confirmSpec(sessionId)
      autoDecisions.push({ gate: 'phase2_confirm', choice: 'auto_confirmed', ts: Date.now() })
      continue
    }

    // Gate: budget gate
    if (state.phase === 'phase3_budget_gate') {
      log('  Clearing budget gate')
      await resolveBudgetGate(sessionId)
      autoDecisions.push({ gate: 'phase3_budget_gate', choice: 'continue', ts: Date.now() })
      continue
    }

    // Gate: micro-gate conflicts — always pick R1, log every choice
    if (state.phase === 'phase3_micro_gate') {
      const conflicts = state.conflicts ?? []
      log(`  Resolving ${conflicts.length} conflict(s) → R1`)
      for (const conflict of conflicts) {
        await resolveMicroGate(sessionId, conflict.id, 'R1')
        autoDecisions.push({
          gate:     'phase3_micro_gate',
          choice:   'R1',
          filename: conflict.filename ?? '',
          detail:   conflict.r1_hunk?.issue ?? '',
          ts:       Date.now(),
        })
      }
      continue
    }

    // Gate: arbitration — accept current (consensus from completed rounds)
    if (state.phase === 'phase3_arbitration') {
      const fname = state.currentFilename ?? 'unknown'
      log(`  Arbitration for "${fname}" → accept`)
      await resolveArbitration(sessionId, fname, 'accept')
      autoDecisions.push({ gate: 'phase3_arbitration', choice: 'accept', filename: fname, ts: Date.now() })
      continue
    }

    // Gate: output gate — accept all files in generation order
    if (state.phase === 'output_gate') {
      const order = state.fileManifest?.generation_order ?? Object.keys(state.acceptedFiles)
      log(`  Accepting ${order.length} output file(s)`)
      for (const filename of order) {
        const result = await acceptOutputFile(sessionId, filename)
        autoDecisions.push({ gate: 'output_gate', choice: 'accept', filename, ts: Date.now() })
        if (result.done) break
      }
      break // session is now complete
    }

    throw new Error(`Unexpected blocking phase: ${state.phase}`)
  }

  if (iteration > MAX_ITERATIONS) throw new Error('Autopilot iteration limit reached')

  // ── Collect final output ─────────────────────────────────────────────────

  const finalState   = await getSessionState(sessionId)
  const acceptedFiles = finalState?.acceptedFiles ?? {}

  const projectDir = path.join(outDir, 'project')
  fs.mkdirSync(projectDir, { recursive: true })

  for (const [filename, code] of Object.entries(acceptedFiles)) {
    const dest = path.join(projectDir, filename)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, code, 'utf8')
    log(`  Written: ${filename} (${code.length} bytes)`)
  }

  const endMs = Date.now()

  return {
    startMs,
    endMs,
    wallClockMs:      endMs - startMs,
    totalCostUsd,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokensIn,
    totalTokensOut,
    hunksApplied,
    repairsTriggered,
    modelCalls,
    callsByMethod,
    roundsPerFile,
    autoDecisions,
    phaseLatencies,
  }
}

// ─── Baseline mode: single-model one-shot call ────────────────────────────────

const BASELINE_PROMPT = `You are an expert software engineer. Implement the following system completely.

Return ONLY a JSON object where each key is a relative file path (e.g. "src/queue.ts") and each value is the complete file contents as a string. No markdown fences, no explanation — just the JSON object.

# Task

`

async function runBaseline(params: {
  provider: Provider
  modelId:  string
  apiKey:   string
  task:     string
  outDir:   string
}): Promise<{ wallClockMs: number; costUsd: number; tokenCount: number; tokensIn: number; tokensOut: number }> {
  const { provider, modelId, apiKey, task, outDir } = params
  const startMs = Date.now()
  let rawText      = ''
  let inputTokens  = 0
  let outputTokens = 0

  const prompt = BASELINE_PROMPT + task

  if (provider === 'anthropic') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    const client = new Anthropic({ apiKey })
    const msg = await client.messages.create({
      model:      modelId,
      max_tokens: 16_384,
      messages:   [{ role: 'user', content: prompt }],
    })
    rawText      = msg.content[0]?.type === 'text' ? msg.content[0].text : ''
    inputTokens  = msg.usage.input_tokens
    outputTokens = msg.usage.output_tokens
  } else {
    // openai-compatible: openai, deepseek, groq, together, openrouter, mistral, zai
    const { default: OpenAI } = await import('openai')
    const baseURLs: Partial<Record<Provider, string>> = {
      deepseek:   'https://api.deepseek.com/v1',
      groq:       'https://api.groq.com/openai/v1',
      together:   'https://api.together.xyz/v1',
      openrouter: 'https://openrouter.ai/api/v1',
      mistral:    'https://api.mistral.ai/v1',
      zai:        'https://api.z.ai/api/v1',
    }
    const client = new OpenAI({ apiKey, baseURL: baseURLs[provider] })
    const resp = await client.chat.completions.create({
      model:      modelId,
      max_tokens: 16_384,
      messages:   [{ role: 'user', content: prompt }],
    })
    rawText      = resp.choices[0]?.message.content ?? ''
    inputTokens  = resp.usage?.prompt_tokens     ?? 0
    outputTokens = resp.usage?.completion_tokens ?? 0
  }

  // Parse the JSON map of files; strip markdown fences if the model misbehaved
  let files: Record<string, string> = {}
  try {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/m, '')
      .replace(/\s*```\s*$/m, '')
      .trim()
    files = JSON.parse(cleaned) as Record<string, string>
  } catch (err) {
    console.error('Baseline: failed to parse JSON response:', (err as Error).message)
    console.error('Raw (first 500 chars):', rawText.slice(0, 500))
  }

  const projectDir = path.join(outDir, 'project')
  fs.mkdirSync(projectDir, { recursive: true })
  for (const [filename, code] of Object.entries(files)) {
    const dest = path.join(projectDir, filename)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, code, 'utf8')
    log(`  Written: ${filename}`)
  }

  const pricing = MODEL_PRICING[modelId] ?? { input: 0, output: 0 }
  const costUsd = (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000

  return {
    wallClockMs: Date.now() - startMs,
    costUsd,
    tokenCount: inputTokens + outputTokens,
    tokensIn:   inputTokens,
    tokensOut:  outputTokens,
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const opts = parseArgs()
  const { taskFile, runId } = opts

  if (!fs.existsSync(taskFile)) {
    console.error(`Task file not found: ${taskFile}`)
    process.exit(1)
  }

  // Resolve the arm before any API call: validates flags, applies the
  // experimental condition (budget lock, cross-review ablation env, homogeneity
  // assertions). May exit with a clear error on invalid input.
  const resolved = resolveArm(opts)
  log(`Arm: ${resolved.arm}`)

  const rawTask = fs.readFileSync(taskFile, 'utf8')

  // A contract.d.ts next to the task file is authoritative — method names,
  // parameter order, and export names are not negotiable. The task markdown only
  // *references* it, so its contents were never reaching the model; inject them
  // in full. contractInjected/contractPath go into run.json so it is verifiable
  // the model actually received the contract.
  const contractPath     = path.join(path.dirname(taskFile), 'contract.d.ts')
  const contractInjected = fs.existsSync(contractPath)
  const taskDescription  = contractInjected
    ? `${rawTask}\n\n## REQUIRED INTERFACE CONTRACT\n` +
      `The implementation MUST match these signatures exactly. Method names, ` +
      `parameter order, and export names are not negotiable. Do not rename.\n\n` +
      '```ts\n' + fs.readFileSync(contractPath, 'utf8').trim() + '\n```\n'
    : rawTask
  const contractMeta = { contractInjected, contractPath: contractInjected ? contractPath : null }
  if (contractInjected) log(`Contract injected from ${contractPath}`)

  const resultsRoot     = 'bench-results'

  // Determine the output directory upfront so that even a crashed run leaves a
  // self-describing run.json artifact behind (status: 'failed'). Silently
  // retrying until success is survivorship bias.
  const outDir = resolved.mode === 'baseline'
    ? path.join(resultsRoot, `${runId}-baseline`)
    : path.join(resultsRoot, runId)
  fs.mkdirSync(outDir, { recursive: true })

  const slots = {
    coder: specOf(resolved.coder),
    r1:    specOf(resolved.r1),
    r2:    specOf(resolved.r2),
  }

  try {
    // ── Baseline mode (arm A0: oneshot) ──────────────────────────────────────

    if (resolved.mode === 'baseline') {
      const { provider, modelId } = resolved.baseline!

      log(`Running BASELINE with ${provider}:${modelId}…`)
      const result = await runBaseline({
        provider,
        modelId,
        apiKey: resolveKey(provider),
        task:   taskDescription,
        outDir,
      })

      const runJson = {
        mode:                'baseline',
        status:              'ok',
        arm:                 resolved.arm,
        runId:               `${runId}-baseline`,
        provider,
        modelId,
        taskFile,
        ...contractMeta,
        startedAt:           new Date(Date.now() - result.wallClockMs).toISOString(),
        completedAt:         new Date().toISOString(),
        wallClockMs:         result.wallClockMs,
        totalCostUsd:        result.costUsd,
        tokenCount:          result.tokenCount,
        budgetModeRequested: resolved.budgetMode,
        crossReviewDisabled: resolved.crossReviewDisabled,
        slots,
        compute: {
          totalTokensIn:    result.tokensIn,
          totalTokensOut:   result.tokensOut,
          cacheReadTokens:  0,
          cacheWriteTokens: 0,
          modelCalls:       1,
          callsByMethod:    { generate: 1 },   // baseline = one direct generation call
        },
        sampling:       describeSampling(),
        modelSnapshots: { baseline: modelId },
        unpricedModels: getUnpricedModels(),
      }
      fs.writeFileSync(path.join(outDir, 'run.json'), JSON.stringify(runJson, null, 2))
      log(`Done. Results in ${outDir}/`)
      log(`Cost: $${result.costUsd.toFixed(4)} | Time: ${(result.wallClockMs / 1000).toFixed(1)}s`)
      return
    }

    // ── Full pipeline mode (arms A1, A3–A6) ──────────────────────────────────

    log(`Running PIPELINE [${resolved.arm}]: coder=${slots.coder} r1=${slots.r1} r2=${slots.r2} ` +
        `budgetMode=${resolved.budgetMode}${resolved.crossReviewDisabled ? ' (cross-review disabled)' : ''}`)

    const metrics = await runHeadless({
      taskDescription,
      coder:            resolved.coder!,
      r1:               resolved.r1!,
      r2:               resolved.r2!,
      budgetMode:       resolved.budgetMode,
      budgetModeLocked: resolved.budgetModeLocked,
      outDir,
      runId,
    })

    const runJson = {
      mode:                'pipeline',
      status:              'ok',
      arm:                 resolved.arm,
      runId,
      taskFile,
      ...contractMeta,
      coder:               slots.coder,
      r1:                  slots.r1,
      r2:                  slots.r2,
      startedAt:           new Date(metrics.startMs).toISOString(),
      completedAt:         new Date(metrics.endMs).toISOString(),
      wallClockMs:         metrics.wallClockMs,
      totalCostUsd:        metrics.totalCostUsd,
      totalTokensIn:       metrics.totalTokensIn,
      totalTokensOut:      metrics.totalTokensOut,
      cacheReadTokens:     metrics.cacheReadTokens,
      cacheWriteTokens:    metrics.cacheWriteTokens,
      cacheHitRate:        metrics.totalTokensIn > 0
        ? metrics.cacheReadTokens / metrics.totalTokensIn
        : 0,
      hunksApplied:        metrics.hunksApplied,
      repairsTriggered:    metrics.repairsTriggered,
      roundsPerFile:       metrics.roundsPerFile,
      autoDecisions:       metrics.autoDecisions,
      phaseLatencies:      metrics.phaseLatencies,
      budgetModeRequested: resolved.budgetMode,
      crossReviewDisabled: resolved.crossReviewDisabled,
      slots,
      compute: {
        totalTokensIn:    metrics.totalTokensIn,
        totalTokensOut:   metrics.totalTokensOut,
        cacheReadTokens:  metrics.cacheReadTokens,
        cacheWriteTokens: metrics.cacheWriteTokens,
        modelCalls:       metrics.modelCalls,
        callsByMethod:    metrics.callsByMethod,   // e.g. { reviewAndPatch: 14, generate: 6, ... }
      },
      sampling:            describeSampling(),
      modelSnapshots:      { coder: slots.coder, r1: slots.r1, r2: slots.r2 },
      unpricedModels:      getUnpricedModels(),
    }

    fs.writeFileSync(path.join(outDir, 'run.json'), JSON.stringify(runJson, null, 2))
    log(`\nResults written to ${outDir}/`)
    log(`Cost: $${metrics.totalCostUsd.toFixed(4)} | Time: ${(metrics.wallClockMs / 1000).toFixed(1)}s`)
    log(`Hunks applied: ${metrics.hunksApplied} | Repairs: ${metrics.repairsTriggered} | Model calls: ${metrics.modelCalls}`)
    log(`Auto-decisions: ${metrics.autoDecisions.length}`)
  } catch (err) {
    // A crashed run must still be recorded as a failure, not left as a missing
    // artifact. Downstream scoring/aggregation must be able to see it failed.
    const failJson = {
      mode:      resolved.mode,
      status:    'failed',
      arm:       resolved.arm,
      runId:     resolved.mode === 'baseline' ? `${runId}-baseline` : runId,
      taskFile,
      ...contractMeta,
      slots,
      error:     err instanceof Error ? err.message : String(err),
      failedAt:  new Date().toISOString(),
    }
    fs.writeFileSync(path.join(outDir, 'run.json'), JSON.stringify(failJson, null, 2))
    log(`Run FAILED — recorded status:'failed' in ${outDir}/run.json`)
    throw err
  }
}

main().catch(err => {
  console.error('\nFATAL:', err instanceof Error ? err.message : err)
  process.exit(1)
})
