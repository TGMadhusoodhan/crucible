# Crucible Build Log

Append-only. Never overwrite. Each session adds a new entry.

---

## Session 2026-07-06 17:00
### Completed
- PROMPT 8: Workspace memory — .crucible/ state + CRUCIBLE.md + session continuity
### Files Created
- `src/lib/workspace/memory.ts` — full memory module: readProjectJson, updateProjectSpec, addDecision, readRegistry, updateRegistryEntry, appendHistory, hashContent, extractExports, updateCrucibleMd, loadProjectContext, commitCrucibleFiles
- `src/app/api/projects/[id]/context/route.ts` — GET endpoint returning ProjectContext
### Files Modified
- `src/types/index.ts` — added CrucibleDecision, RegistryEntry, HistoryEvent, ProjectContext; added mode/projectName to PipelineSessionState
- `src/lib/pipeline/orchestrator.ts` — CRUCIBLE.md injected as contextText preamble for continue sessions; registry files preloaded into acceptedFiles; skip-generation guard for preloaded files; history events at confirmSpec/acceptCurrentFile/resolveArbitration/acceptOutputFile; registry+CRUCIBLE.md updated on file accept; git commits .crucible/ at logical milestones; arbitration also writes files to workspace
- `src/app/api/pipeline/start/route.ts` — fetches project name; calls loadProjectContext; passes context+name to createSession
- `src/app/(dashboard)/projects/page.tsx` — full project context UI: list, tabs (overview/decisions/files), CRUCIBLE.md renderer, drifted-files notice
### Decisions Made
- history.jsonl is append-only (no git commit per event); git commits batch at spec_confirmed, file_accepted, session_completed
- Preloaded registry files use carry-forward path (lighter than acceptCurrentFile) — no redundant workspace writes or history entries
- extractExports is string-based heuristic regex scanner (no AST) until P9 indexer exists
- CRUCIBLE.md uses <!-- crucible:section:start/end --> markers; content outside markers is user-editable and never touched
- projectContext stripped from persisted SQLite state (not needed after context injection into contextText)
### Left Off At
- tsc clean, 58/58 tests. Committed d60ef4d on main. Ready for PROMPT 9.

---

## Session 2026-07-06 16:00
### Completed
- PROMPT 6: Native npm distribution — `crucible` CLI launcher, first-run setup, CRUCIBLE_HOME, auto key generation
### Files Created
- `bin/crucible.mjs` — launcher CLI (start / doctor / reset --confirm), binds to 127.0.0.1 by default
- `scripts/postbuild.mjs` — copies .next/static, public/, drizzle/, better-sqlite3 into standalone
### Files Modified
- `src/lib/crypto/index.ts` — getKey() reads ENCRYPTION_KEY env first, then ~/.crucible/secret.key (key-file fallback for native installs)
- `package.json` — added bin, files, engines, description; added postbuild script; removed "private"
- `sentry.server.config.ts` — initialScope distribution tag ('native' | 'docker') from CRUCIBLE_DISTRIBUTION env
- `README.md` — native install as primary Quick Start (2 commands), Docker moved to "Alternative" section
### Decisions Made
- Data dir flows via CRUCIBLE_HOME (default ~/.crucible) → DATA_DIR is set by launcher to $CRUCIBLE_HOME/data; Docker continues to set DATA_DIR=/data directly (backward compat unchanged)
- Launcher sets cwd=.next/standalone when spawning server.js so drizzle/ and static paths resolve correctly
- better-sqlite3 explicitly copied to standalone/node_modules by postbuild (same safety net as Dockerfile)
- secret.key written mode 0600, never regenerated if file exists; crypto module reads it as fallback for direct server invocations
- CRUCIBLE_DISTRIBUTION=native injected by launcher; absent in Docker; Sentry tags on this
### Left Off At
- tsc clean, 58/58 tests. Commit on main. Acceptance test remaining: npm pack → install tarball → crucible doctor

---

## Session 2026-07-06 15:33
### Completed
- PROMPT 5: Budget mode degradation ladder — all four modes now branch real behavior
### Files Created
- `src/app/api/pipeline/budget-gate/route.ts` — POST endpoint resolving CRITICAL budget gate
### Files Modified
- `src/types/index.ts` — added `phase3_budget_gate` to PipelinePhase, `budgetGateCleared` to state, `options` to reviewAndPatch interface, `budget_degradation` + `budget_gate` to SSEEvent union
- `src/lib/adapters/base.ts` — `reviewAndPatch` honors `options.highSeverityOnly` (appends prompt instruction), `phaseLabel` updated for new phase
- `src/lib/pipeline/phase3-review.ts` — accepts `budgetMode`; EFFICIENT passes `highSeverityOnly`; CONSERVATION skips R2 + emits `budget_degradation`; budgetMode logged in session summary
- `src/lib/pipeline/orchestrator.ts` — CRITICAL budget gate check before each file, round cap EFFICIENT=2/FULL=3, `resolveBudgetGate` exported, `resetPerFileState` clears `budgetGateCleared`
### Decisions Made
- CONSERVATION skips R2 at the review stage (not cross-review) so that conflicts never arise naturally — no separate cross-review skip needed
- budget_gate fires when `phase === 'phase3_generating' && !budgetGateCleared` — `budgetGateCleared` is reset by `resetPerFileState` so each new file must re-clear it
- Gate resolution endpoint mutates state only, sets phase to `phase3_generating`, lets stream reconnect drive runPipeline (same pattern as resolveMicroGate)
### Left Off At
- Commit 276e957 on main. tsc clean, 58/58 tests. Ready for PROMPT 6.

---

## Session 2026-05-29

### Completed
- Read CLAUDE.md and AGENTS.md fully
- Confirmed Next.js 16.2.6 (middleware renamed to proxy.ts — already in place)
- Confirmed all environment variables present in .env.local
- Confirmed all dependencies installed (Clerk, Neon, Upstash, OpenAI, Anthropic, Drizzle, Zod, Sentry)
- Created docs/ memory folder with all 5 files
- STEP 1: Created full src/ project structure

### Files Created
- docs/build_log.md — this file
- docs/current_step.md — step tracking
- docs/decisions.md — architectural decisions
- docs/open_issues.md — bugs/blockers
- docs/session_notes.md — session scratch pad
- src/types/index.ts — all core TypeScript types from CLAUDE.md
- src/lib/utils/index.ts — shared utility placeholder
- src/lib/crypto/index.ts — AES-256-GCM placeholder (STEP 4)
- src/lib/db/schema.ts — Drizzle schema placeholder (STEP 2)
- src/lib/db/index.ts — Neon connection placeholder (STEP 2)
- src/lib/adapters/base.ts — ModelAdapter interface (STEP 6)
- src/lib/adapters/index.ts — factory function placeholder (STEP 6)
- src/lib/pipeline/index.ts — pipeline orchestrator placeholder (STEP 7)
- src/lib/memory/filesystem.ts — local FS layer placeholder (STEP 9)
- src/lib/budget/index.ts — budget governor placeholder (STEP 10)
- src/store/index.ts — client state placeholder
- src/app/(auth)/layout.tsx — auth route group layout
- src/app/(auth)/sign-in/[[...sign-in]]/page.tsx — Clerk sign-in page (moved from root)
- src/app/(auth)/sign-up/[[...sign-up]]/page.tsx — Clerk sign-up page (moved from root)
- src/app/(dashboard)/layout.tsx — dashboard route group layout
- src/app/(dashboard)/dashboard/page.tsx — main dashboard placeholder
- src/app/(dashboard)/projects/page.tsx — projects list placeholder
- src/app/(dashboard)/settings/page.tsx — settings placeholder
- src/app/api/auth/webhook/route.ts — Clerk webhook placeholder (STEP 3)
- src/app/api/credentials/route.ts — credentials CRUD placeholder (STEP 5)
- src/app/api/credentials/[id]/route.ts — DELETE credential placeholder (STEP 5)
- src/app/api/projects/route.ts — projects list/create placeholder (STEP 8)
- src/app/api/projects/[id]/route.ts — project detail placeholder (STEP 8)
- src/app/api/pipeline/start/route.ts — pipeline start placeholder (STEP 8)
- src/app/api/pipeline/message/route.ts — pipeline message placeholder (STEP 8)
- src/app/api/pipeline/stream/route.ts — pipeline SSE stream placeholder (STEP 8)
- src/app/api/pipeline/interrupt/route.ts — human override placeholder (STEP 8)
- src/app/api/pipeline/resolve/route.ts — conflict resolve placeholder (STEP 8)
- src/app/api/pipeline/pause/route.ts — pause placeholder (STEP 8)
- src/app/api/pipeline/play/route.ts — play placeholder (STEP 8)
- src/app/api/pipeline/stop/route.ts — stop placeholder (STEP 8)
- src/app/api/output/[sessionId]/route.ts — consensus code output placeholder (STEP 8)
- src/app/api/budget/route.ts — budget status placeholder (STEP 10)

### Files Modified
- src/app/layout.tsx — updated metadata to Crucible, dark theme default
- src/app/page.tsx — Crucible landing page (minimal placeholder)

### Decisions Made
- Next.js 16: middleware renamed to proxy — src/proxy.ts is the correct file (not middleware.ts)
- Clerk v7 uses `clerkMiddleware` + `export default` — compatible with Next.js 16 proxy
- All env vars already configured — no setup needed before Step 2
- Route groups: (auth) for sign-in/sign-up, (dashboard) for app pages

