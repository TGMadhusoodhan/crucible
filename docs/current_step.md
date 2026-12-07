# Current Build Step
Step: Scorer bug fixes + usage method-tagging
Status: COMPLETE
Started: 2026-08-04
Last Updated: 2026-08-04

## What Is Done In This Step
- PART A: fixed scripts/score.mts A1 (vitest path), A2 (global tsc diagnostics + exit-code
  guard + tscExitCode), A3 (@types/node / resilient filtered install before parallel tsc+vitest).
  Re-scored smoke-01: testsTotal 11, collectionFailed=false, compiles=false, tscErrors=3, tscExitCode=2.
- PART B: per-call `method` tag on central usage capture (UsageReport, wrappers, think emits,
  types, orchestrator recordAndRefreshBudget, usage_update SSE event); bench.mts compute.callsByMethod.
- tsc clean; 107/107 unit tests pass; runtime check confirms one usage record per API call.

## What Remains In This Step
- Nothing. (No paid benchmark run performed, per task instructions.)

## Blockers
- None