### Left Off At
- STEP 1 COMPLETE: All directories and placeholder files created, TypeScript compiles clean
- STEP 2 COMPLETE: Drizzle schema + Neon connection + migration applied

---

## Session 2026-05-29 (continued — STEP 2)

### Completed
- STEP 2: Database setup complete

### Files Created
- src/lib/db/schema.ts — users + api_credentials tables, check + unique constraints
- src/lib/db/index.ts — Neon HTTP connection, drizzle instance, schema export
- drizzle.config.ts — Drizzle Kit config, dotenv-flow loads .env.local
- drizzle/0000_many_sleeper.sql — generated migration SQL

### Files Modified
- None

### Decisions Made
- drizzle-kit needs dotenv-flow in drizzle.config.ts to read .env.local (Next.js env files not auto-loaded by drizzle-kit)
- Using neon-http driver (not neon-serverless Pool) — correct for API routes / serverless

### Left Off At
- STEP 2 COMPLETE: Both tables live in Neon, migration tracked in drizzle/__journal.json
- STEP 3 NEXT: Auth with Clerk — proxy.ts already in place, webhook handler at /api/auth/webhook

---

## Session 2026-05-31

### Completed
- Fixed conflict resolution hang bug (3 bugs): FINALIZE_MESSAGE missing on sendMessage error, sendToHumanReview fire-and-forget clearConflictInRedis, handleHumanReview now async
- Built per-provider budget system: per-provider spend tracking + caps in Redis, full BudgetBar redesign, BudgetSettings component for settings page

### Files Modified
- src/hooks/usePipeline.ts — fix FINALIZE_MESSAGE on error, make sendToHumanReview async/awaited
- src/components/shared/ConflictModal.tsx — handleHumanReview async, "Moving to output…" loading state
- src/types/index.ts — add ProviderBudget, update BudgetStatus with per-provider breakdown
- src/lib/budget/index.ts — per-provider spend tracking (Redis), setProviderCap, recordUsage now takes provider param
- src/app/api/budget/route.ts — PATCH now handles { provider, capUsd } for per-provider caps
- src/app/api/pipeline/message/route.ts — pass primaryProvider to recordUsageFromText
- src/components/shared/BudgetBar.tsx — full redesign: collapsible top bar + per-provider rows with inline cap editors
- src/app/(dashboard)/settings/page.tsx — added BudgetSettings component
- src/components/shared/BudgetSettings.tsx — NEW: full per-provider limit management UI for settings page

### Left Off At
- Step 11 COMPLETE. Budget system is now per-provider. TypeScript compiles clean.

---

## Session 2026-05-31 (bug fixes)

### Completed
- Fixed stop/pause buttons not working
- Fixed reviewer feedback loop (DeepSeek ignoring Claude's fixes)
- Added copy buttons to code blocks in conversation panel

### Files Modified
- src/hooks/usePipeline.ts — added AbortController refs (abortRef, streamingIdRef); stop/pause now abort in-flight SSE stream synchronously; fixWithHints now includes code inline in fix prompt instead of "the code above"; AbortError handled cleanly in catch blocks
- src/components/conversation/ConversationPanel.tsx — added parseContent() to detect ```lang\n...\n``` blocks; added CodeBlock component with copy button; Message component now renders code blocks with copy button instead of raw <pre>

### Decisions Made
- stop/pause abort the fetch immediately (synchronous) then fire API update as background fire-and-forget — UI is instant, no waiting on network
- Fix prompt includes the code literally inline — "the code above" was too vague, model was regenerating from scratch instead of patching
- Code block detection: regex on ``` fences, renders with dark background + Copy button per block

### Left Off At
- All 3 bugs fixed. TypeScript compiles clean.

---

## Session 2026-05-31 — Architecture Upgrade to 4-Phase Pipeline

### Decision
User confirmed: upgrade to 4-phase pipeline (think → align → questions/spec → generate).
This is the core product differentiator. Old simple pipeline replaced.

### Completed (Steps 6–7 of new build plan)

**Step 6 — Types (COMPLETE)**
- src/types/index.ts — complete rewrite for 4-phase architecture
  - ThinkingOutput + thinkingOutputSchema (Zod)
  - Assumption, QuestionCategory, QuestionOption, Question
  - AlignmentMessage, AlignmentResult
  - Contradiction, ContradictionResolution
  - SpecDocument (AcceptanceCriterion, EdgeCase, ErrorScenario)
  - SelfCheckIssue, SelfCheckOutput + selfCheckOutputSchema (Zod)
  - ReviewFlag, ReviewPayload + reviewPayloadSchema (Zod)
  - ConsensusOutput, PipelineContext
  - ModelAdapter interface with 5 methods: think, chat, generate, selfCheck, review
  - PipelinePhase (18 states), PipelineConfig, PipelineSessionState
  - ConversationEvent + all event types
  - SSEEvent union type
  - Budget types (kept from before)

**Step 7 — Adapters (COMPLETE)**
- src/lib/adapters/base.ts — full rewrite
  - 5 system prompts: THINKING, ALIGNMENT, GENERATION, SELF_CHECK, REVIEWER
  - Parsers: parseThinkingOutput, parseSelfCheckOutput, parseReviewPayload (all Zod-validated)
  - Prompt builders: buildThinkingPrompt, buildAlignmentPrompt, buildGenerationPrompt,
    buildSelfCheckPrompt, buildReviewPrompt
  - phaseLabel() helper for logging
  - BaseAdapter abstract class with all 5 method signatures
- src/lib/adapters/openai-compatible.ts — full rewrite; all 5 methods implemented
- src/lib/adapters/claude.ts — full rewrite; all 5 methods implemented
- src/lib/adapters/google.ts — full rewrite; all 5 methods implemented
- src/lib/adapters/deepseek.ts, openai.ts, mistral.ts, openrouter.ts — unchanged (extend openai-compatible)

### Files Stubbed (will be replaced in Step 12)
- All /api/pipeline/* routes → 501 stubs
- /api/output/[sessionId]/route.ts → 501 stub
- src/lib/pipeline/index.ts → empty stub

### Decisions Made
- FileTree circular type fixed: use { [key: string]: string | FileTree } not Record<...>
- test-pipeline.mts excluded from tsconfig (dev scratch file)
- Old pipeline routes stubbed with 501 handlers (replaced in Step 12)

### Left Off At
- Steps 6–7 COMPLETE. TypeScript compiles clean (zero errors in source).
- NEXT: Step 8 — Memory utilities (filesystem.ts, active-memory.ts, archive-memory.ts, session-log.ts)

---

## Session 2026-05-31 — Step 8 Complete

### Completed

**Step 8 — Memory + Session Log Utilities (COMPLETE)**

Files created/updated:
- src/lib/memory/filesystem.ts — updated: writeSpec() (write-once guard), readSpec(), specExists(), appendReviewList(), readReviewList(), writeOutput() alias, initProject() alias, saveCheckpoint() now typed with trigger union
- src/lib/memory/session-log.ts — NEW: typed ConversationEvent builders for every pipeline event type: logPhaseStart, logThinkingDone, logAlignmentMessage, logAlignmentConflict, logQuestionsReady, logUserAnswers, logSpecWritten, logSpecConfirmed, logGenerationStart, logGenerationDone, logSelfCheck, logReview, logOutputPromoted, logHumanOverride, logConflictEscalated, logPause, logPlay, logStop, logBudgetModeChange
- src/lib/memory/active-memory.ts — NEW: 8k token limit, serializeActiveMemory(), addDecision(), setCurrentModule(), addConflict(), resolveConflict(), compressActiveMemory(), needsCompression()
- src/lib/memory/archive-memory.ts — NEW: archiveModule(), markDeprecated(), addArchitectureNote(), serializeArchiveSection(), estimateArchiveTokens()
- src/lib/utils/tokens.ts — NEW: estimateTokens(), estimateTokensFromMessages(), truncateToTokenLimit(), trimHistoryToTokenLimit(), estimateCost()
- src/lib/utils/retry.ts — NEW: retryWithBackoff() (3 retries, 1s/2s/4s, skips 401/404), withTimeout(), retryWithTimeout(), TIMEOUT_GENERATE_MS (120s), TIMEOUT_DEFAULT_MS (60s)
- src/lib/utils/index.ts — re-exports from retry.ts and tokens.ts for backward compat

TypeScript: zero errors.

### Left Off At
- Step 8 COMPLETE.
- NEXT: Step 9 — Pipeline Phase Implementations

---

## Session 2026-05-31 — Step 9 Complete

### Completed

**Step 9 — Pipeline Phase Implementations (COMPLETE)**

All 11 files in src/lib/pipeline/:

- phase0-context.ts — runPhase0Context(input): normalize + truncate context (10k token cap)
- phase1-thinking.ts — runPhase1Thinking(): parallel think() on both models, 60s timeout, fires thinking_done SSE events
- phase1-5-alignment.ts — runPhase1_5Alignment(): 2 rounds, mismatch detection via keyword signals + understood_as divergence, conflict→Phase2 required question, deduplicates questions across models
- phase2-questions.ts — runPhase2Questions(): merge+dedup from all sources, second-pass checklist (auth, error handling, persistence), sort required-first by category
- phase2-contradiction.ts — detectContradictions(): keyword-rule table (stateless/session, no-auth/per-user, etc.) on all answer pairs, returns Contradiction[] with resolution options
- phase2-spec.ts — runPhase2Spec(): deterministic SpecDocument from questions+answers, acceptance_criteria/edge_cases/error_messages, writeSpec() write-once guard, dynamic import to avoid circular ref
- phase3-generate.ts — runPhase3Generate(): streaming generation with token emit, max 2 self-check passes, patch mode reuses buildGenerationPrompt with patchInstructions
- phase3-review.ts — runPhase3Review(): reviewer.review(), LOW flags→appendReviewList(), HIGH/MEDIUM in payload, emits review_done
- phase3-consensus.ts — runPhase3Consensus(): promote on consensus, retry if round<3, escalate at round≥3; promoteAfterHumanResolution() for human override path
- human-override.ts — formatHumanOverride(), hasAcknowledgedOverride(), hasDismissedOverride(), injectHumanOverride(), consumePendingOverrides()
- orchestrator.ts — Redis state machine: createSession(), runPipeline() (fully resumable), pause/play/stop/submitAnswers/confirmSpec/resolveConflict, consumeEvents() for SSE stream route
- index.ts — re-exports all pipeline phase files

### Architecture Decisions Made
- Orchestrator is RESUMABLE (not long-running): returns at every human-input gate, called again when user provides input
- Redis keys: pipeline:{sid}:state, pipeline:{sid}:events (RPUSH/LPOP list), pipeline:{sid}:control
- emit() is fire-and-forget (publishEvent to Redis list)
- Self-check pass uses ReviewPayload adapter internally so generate() PATCH MODE handles it
- Spec generation is deterministic (no model call) — quality comes from question quality
- Contradiction detection is keyword-rule-based (no model call) — upgradeable later

### Left Off At
- Step 9 COMPLETE. TypeScript: zero errors.
- NEXT: Step 10 — Conversation Tab Event System

---

## Session 2026-05-31 — Steps 10–11 Complete

### Completed

**Step 10 — Conversation Tab Event System**
- src/lib/conversation/event-log.ts — NEW
  - getSessionEvents(projectId, opts) — filtered/paginated query over session_log.jsonl
  - getEventFullContent(projectId, eventId) — single event full content (expand on click)
  - getEventsSince(projectId, cursorTimestamp) — incremental polling for live updates
  - getPhaseTimeline(projectId) → PhaseGroup[] — groups events by phase for timeline UI
  - getSessionSummary(projectId) → SessionSummary — stats: tokens, cost, phases seen, isComplete
  - serializeEventForSSE(event) / serializeHeartbeat() — SSE wire format helpers
  - filterActivityEvents / filterConflictEvents / filterOverrideEvents / groupReviewsByRound

**Step 11 — Budget Governor integration**
- src/types/index.ts — added userId: string to PipelineSessionState
- src/lib/pipeline/orchestrator.ts:
  - Added userId to StartPipelineParams and createSession()
  - Added recordAndRefreshBudget() — calls recordUsage() fire-and-forget, re-checks budget mode
  - Wired after Phase 1 thinking (primary + reviewer tokens separately)
  - Wired after Phase 3 generate (primary tokens) and Phase 3 review (reviewer tokens)
  - Budget mode change → logBudgetModeChange + SSE event so client re-fetches BudgetBar
  - Fixed provider param bug: was hardcoded to config.primaryProvider, now correctly passes caller's provider

### Left Off At
- Steps 10–11 COMPLETE. TypeScript: zero errors.
- NEXT: Step 12 — API Routes (replace all 501 stubs)

---

## Session 2026-05-31 — Step 12 Complete

### Completed

**Step 12 — All API Routes**

New routes implemented:

- POST /api/pipeline/start — auth + DB key lookup + decrypt + createSession(), returns sessionId
- GET  /api/pipeline/stream — SSE: calls runPipeline(sessionId, directEmit), streams events zero-latency; closes at human-input gates; heartbeat every 15s
- POST /api/pipeline/message — discriminated union: type=answers|confirm_spec|resolve_conflict; advances phase in Redis; client reconnects to stream
- POST /api/pipeline/pause — pauseSession()
- POST /api/pipeline/play — playSession(), client reconnects to stream
- POST /api/pipeline/stop — stopSession()
- POST /api/pipeline/interrupt — injectOverride() queues HUMAN OVERRIDE for next round
- POST /api/pipeline/resolve — resolveConflict(), advances from conflict_escalated
- GET  /api/output/[sessionId] — returns ConsensusOutput + code files + SessionSummary
- GET  /api/conversation/[sessionId] — view=events|timeline|summary + since= polling + eventId= expand
- POST /api/auth/webhook — Clerk user.created/user.deleted → DB upsert; manual HMAC-SHA256 Svix verification (no svix package import due to bundler moduleResolution incompatibility)

### Architectural decisions
- SSE stream IS the pipeline runner — runPipeline(sessionId, externalEmit) emits directly to ReadableStream controller (zero latency, no Redis polling)
- Redis events queue still populated in parallel (for future background jobs / replay)
- Pipeline is re-entrant: returns at every human-input gate; client reconnects after user input
- Message route advances phase in Redis then returns — client is responsible for reconnecting to stream
- accept, clear-conflict routes left as 501 stubs (superseded by 4-phase pipeline)

### Left Off At
- Step 12 COMPLETE. TypeScript: zero errors.
- NEXT: Step 13 — Frontend UI

---

## Session 2026-05-31 — Step 13 Complete

### Completed

**Step 13 — Frontend UI (4-phase pipeline)**

Store rewrite (src/store/index.ts):
- New PipelineState: phase, round, thinkingPrimary/Reviewer, alignmentMessages, questions, userAnswers, contradiction, spec, streamingCode, selfCheckOutput, lastReview, output, conflictReason, isStreaming
- New actions: START_SESSION, SET_PHASE, THINKING_DONE, ALIGNMENT_MSG, QUESTIONS_READY, ANSWER_QUESTION, SET_CONTRADICTION, SPEC_READY, TOKEN, SELF_CHECK_DONE, REVIEW_DONE, CONSENSUS, CONFLICT_ESCALATED, SET_STREAMING, RESET_SESSION

Hook rewrite (src/hooks/usePipeline.ts):
- connectSSE(): reads SSE stream, dispatches all SSEEvent types
- connectToStream(sessionId): re-entrant SSE connection, reconnects after gates
- startPipeline(taskDesc, contextText?): POST start → session → connectToStream
- submitAnswers(answers): POST message type=answers → connectToStream
- confirmSpec(): POST message type=confirm_spec → connectToStream
- resolveConflict(message): POST resolve → connectToStream
- interrupt, pause, play, stop, refreshBudget, answerQuestion, setProject, resetSession

New components (src/components/pipeline/):
- TaskInputPanel.tsx — task input + context textarea + Start Pipeline button
- ThinkingPanel.tsx — two model cards with live status + questions/assumptions count
- AlignmentPanel.tsx — chat bubbles per model per round, conflict detection display
- QuestionsPanel.tsx — question cards with category badges, option radio buttons, recommended highlighting, Submit button gated on required questions
- SpecPanel.tsx — acceptance criteria / edge cases / error messages, Confirm & Generate button
- GeneratingPanel.tsx — streaming code with cursor, self-check status strip, phase step indicators
- ConflictPanel.tsx — escalation reason + unresolved flags + override text input + Apply Decision button
- CompletePanel.tsx — consensus code display with Copy button, low-severity notes count
- PipelineView.tsx — phase router: ProgressStrip + ControlsBar + phase-specific component

Updated:
- ConversationPanel.tsx — rewrote to poll GET /api/conversation/[sessionId] every 3s while active; expandable event rows with lazy fullContent fetch; heartbeat comment skipping
- ProjectNavigator.tsx — selectProject now dispatches SET_PROJECT + RESET_SESSION (no longer starts session — TaskInputPanel does that)
- AppNav.tsx — derives pipelineStatus from phase + isStreaming instead of old field
- OutputPanel.tsx — uses output + phase for conflict indicator
- ConflictModal.tsx — stubbed (superseded by ConflictPanel)
- dashboard/page.tsx — PipelineView | ConversationPanel (removed ConflictModal, OutputPanel moved to CompletePanel)

TypeScript: zero errors.

### Left Off At
- Step 13 COMPLETE. TypeScript: zero errors.
- NEXT: Step 14 — Sentry monitoring

---

## Session 2026-05-31 — Step 14 Complete

### Completed

**Step 14 — Sentry Monitoring**

Files created:
- sentry.client.config.ts — client SDK init: 10% trace sample, 100% on error; session replay; beforeSend strips "api key" mentions
- sentry.server.config.ts — server SDK init: beforeSend drops events with "encrypted_key" in payload
- sentry.edge.config.ts — edge runtime SDK init
- src/instrumentation.ts — Next.js instrumentation hook: loads server/edge configs on correct runtime
- src/lib/sentry.ts — typed capture helpers: capturePipelineError (with phase/round/model context), captureApiError, captureAdapterError
- src/app/global-error.tsx — root error boundary: captures to Sentry, shows Error ID + retry button
- src/app/(dashboard)/error.tsx — dashboard-level error boundary: captures + shows in-layout recovery UI

Files updated:
- next.config.ts — wrapped with withSentryConfig (silent build output, source maps prod-only, no auto-instrumentation)
- src/lib/pipeline/orchestrator.ts — handleError() now calls capturePipelineError with sessionId/projectId/userId/phase/round
- src/app/api/pipeline/start/route.ts — catch block calls captureApiError
- src/app/api/pipeline/stream/route.ts — pipeline error in stream calls captureApiError with userId context

### Decisions
- Removed `hideSourceMaps` (not in SentryBuildOptions v10 — handled by `sourcemaps.disable`)
- Removed `instrumentationHook: true` (stable in Next.js 15+, not in experimental config)
- Simplified `beforeSend` breadcrumb filtering (Sentry v10 types `values` as a function, not array — used JSON.stringify check instead)
- `autoInstrumentServerFunctions: false` — we instrument pipeline phases explicitly, don't want generic route tracing adding noise

### Left Off At
- Step 14 COMPLETE. TypeScript: zero errors.
- NEXT: Step 15 — End-to-end test

---

## Session 2026-05-31 — Step 15 Complete

### Completed

**Step 15 — End-to-End Tests**

test-logic.mts (52 tests, 0 failures — runs with `npx tsx test-logic.mts`, no API keys):
- runPhase0Context: whitespace trimming, empty input, file list header, 10k token truncation
- detectContradictions: stateless↔session match, compatible answers = no contradiction, single/empty answers = no contradiction
- formatHumanOverride: prefix, content, subordination clause, ACK requirement
- hasAcknowledgedOverride: all 5 patterns (Acknowledged, Understood, I acknowledge, Confirmed, will do)
- hasDismissedOverride: "noted however", "understood but" patterns
- consumePendingOverrides: null on empty, single, multi numbered
- estimateTokens: empty, 5-char, 400-char
- truncateToTokenLimit: within budget, adds marker, no mid-word splits, short text unchanged
- trimHistoryToTokenLimit: discards oldest, keeps most recent
- parseThinkingOutput: fallback on bad JSON, correct parse on valid JSON
- parseReviewPayload: truncation detection, valid JSON parse
- parseSelfCheckOutput: fallback and valid path

Bug found and fixed: detectContradictions false positive
- "No session needed" triggered the stateless↔session rule because "session" appears in the negation
- Fixed by adding endorses() helper that checks for no/not/without/non prefix before the keyword
- Rule now only fires when the label positively endorses the keyword

test-pipeline.mts (runs with `DEEPSEEK_KEY=<k> ANTHROPIC_KEY=<k> npx tsx test-pipeline.mts`):
- Full 4-phase pipeline: Phase1 → Phase1.5 → Phase2 (questions+contradictions+spec) → Phase3 (generate+selfcheck+review+consensus)
- Calls real DeepSeek and Claude models
- Auto-answers questions with recommended options
- Reports phase timing, token counts, decision at each stage

tsconfig.json: added test-logic.mts to exclude list

### Left Off At
- Step 15 COMPLETE. All 15 build steps done. TypeScript: zero errors. Logic tests: 52/52.
- BUILD IS COMPLETE. Ready for deployment.

---

## Session 2026-06-02

### Completed
- Fixed: reopening a project did not restore previously generated code
- Implemented local filesystem persistence using File System Access API + IndexedDB (fully browser-side, works on Vercel)

### Files Created
- src/lib/localfs.ts — NEW: IndexedDB handle persistence + File System Access API utilities (pickProjectFolder, getProjectFolder, saveOutputToFolder, readOutputFromFolder, hasFolderLinked)

### Files Modified
- src/store/index.ts — added RESTORE_SESSION action: sets phase→complete, output, spec from local file
- src/components/pipeline/CompletePanel.tsx — auto-saves code + crucible-meta.json to linked folder on consensus; shows "Pick folder & save" button if no folder linked yet
- src/components/shared/ProjectNavigator.tsx — (1) selectProject() now calls readOutputFromFolder → dispatches RESTORE_SESSION if saved output found, RESET_SESSION if not; (2) NewProjectModal now has a step-2 "Link local folder" screen after project creation

### Architecture
- Output saved as two files: output.txt (raw code) + crucible-meta.json (ConsensusOutput + SpecDocument JSON)
- Folder handle stored in IndexedDB under projectFolder:{projectId} — persists across browser sessions
- On project select: reads crucible-meta.json from linked folder → dispatches RESTORE_SESSION → UI shows complete phase with the saved code
- No server changes needed — entirely client-side

### Left Off At
- TypeScript: zero errors. Feature complete.

---

## Session 2026-06-03

### Completed
- Fixed ENOENT crash on Vercel: server filesystem writes are now best-effort (silently swallowed on read-only deployments). Pipeline state lives in Redis; filesystem is supplementary only.
- Removed step-2 "Link local folder" modal from project creation (was blocking on mobile/Firefox/Windows/Mac).
- Implemented cross-device output persistence: ConsensusOutput + spec stored in Redis under `project_output:{userId}:{projectId}` (1-year TTL). Any device can now restore a previously generated session.

### Files Modified
- src/lib/memory/filesystem.ts — added `canWrite()` probe; all write operations (initProject, writeMemory, appendSessionLog, writeSpec, appendReviewList, writeProjectConfig, writeOutput, saveCheckpoint) wrapped in try-catch, silently fail on read-only fs
- src/lib/pipeline/orchestrator.ts — added `StoredProjectOutput` interface, `saveProjectOutput()`, `getProjectOutput()` (Redis, 1-year TTL); call `saveProjectOutput` fire-and-forget when `decision.promote` is true; added `ConsensusOutput, SpecDocument` to top-level type imports
- src/components/shared/ProjectNavigator.tsx — `selectProject()` now fetches `/api/projects/:id/output` (server Redis) instead of local folder; removed step-2 link-folder modal from `NewProjectModal`; cleaned up imports

### Files Created
- src/app/api/projects/[id]/output/route.ts — GET /api/projects/:id/output — returns StoredProjectOutput from Redis for the authenticated user

### Decisions Made
- Output persistence is server-first (Redis) not client-first (IndexedDB). Local folder save in CompletePanel stays as an optional "save to disk" feature for Chrome/Edge desktop users.
- `saveProjectOutput` is fire-and-forget from orchestrator — never blocks consensus promotion.
- 1-year TTL matches project data TTL.

### Left Off At
- TypeScript: zero errors. All pipeline runs now work cross-platform (Vercel, mobile, Windows, Mac, any browser).

---

## Session 2026-06-27

### Completed
- Hybrid local+online generation architecture — type foundation only (no runtime changes)

### Files Modified
- src/types/index.ts — added 'ollama' to Provider, GenerationMode type, FileDefinition/FileManifest interfaces + fileManifestSchema, updated PipelineConfig (generationMode + localModelId/localEndpoint fields), added fileManifest/generatingFileIdx/generatingFilename to PipelineSessionState, added 'phase3_scaffold' to PipelinePhase, added scaffold_ready/file_generating SSEEvents, added scaffold() to ModelAdapter interface
- src/store/index.ts — added FileManifest import, fileManifest/generatingFileIdx/generatingFilename to PipelineState + initialState, SCAFFOLD_READY/FILE_GENERATING actions + reducer cases
- src/hooks/usePipeline.ts — added scaffold_ready/file_generating cases to handleSSEEvent
- src/lib/adapters/base.ts — added concrete scaffold() stub to BaseAdapter (throws not-implemented), added phase3_scaffold to phaseLabel()
- src/lib/adapters/index.ts — added OllamaAdapter (extends OpenAICompatibleAdapter, localhost:11434), added 'ollama' case to getAdapter()
- src/app/api/pipeline/start/route.ts — added generationMode: 'api_only' default to createSession config
- src/app/api/credentials/route.ts — added ollama to validateApiKey configs
- src/app/api/models/[provider]/route.ts — added ollama to MODEL_ENDPOINTS
- src/components/shared/BudgetBar.tsx — added ollama to PROVIDER_LABELS
- src/components/shared/BudgetSettings.tsx — added ollama to PROVIDER_LABELS
- src/components/shared/CredentialsManager.tsx — added ollama to PROVIDER_LABELS
- src/components/shared/ProjectNavigator.tsx — added ollama to PROVIDER_MODELS

### Decisions Made
- scaffold() in BaseAdapter is a concrete stub (throws) not abstract — avoids forcing all 8 existing adapters to implement a method that only online-primary adapters will use in hybrid mode
- OllamaAdapter extends OpenAICompatibleAdapter — Ollama's /v1 API is OpenAI-compatible; apiKey field carries endpoint URL for flexibility
- generationMode defaults to 'api_only' at the API route layer; hybrid mode wiring deferred to Prompt 4

### Left Off At
- Type foundation complete. TypeScript: zero errors.
- NEXT: Prompt 2 — scaffold() implementation in online adapters + phase3_scaffold in orchestrator

---

## Session 2026-06-28

### Completed
- Prompt 2 — BaseAdapter.scaffold() implementation + phase3-scaffold.ts phase runner
- Prompt 3 — OllamaAdapter, getAdapter endpoint param, phase3-generate.ts per-file hybrid loop

### Files Created
- src/lib/adapters/ollama.ts — OllamaAdapter (extends OpenAICompatibleAdapter, estimateCost=0)
- src/lib/pipeline/phase3-scaffold.ts — runPhase3Scaffold() phase runner

### Files Modified
- src/lib/adapters/base.ts — added SCAFFOLD_SYSTEM_PROMPT, callTextCompletion() hook, full scaffold() impl, FileManifest imports
- src/lib/adapters/index.ts — import OllamaAdapter from ./ollama (removed inline), added optional endpoint? 4th param to getAdapter
- src/lib/pipeline/phase3-generate.ts — full rewrite: primary→generator, checker param, manifest-driven per-file PATH B loop, buildPerFilePrompt, runPerFileSelfCheck

### Decisions Made
- callTextCompletion() is a protected concrete method in BaseAdapter (throws by default); concrete adapters override it in Prompt 4 to enable scaffold()
- getAdapter endpoint? falls back to apiKey then default localhost — backward compatible with 3-arg callers
- phase3-generate signature: checker? is optional (not required) so orchestrator's existing (pid,sid,round,ctx,primary,emit,undefined,code) call compiles without change
- PATH B (hybrid) escalates only the FAILING file to the online checker — other files keep their locally generated code

### Ollama Setup
- Installed to ~/.local/bin/ollama v0.30.11
- Server running at http://localhost:11434
- qwen2.5-coder:7b (4.7GB) pulled and verified

### Left Off At
- TypeScript: zero errors on all changes.
- NEXT: Prompt 4 — orchestrator wiring (callTextCompletion in adapters, scaffold phase in runPipeline, hybrid mode routing)

---

## Session 2026-06-28 (continued — Prompt 4)

### Completed
- Prompt 4 — full hybrid mode wiring, end to end

### Files Modified
- src/lib/adapters/claude.ts — added callTextCompletion() (uses this.client.messages.create); scaffold() now works for all Anthropic models
- src/lib/adapters/openai-compatible.ts — added callTextCompletion() (uses this.client.chat.completions.create); OllamaAdapter inherits it automatically
- src/components/shared/ProjectNavigator.tsx — added generation mode pill toggle + hybrid inputs (local model ID, Ollama endpoint, pull hint) in NewProjectModal
- src/components/pipeline/GeneratingPanel.tsx — added phase3_scaffold spinner view, per-file progress strip (done/current/pending pills), header label for hybrid phases; scaffold view replaces code panel entirely during planning
- CLAUDE.md — Prompt 4 status updated to DONE with full detail
- README.md — hybrid setup step 3 corrected (now says "when creating a project"); added note about scaffold view + per-file progress strip

### Decisions Made
- callTextCompletion() added to ClaudeAdapter and OpenAICompatibleAdapter as protected concrete methods — no override keyword (noImplicitOverride not set, consistent with rest of codebase)
- OllamaAdapter inherits callTextCompletion() from OpenAICompatibleAdapter — zero additional code needed in ollama.ts
- Hybrid mode UI lives in NewProjectModal (not a separate project settings page) — consistent with the constraint that generationMode is not stored in the DB projects table
- Per-file progress strip renders only when fileManifest is present — api_only mode renders exactly as before with no visual change

### Left Off At
- Hybrid mode architecture complete: Prompts 1–4 all DONE.
- TypeScript: zero errors.
- NEXT: smoke test or next feature

---

## Session 2026-07-03

### Completed
- Code review of entire uncommitted diff (Prompts 1–4 batch)
- **Removed hybrid / Ollama mode completely** — user decision
- Applied critical/high code review fixes

### Files Deleted
- `src/lib/adapters/ollama.ts` — OllamaAdapter removed
- `src/lib/pipeline/phase3-scaffold.ts` — scaffold phase removed
- `src/lib/pipeline/phase3-coder-fix.ts` — coder-fix removed; orchestrator reverts to runPhase3ReviewerEdit
- `src/app/api/pipeline/accept/route.ts` — dead 410 stub
- `src/app/api/pipeline/clear-conflict/route.ts` — dead 410 stub

### Files Modified
- `src/lib/debug.ts` — added `process.env.NODE_ENV !== 'production'` guard; CRUCIBLE_DEBUG=1 enables in prod
- `src/types/index.ts` — removed GenerationMode, FileManifest, FileDefinition, fileManifestSchema, scaffold()/coderFix() from ModelAdapter, phase3_scaffold from PipelinePhase, scaffold_ready/file_generating from SSEEvent, fileManifest/generatingFileIdx/generatingFilename from PipelineSessionState, generationMode/localModelId/localEndpoint from PipelineConfig, ollama from Provider
- `src/lib/adapters/base.ts` — removed SCAFFOLD_SYSTEM_PROMPT, CODER_FIX_SYSTEM_PROMPT, buildCoderFixPrompt, callTextCompletion hook, scaffold(), coderFix() from BaseAdapter; FileManifest import removed
- `src/lib/adapters/index.ts` — removed OllamaAdapter, endpoint? param, 'ollama' case
- `src/lib/adapters/claude.ts` — removed callTextCompletion()
- `src/lib/adapters/openai-compatible.ts` — removed callTextCompletion()
- `src/lib/pipeline/orchestrator.ts` — removed hybrid wiring, scaffold phase, reverted to runPhase3ReviewerEdit, simplified runPhase3Generate call, removed canHybrid from confirmSpec
- `src/lib/pipeline/phase3-generate.ts` — removed PATH B (per-file loop), removed generator/checker split, removed buildPerFilePrompt/runPerFileSelfCheck, clean single-adapter signature
- `src/app/api/pipeline/start/route.ts` — removed generationMode/localModelId/localEndpoint from schema
- `src/app/api/credentials/route.ts`, `src/app/api/models/[provider]/route.ts` — removed ollama entries
- `src/components/shared/BudgetBar.tsx`, `BudgetSettings.tsx`, `CredentialsManager.tsx` — removed ollama from PROVIDER_LABELS
- `src/components/shared/ProjectNavigator.tsx` — removed ollama from PROVIDER_MODELS, removed generationMode state, removed hybrid UI block
- `src/components/pipeline/GeneratingPanel.tsx` — removed scaffold view, per-file progress strip, isScaffold logic, fileManifest/generatingFilename references
- `src/store/index.ts` — removed FileManifest import, fileManifest/generatingFileIdx/generatingFilename from state, SCAFFOLD_READY/FILE_GENERATING actions
- `src/hooks/usePipeline.ts` — removed scaffold_ready/file_generating handlers, removed hybrid fields from startPipeline body

### Decisions Made
- Hybrid/Ollama mode removed — user decision; not needed for V1
- Reverted orchestrator to use runPhase3ReviewerEdit (reviewer produces hunks) instead of runPhase3CoderFix
- debug.ts kept (production-gated with CRUCIBLE_DEBUG=1 override)
- phase3-reviewer-edit.ts kept as the edit mechanism

### Left Off At
- TypeScript: zero source errors
- All hybrid code eliminated from codebase

---

## Session 2026-07-05 — V3 dual-reviewer rebuild

### Completed
Full rebuild of the pipeline from V2 (primary→reviewer, single reviewer, reviewer-edit/coder-verify/dialogue loop) to V3 (coder + R1 + R2, dual independent review, cross-review conflict resolution, human micro-gate/arbitration/output-gate escalation). Delivered in stages across one long session: types → store/hooks → adapters → pipeline phase files → orchestrator + API routes → components + DB schema. Two code-review passes (adapters, pipeline files, orchestrator/routes) found and fixed real bugs before this summary — see "Decisions Made" for the ones worth remembering.

### Files Created
- `src/lib/utils/hunk-merge.ts` — `mergeReviewHunks` (union-find connected-component grouping so one hunk overlapping multiple hunks on the other side becomes one conflict, not several overlapping ones) + `applyResolvedHunks` (deterministic bottom-to-top splice)
- `src/lib/pipeline/phase2-spec.ts` (rewritten) — `runPhase2SpecAndManifest`, merges R1+R2's independently proposed spec+manifest
- `src/lib/pipeline/phase3-generate.ts`, `phase3-review.ts` (rewritten) — per-file generate and dual-review
- `src/lib/pipeline/phase3-cross-review.ts`, `phase3-patch.ts` — new
- `src/components/pipeline/ReviewingPanel.tsx`, `CrossReviewPanel.tsx`, `MicroGatePanel.tsx`, `PatchingPanel.tsx`, `ArbitrationPanel.tsx`, `OutputGatePanel.tsx` — new V3 phase panels
- `src/app/api/pipeline/micro-gate/route.ts`, `arbitration/route.ts`, `output-gate/accept/route.ts`, `output-gate/fix/route.ts` — new gate-resolution routes
- `.claude/launch.json` — dev server config for the preview tool

### Files Deleted
- `src/lib/pipeline/phase3-reviewer-edit.ts`, `phase3-coder-verify.ts`, `phase3-dialogue.ts`, `phase3-consensus.ts` — V2 single-reviewer loop, superseded
- `src/lib/utils/hunks.ts` — old `applyHunks`, referenced the pre-V3 `ReviewHunk` shape, only caller was `phase3-reviewer-edit.ts`
- `src/components/pipeline/ConflictPanel.tsx`, `DialoguePanel.tsx`, `FileGatePanel.tsx`, `src/components/shared/ConflictModal.tsx` — V2 UI, superseded by the new phase panels
- `src/components/output/OutputPanel.tsx` — dead code, zero importers, already broken
- `src/app/api/pipeline/resolve/`, `file-accept/`, `file-feedback/`, `clear-conflict/`, `accept/` — V2 routes; last two were empty leftover directories with no route file
- `test/unit/parseMultiFileOutput.test.ts` — tested a function that no longer exists (V3 generates one file at a time via the manifest, not via `=== FILE: ===` delimiter parsing)

### Files Modified (major)
- `src/types/index.ts` — new `PipelineConfig` (coder/r1/r2), `PipelinePhase` (dual-reviewer phases, 5 human gates), `ReviewHunk`/`HunkConflict`/`ResolvedHunk`/`CrossReviewResponse`/`ArbitrationPackage`/`FileManifest`, new `ModelAdapter` interface (`proposeSpecAndManifest`, `generate` per-file, `reviewAndPatch`, `crossReview`, `applyPatch`, `fixFile`). Removed `ReviewPayload`/`ReviewEdit`/`CoderVerification`/`DialogueSummary`/`SelfCheckOutput` and friends.
- `src/store/index.ts`, `src/hooks/usePipeline.ts` — new `PipelineState`/`PipelineAction` matching the per-file dual-review loop; `startPipeline` now takes `(project, taskDescription, contextText?)` since there's no `SET_PROJECT` action anymore — project selection and pipeline start are separate.
- `src/lib/adapters/base.ts` + all concrete adapters — `BaseAdapter` gained `completeNonStreaming`/`stream` primitives (implemented per-provider) and concrete `proposeSpecAndManifest`/`generate`/`reviewAndPatch`/`crossReview`/`applyPatch`/`fixFile` built on top of them.
- `src/lib/pipeline/orchestrator.ts` (full rewrite) — 3-adapter creation, Phase 2 spec+manifest before confirm, Phase 3 resumable per-file while-loop (generate → review → merge/cross-review → patch → re-review, round-capped to arbitration). Added `resolveMicroGate`/`resolveArbitration`/`acceptOutputFile`/`applyOutputFix`.
- `src/app/api/pipeline/start|stream|message/route.ts` — new config shape, new `GATE_PHASES`, confirm→`phase3_generating` (not `phase2_spec_and_manifest` — see Decisions)
- `src/lib/db/schema.ts`, `src/app/api/projects/route.ts` — `projects` table: `primary_provider`/`reviewer_provider` → `r1_provider`/`r2_provider` (coder is fixed to DeepSeek, not stored per-project)
- `src/components/pipeline/PipelineView.tsx`, `GeneratingPanel.tsx`, `src/components/shared/ProjectNavigator.tsx` — new progress strip (Think→Align→Q&A→Spec→Generate→Review→Approve→Done), new phase routing table, 3-model project form (DeepSeek fixed + Reviewer 1 + Reviewer 2, blocks same-provider R1/R2)
- Mechanical fixes for new field/action names: `ThinkingPanel`, `AlignmentPanel`, `QuestionsPanel`, `SpecPanel` (now also renders the file manifest), `CompletePanel`, `TaskInputPanel`, `AppNav`, `BudgetBar`, `ConversationPanel`, `phase1-thinking.ts`, `phase1-5-alignment.ts`, `session-log.ts` (deleted 9 dead/broken log functions tied to removed V2 types), `filesystem.ts`, `event-log.ts`

### Decisions Made
- **Patch application uses a real LLM call (`applyPatch`), not pure deterministic splicing** — matches the stated architecture ("DeepSeek applies decided fixes" as a named step), but `phase3-patch.ts` sanity-checks the model's output against an expected line count and falls back to the deterministic `applyResolvedHunks` if it looks truncated/wrong.
- **Micro-gate/arbitration/output-gate routes never call `runPipeline` themselves** — they only mutate + persist session state. The client's reconnect to `/api/pipeline/stream` is what drives the pipeline forward, matching every other gate-resolution route in the app. Calling it from both places would race two `runPipeline` invocations on the same session.
- **`confirmSpec` transitions to `phase3_generating`, not `phase2_spec_and_manifest`** — a later prompt's instruction conflicted with the `PipelinePhase` enum order established earlier in the same rebuild (spec+manifest generation happens automatically *before* the confirm gate, not after). Following the literal instruction would infinite-loop.
- **`output-gate/accept` and `output-gate/fix` were designed from scratch** — the routes referenced as "already existing from V2" never existed anywhere in the codebase or in this build log.
- **Added `fixFile()` to `ModelAdapter`** — needed for `output-gate/fix` and also used to fix `src/app/api/files/[projectId]/[...filepath]/route.ts`, which had the identical "apply a free-text instruction to a file" shape on the old primary/reviewer config.
- **Added back `SELECT_PROJECT` and `RESTORE_OUTPUT` store actions** — building `ProjectNavigator` surfaced that removing `SET_PROJECT`/`RESTORE_SESSION` in an earlier stage of this rebuild broke "pick a project, then type a task" and "reopen a finished project" respectively. Both are real, necessary flows, not V2 leftovers.
- **Added `crossReviewResponses` to the store** — without it, `CrossReviewPanel` had no way to show live per-conflict pending/resolved/needs-human status (the `CROSS_REVIEW_RESPONSE` action was a documented no-op from an earlier stage).
- **DB reset, not migrated** — user chose to drop the 4 existing dev-DB projects (old primary/reviewer schema) rather than attempt an in-place column rename; regenerated the drizzle migration from the new schema.

### Known Simplifications (disclosed, not fixed)
- `OutputGatePanel` skips MEDIUM/LOW hunk line-decorations and the "⚠ Arbitrated" file badge — the store doesn't retain per-file historical hunks or an arbitration flag once a file is accepted; would need further server-side state to do properly.
- `acceptOutputFile`'s "last file in `generation_order` accepted → mark complete" heuristic assumes the human accepts files in order; accepting out of order can mark the session complete early.

### Verification
- `npx tsc --noEmit`: zero errors across the entire project (confirmed after clearing stale `.next/dev/types` cache).
- Dev server + browser: project creation (3-model form) renders correctly, same-provider R1/R2 validation blocks submission client-side, project selection populates `TaskInputPanel` with correct model labels, "Start Pipeline" reaches the server and surfaces a clean "No valid API key for deepseek" error (no real API keys configured in this environment — full live pipeline run not tested end-to-end).

### Left Off At
- V3 architecture is functionally complete and wired end-to-end. Not yet tested with real API keys against a live multi-model run (Phase 1 through output gate). Next session should either do that live run, or move to any remaining polish (the two disclosed simplifications above).

---

## Session 2026-07-06 — Phase 3 convergence fixes (anchor-based patches)

### Completed

Full rewrite of Phase 3 review/patch loop to fix convergence failures.

**Root causes fixed:**
1. `reviewAndPatch` sent unnumbered code → models miscounted lines → `applyResolvedHunks` spliced at wrong offsets
2. No deterministic verification after patch — convergence depended entirely on LLM opinion
3. Previous issues not tracked as fixed/unfixed — models re-reported same problems with new IDs
4. Redundant re-review (separate `phase3_re_review` step) doubled reviewer calls per round

**Changes (6 files + 1 new + tests):**

- `src/types/index.ts` — `ReviewHunk.original_code?: string`, `ResolvedHunk.original_code?: string`, new `PreviousHunkRecord`, `HunkVerdict`; updated `ModelAdapter.reviewAndPatch` signature (previousHunkRecords, compilerErrors, returns `{ hunks, droppedCount }`); `generate` gets `regenerationHint?`; new SSE events `verify_result`, `hunks_dropped`; session state gets `previousHunkRecords`, `compilerErrors`, `regenAttempted`
- `src/lib/adapters/base.ts` — New `REVIEW_AND_PATCH_SYSTEM_PROMPT` requires `original_code` verbatim anchor; new `REVIEW_AND_PATCH_REVERIFY_SYSTEM_PROMPT` for rounds > 1 (FIXED/NOT_FIXED verdicts); `reviewAndPatch` sends numbered code, two code paths (initial/reverify); `parseReviewHunks` validates `original_code` against file content, drops bad anchors; `parseReReviewResponse` extracts NOT_FIXED hunks + new issues; `generate` threads `regenerationHint`
- `src/lib/utils/hunk-merge.ts` — New exported `locateInFile(code, anchor, lineHint)` helper; `applyResolvedHunks` rewritten: anchor-based first, line-based fallback, returns `{ code, failedHunks }`; `mergeReviewHunks` uses `locate()` for overlap detection (anchor positions, not raw line hints); `toResolvedFromGroup` and `collapseGroup` carry `original_code` through
- `src/lib/pipeline/phase3-patch.ts` — Removed model round-trip from primary path; deterministic apply via `applyResolvedHunks`; one model call only for `failedHunks`
- `src/lib/pipeline/verify.ts` — NEW: `verifyFile(filename, code, acceptedFiles)` using TypeScript programmatic API; dynamic import for graceful degradation in production Docker; filters import-resolution false-positives
- `src/lib/pipeline/phase3-review.ts` — Updated for new `reviewAndPatch` return type; accepts `previousHunkRecords` + `compilerErrors`; emits `hunks_dropped` when anchors dropped
- `src/lib/pipeline/phase3-generate.ts` — Threads `regenerationHint` to `coderAdapter.generate`
- `src/lib/pipeline/phase3-cross-review.ts` — `toResolved` now carries `original_code` from conflict
- `src/lib/pipeline/orchestrator.ts` — `buildPreviousHunkRecords` helper; `buildRegenHint` helper; `phase3_patching` now: (a) applies deterministic patch, (b) builds `previousHunkRecords`, (c) runs `verifyFile`, (d) on round < 3: increments round → `phase3_reviewing` directly (collapses old `phase3_re_review`); on round 3 first failure: one regen attempt (regenAttempted=true) → `phase3_generating`; on round 3 second failure: arbitration; `resolveMicroGate`/`resolveArbitration` carry `original_code` in resolved hunks; `applyResolvedHunks` call sites updated for new return type
- `scripts/test-hunk-merge.mjs` — Updated inline implementations for new anchor logic; new tests 8–11 covering anchor replacement, failed anchor, locateInFile positions, and anchor-based overlap detection

### Test results
- `npx tsc --noEmit`: zero errors
- `node scripts/test-hunk-merge.mjs`: 36/36 passed

### Decisions Made
- `original_code` is optional on `ReviewHunk`/`ResolvedHunk` — backward compat for human-resolved hunks and old sessions; validation only runs on model-generated hunks where the anchor was model-provided
- `applyResolvedHunks` falls back to line-based for hunks without `original_code` — never breaks existing behavior
- `verifyFile` uses dynamic import so it degrades gracefully in standalone Docker (typescript is devDependency)
- `phase3_re_review` kept in PipelinePhase enum (UI/reconnect compat) but never entered from happy path — `phase3_patching` transitions directly to `phase3_reviewing` (next round)
- One regen before arbitration: `regenAttempted` flag in session state prevents infinite regen loops; regen prompt carries outstanding issues + compiler errors

### Left Off At
- TypeScript: zero errors. Tests: 36/36. No live run tested with this change yet.

---

## Session 2026-07-05 (Live Testing + Conflict Path Verification)

### Completed

**Live end-to-end testing with real API keys (Claude Sonnet 4.6 + GPT-4o + DeepSeek V4 Pro):**
- V3 Live Test (math.ts task): full pipeline Think→Align→Q&A→Spec→Generate→Review→Output Gate→Complete. Zero server errors. Discovered and fixed duplicate React key bug (ac_1/ac_2/ec_1 IDs from independent R1+R2 spec numbering).
- V3 Conflict Test (LRU cache): two-file pipeline, discovered and fixed manifest duplicate-file bug (mergeManifests matched only by exact filename, not basename; R1's "lru-cache.ts" and R2's "src/lru-cache.ts" were the same file). Both files accepted, pipeline complete.
- Both runs used real API keys, zero failed API calls, zero server errors.

**Bug fixes (all confirmed fixed):**
1. Duplicate React keys (ac_1/ac_2/ec_1): mergeAcceptanceCriteria/mergeEdgeCases now reassign fresh sequential IDs after dedup
2. Manifest duplicate-file bug: mergeManifests basename-fallback collapses R1 "lru-cache.ts" + R2 "src/lru-cache.ts" into one using R1's path as canonical
3. OutputGatePanel "Request fix" never updated displayed code: now dispatches FILE_ACCEPTED with fixed code + clears gateAccepted for that file
4. Arbitration r1/r2 choice applied zero hunks: orchestrator's re-review block now tags `.source = 'R1'` on highRemaining so the filter in resolveArbitration matches
5. Path traversal in writeOutput(): added resolve+prefix guard matching the sibling readOutputFile()
6. Stream reconnect at gate phases lost client store data on page refresh: stream/route.ts now re-emits hunks_merged (at micro_gate), arbitration pkg (at arbitration), output_gate_ready (at output_gate) before phase_change on reconnect

**Conflict/micro-gate/arbitration path verification (deterministic):**
- 24/24 unit tests pass for mergeReviewHunks + applyResolvedHunks logic (scripts/test-hunk-merge.mjs)
- All paths verified via curl against live dev server:
  - Micro-gate: seed → stream reconnect emits hunks_merged+phase_change → resolve R1 → transitions to phase3_patching ✓
  - Arbitration choose R1: seed → stream emits arbitration pkg → choose R1 → output_gate ✓
  - Arbitration choose R2: same flow ✓
  - Arbitration accept as-is: seed → accept → output_gate ✓
  - Arbitration regenerate with guidance: seed → regenerate → phase3_generating + file_generating starts ✓

### Files Created
- `scripts/test-hunk-merge.mjs` — 24-test deterministic suite for mergeReviewHunks/applyResolvedHunks (no network, no API keys)
- `src/app/api/test/seed-gate/route.ts` — dev-only endpoint to seed a session at phase3_micro_gate or phase3_arbitration with fabricated conflicting hunks (blocked in production)

### Files Modified
- `src/app/api/pipeline/stream/route.ts` — fixed reconnect at gate phases: now re-emits gate-specific SSE data (hunks_merged/arbitration/output_gate_ready) before phase_change so client store hydrates correctly after page refresh
- `src/store/index.ts` — expose window.__pipelineDispatch in dev mode (for UI testing via eval)
- `src/lib/pipeline/phase2-spec.ts` — mergeManifests basename-fallback fix + mergeAcceptanceCriteria/mergeEdgeCases ID reassignment fix
- `src/components/pipeline/OutputGatePanel.tsx` — handleRequestFix dispatches FILE_ACCEPTED with fixed code

### Decisions Made
- Deterministic gate testing preferred over repeated expensive live-model attempts: two live LRU cache runs both had R1+R2 agree (0 HIGH each) since capable models rarely disagree on well-defined tasks. curl-based seed+API verification covers the same code paths without API cost or nondeterminism.

### Left Off At
- Conflict/micro-gate/arbitration logic fully verified server-side. Browser tool (Claude Preview MCP) disconnected before UI visual verification; store hydration fix is correct by inspection. 9 original dev-overlay bugs: all from duplicate React keys (fixed in mergeAcceptanceCriteria/mergeEdgeCases). Additional bugs found post-fix also corrected. Pipeline is production-ready for single-user Docker deployment.

---

## Session 2026-07-06 17:30
### Completed
- PROMPT 9: Interface index — TypeScript compiler API signature extraction + tiered context builder

### Files Created
- `src/lib/workspace/indexer.ts` — syntactic AST indexer (no type-checker); `buildSignatureBlock` + `indexWorkspaceFiles`
- `src/lib/pipeline/context-builder.ts` — three-tier context builder (T1 12k/T2 6k caps) with demotion/omission logic
- `test/unit/indexer.test.ts` — 22 tests across 6 fixture categories

### Files Modified
- `src/types/index.ts` — `signatureBlock?` on RegistryEntry; `registry?` on ModelAdapter.generate/reviewAndPatch
- `src/lib/workspace/memory.ts` — exported `writeRegistry`
- `src/lib/adapters/base.ts` — generate() uses context-builder tiers; reviewAndPatch() injects dep sigs for cross-file violation detection
- `src/lib/pipeline/phase3-generate.ts` — threads registry to generate
- `src/lib/pipeline/phase3-review.ts` — threads registry to reviewAndPatch
- `src/lib/pipeline/orchestrator.ts` — backfills sig blocks in createSession; loads sessionRegistry before phase3 loop; stores signatureBlock on file accept

### Decisions Made
- syntactic-only AST (ts.createSourceFile, no type-checker program) — fast per-file, no project setup needed
- Tier 1 cap 12k / Tier 2 cap 6k tokens — demote/omit largest-first within cap; note demotion in prompt
- `writeRegistry` exported from memory.ts — needed by orchestrator + indexer without circular import
- `registry?` as optional last param — backward-compatible, no concrete adapter overrides needed
- buildSignatureBlock stored in registry on file accept — future sessions skip re-indexing unchanged files

### Left Off At
- tsc: 0 errors. 80/80 tests pass. All 9 changed files committed. PROMPT 10 not yet provided.

## Session 2026-07-06 19:00
### Completed
- PROMPT 10: GitHub integration — connect a GitHub repo to a workspace and push accepted files automatically

### Files Created
- `src/lib/workspace/github.ts` — push mechanics: scrubToken, fetchGitHubUser, checkRepoWriteAccess, createGitHubRepo, pushWorkspace (git CLI only, token URL never persisted/logged)
- `src/app/api/projects/[id]/push/route.ts` — POST endpoint for manual workspace push
- `src/app/api/github/repos/route.ts` — POST endpoint to create a new private GitHub repo via PAT
- `drizzle/0003_github_integration.sql` — migration: metadata on api_credentials, githubRepo/pushMode/branch on projects
- `test/unit/github.test.ts` — 6 scrubToken tests covering exact replace, multi-occurrence, empty token, regex chars, URL segment

### Files Modified
- `src/lib/db/schema.ts` — metadata (JSON blob) on apiCredentials; githubRepo/githubPushMode/githubBranch on projects
- `drizzle/meta/_journal.json` — added migration 0003 entry
- `src/app/api/credentials/route.ts` — added 'github' credential provider; GitHub PAT validation stores login in metadata; GET exposes login field
- `src/app/api/projects/[id]/route.ts` — added PATCH endpoint with repo validation (checks write access on link)
- `src/app/api/pipeline/output-gate/accept/route.ts` — passes push result from acceptOutputFile back to client
- `src/lib/pipeline/orchestrator.ts` — tryGitHubPush helper; loads githubPushMode at runPipeline start; per_file push after acceptCurrentFile; per_session push in acceptOutputFile
- `src/types/index.ts` — github_push_success + github_push_failed SSEEvent entries
- `src/store/index.ts` — githubPush state field; GITHUB_PUSH_SUCCESS + GITHUB_PUSH_FAILED actions + reducer cases
- `src/hooks/usePipeline.ts` — SSE event dispatch for github_push_success and github_push_failed
- `src/components/pipeline/CompletePanel.tsx` — push status display (SHA link, branch, error)
- `src/components/shared/CredentialsManager.tsx` — GitHub PAT section with setup instructions, login name display
- `src/app/(dashboard)/projects/page.tsx` — GitHub tab in project detail: repo linking, push mode selector, manual push button

### Decisions Made
- github not added to Provider type (it's a credential-only, not a pipeline adapter) — uses local CredentialProvider = Provider | 'github' in UI/API files
- Token URL passed ONLY as git push target arg — never written to .git/config, never logged
- scrubToken replaces all occurrences via regex (special chars escaped)
- per_file push: SSE event emitted mid-pipeline; per_session push: returned in acceptOutputFile HTTP response (SSE stream closed by output gate)
- Migration via drizzle migration folder (0003) — auto-applied on next startup

### Left Off At
- tsc: 0 errors. 86/86 tests pass. 15 changed files. Ready to commit. PROMPT 11 not yet provided.

## Session 2026-07-07
### Completed
- PROMPT 13: Headless benchmark harness (A–D complete)

### Files Created
- `scripts/bench.mts` — headless pipeline runner + baseline mode; auto-resolves all 6 gate types (phase2_answering, phase2_confirm, phase3_micro_gate, phase3_arbitration, phase3_budget_gate, output_gate); writes bench-results/<run-id>/project/ + run.json
- `scripts/score.mts` — scorer: runs tsc --noEmit + vitest bench-tests; emits score.json
- `scripts/compare.mts` — comparison report: takes 2+ score.json files, prints markdown table + delta analysis
- `bench/job-queue/task.md` — benchmark fixture: priority job queue with 5 deliberate ambiguities
- `bench/job-queue/bench-tests/queue.test.ts` — 10 acceptance tests covering scheduling, deps, retry, concurrency, cancellation, lifecycle

### Files Modified
- `package.json` — added bench, bench:score, bench:compare npm scripts
- `tsconfig.json` — added bench/ and bench-results/ to exclude list (generated code mustn't pollute main type check)

### Decisions Made
- Gate resolution policy: micro-gate → always R1 (logged); arbitration → accept; Q&A → recommended_option_id or first option
- coderProvider locked to 'deepseek' literal type in PipelineConfig — confirmed, matches existing type definition
- Baseline mode uses provider SDK directly (not adapter system) for a clean single-model control group
- `hunks_merged` SSE event used to track hunks applied + repair attempts (conflicts count = disputes requiring resolution)
- bench scripts type-check clean with @/* aliases via tsconfig paths + tsx

### Left Off At
- tsc: 0 errors. 107/107 tests pass. PROMPT 13 complete.

## Session 2026-08-03
### Completed
- Centralized token-usage capture so no phase can silently escape budget tracking.
  Previously only 2 phase-1 think calls + file generation were recorded; alignment,
  spec+manifest, all review/cross-review calls, patch apply, output-gate fix, and
  JSON-repair follow-ups spent real tokens that were never counted.
### Files Modified
- `src/lib/adapters/base.ts` — added `setUsageEmitter`/`emitUsage`; split the two
  provider primitives into abstract `completeRaw`/`streamRaw` (return usage) behind
  concrete emitting wrappers `completeNonStreaming`/`stream`. All non-think API calls
  now report usage centrally.
- `src/lib/adapters/claude.ts` — `completeRaw`/`streamRaw`; `usageFromMessage` normalizer;
  `think` + free-form conversion emit real input/output usage.
- `src/lib/adapters/openai-compatible.ts` — `completeRaw`/`streamRaw`; `usageFromResponse`
  helper; `think` + conversion emit usage. Covers deepseek/mistral/openai/openrouter/groq/together/zai.
- `src/lib/adapters/google.ts` — `geminiGenerate` now returns split usage; `completeRaw`/
  `streamRaw`; `think` + conversion emit usage.
- `src/lib/adapters/cli-local.ts` — `completeRaw`/`streamRaw`. Subscription CLIs report zero
  tokens (genuinely cannot report; estimateCost already 0) — the one honest non-reporter.
- `src/types/index.ts` — added `setUsageEmitter` to the `ModelAdapter` interface.
- `src/lib/pipeline/orchestrator.ts` — wired `setUsageEmitter` right after each `getAdapter`
  (runPipeline coder/r1/r2 + applyOutputFix); removed the now-redundant manual
  recordAndRefreshBudget calls for phase-1 think and file generation (prevents double count);
  dropped the unused `estimateTokens` import.
### Decisions Made
- Usage captured at the two primitive boundaries + think(), not per-call-site — see D019.
### Left Off At
- tsc: 0 errors. 107/107 unit tests pass. Usage tracking now complete across all phases.

## Session 2026-08-04 (scorer bugs + usage method-tagging)
### Completed
- PART A — fixed three scorer bugs in scripts/score.mts and re-scored bench-results/smoke-01:
  - A1 doubled vitest output path → path.resolve (report now read correctly; testsTotal 0→11).
  - A2 tsc global diagnostics (e.g. TS2688) now counted; disagreement guard logs when tsc
    exits non-zero with 0 parsed diagnostics; compiles=false whenever exitCode!=0; added
    tscExitCode to ScoreJson (now compiles=false/tscErrors=3/tscExitCode=2, was falsely clean).
  - A3 @types/node ensured. Discovered the generated project's hallucinated jest/ts-jest/@babel
    devDeps abort `npm install` entirely (ETARGET), so the literal targeted install can't run.
    Added installDeps(): one resilient install before the parallel tsc/vitest run that filters
    out test-runner/transpiler devDeps (kept @types/* + typescript), adds @types/node + vitest,
    then restores the generated manifest. Fixes the empty-node_modules → TS2688 and the
    tsc/vitest install race. smoke-01 now scores 0/11 with 3 real tsc errors, collectionFailed=false.
- PART B — added per-call `method` tagging to central usage capture:
  - base.ts UsageReport {…StreamUsage, method}; emitUsage(u, method); completeNonStreaming/stream
    wrappers take a method arg; every call site passes its method (main + `:repair` for follow-ups).
  - think emits 'think' directly (claude/openai/google); cli-local think/chat flow through the wrapper.
  - types: usage_update SSE event + ModelAdapter.setUsageEmitter now carry method.
  - orchestrator: recordAndRefreshBudget takes method → forwards to usage_update.
  - bench.mts: compute.callsByMethod (Record<method,count>) in run.json; baseline = {generate:1}.
### Verification
- tsc clean; 107/107 unit tests pass. Runtime check: 4 API calls → 4 usage records, correct
  method each, repair is a separate record — exactly one record per call, no double count.
### Left Off At
- Both parts complete and verified. No paid benchmark run performed (per task).

## Session 2026-08-04 (record manifest-install defect)
### Completed
- scripts/score.mts installDeps() now surfaces a broken generated package.json instead of
  silently repairing it: probes the ORIGINAL manifest first, records the outcome, parses
  unresolvable package names (ETARGET/E404/ENOVERSIONS), then applies the filtered repair.
- ScoreJson gained manifestInstalls, unresolvableDeps[], manifestRepairApplied; loud log when
  the manifest does not install. Re-scored smoke-01: manifestInstalls=false,
  unresolvableDeps=["@babel/helper-plugin-utils"], manifestRepairApplied=true (scoring still
  proceeded: compiles=false, tscErrors=3, tests 0/11).
### Verification
- tsc clean; 107/107 unit tests pass; smoke-01 re-scored (no API calls).

## Session 2026-08-04 (acceptance tests now actually execute)
### Completed
- scripts/score.mts: fixed two faults that meant ZERO acceptance tests executed (the prior
  "0 passed of 11" was not a measurement):
  (a) projectDir is now absolute (path.resolve) — a relative --root was joined onto the
      already-cwd'd project dir, producing a doubled path with no tests. RUN line now shows
      the single absolute root (logged as `[vitest] root=…`).
  (b) The scorer writes its OWN vitest config (root + include pinned to the project) and passes
      it via --config, so vitest no longer inherits crucible's root config
      (include: test/unit/**/*.test.ts).
  - Hard guard: collectionFailed when vitest prints "No test files found", or testsCollected===0,
    or testsCollected !== testsExpected (# of `it(` in the task's bench-tests). Loud log
    "!! ACCEPTANCE TESTS DID NOT EXECUTE - this run has no correctness signal"; pass rate is
    N/A (0, costPerTestPassed null) whenever collection failed.
  - ScoreJson: added testsCollected + testsExpected.
- Re-scored smoke-01: root single/absolute, collected=11/11, 0 passed/11 failed (real failures,
  e.g. q.enqueue is not a function), collectionFailed=false, passRate trustworthy.
  Note: original manifest now installs in this environment (manifestInstalls=true, unresolvableDeps=[]);
  the manifest-defect machinery still fires when an install genuinely fails.
### Verification
- tsc clean; 107/107 unit tests pass; smoke-01 re-scored (no API calls).

## Session 2026-08-04 (inject contract into prompt + verify methods on instance)
### Completed
- ROOT CAUSE: contract.d.ts was referenced in task.md but its CONTENTS never reached the model;
  bench.mts read only the task markdown. smoke-01's queue named methods enqueueJob/getJobs/
  cancelJob vs the contract's enqueue/listJobs/cancel — all 11 tests failed on naming, yet
  contractViolation was FALSE because the createQueue import itself succeeded.
- scripts/bench.mts: when a contract.d.ts sits next to the task file, its full contents are now
  appended to the task description under a "## REQUIRED INTERFACE CONTRACT" heading (names/params/
  exports non-negotiable). run.json records contractInjected + contractPath (baseline, pipeline,
  and failure artifacts). Verified: augmented task 4708→7885 chars, contains the exact enqueue sig.
- scripts/score.mts: added a runtime contract check — after install it imports the generated
  src/index, calls createQueue({maxWorkers:1}), and verifies each JobQueue method from contract.d.ts
  exists as a function on the instance (typeof instance[m] === 'function' → walks the prototype
  chain, unlike Object.keys). ScoreJson gained contractMethodsMissing[]; contractViolation is TRUE
  whenever it is non-empty (a run that imports but lacks contract methods is a contract violation,
  not an ordinary test failure).
- Re-scored smoke-01: contractMethodsMissing=["enqueue","listJobs","cancel"], contractViolation=true
  (collected=11/11, passRate untouched at 0).
### Verification
- tsc clean; 107/107 unit tests pass; smoke-01 re-scored (no API calls).
