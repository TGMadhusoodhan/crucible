/**
 * Comparison report generator.
 *
 * Takes two or more score.json paths (or bench-results directories) and prints
 * a markdown table comparing Crucible vs baseline runs.
 *
 * Usage:
 *   npx tsx scripts/compare.mts \
 *     bench-results/<crucible-run>/score.json \
 *     bench-results/<baseline-run>/score.json \
 *     [bench-results/<other-run>/score.json ...]
 *
 *   # Or pass directories — script will find score.json inside:
 *   npx tsx scripts/compare.mts bench-results/<run-a> bench-results/<run-b>
 */

import fs   from 'fs'
import path from 'path'

interface ScoreJson {
  runId:       string
  scoredAt:    string
  compiles:    boolean
  tscErrors:   number
  testsPassed: number
  testsFailed: number
  testsTotal:  number
  testsRan:    boolean
  cost:        number
  wallClockMs: number
}

interface RunJson {
  mode?:      string
  runId?:     string
  arm?:       string
  r1?:        string
  r2?:        string
  coder?:     string
  provider?:  string
  modelId?:   string
  compute?: {
    totalTokensIn?:  number
    totalTokensOut?: number
    modelCalls?:     number
  }
}

function resolveScorePath(arg: string): string {
  if (arg.endsWith('score.json')) return arg
  const candidate = path.join(arg, 'score.json')
  if (fs.existsSync(candidate)) return candidate
  throw new Error(`No score.json found at ${arg} or ${candidate}`)
}

function loadRun(scorePath: string): { score: ScoreJson; run: RunJson; label: string } {
  const score = JSON.parse(fs.readFileSync(scorePath, 'utf8')) as ScoreJson
  const runJsonPath = path.join(path.dirname(scorePath), 'run.json')
  let run: RunJson = {}
  if (fs.existsSync(runJsonPath)) {
    run = JSON.parse(fs.readFileSync(runJsonPath, 'utf8')) as RunJson
  }

  let label: string
  if (run.mode === 'baseline') {
    label = `Baseline (${run.provider}:${run.modelId ?? ''})`
  } else if (run.mode === 'pipeline') {
    label = `Crucible (coder=${run.coder ?? 'deepseek'}, r1=${run.r1 ?? '?'}, r2=${run.r2 ?? '?'})`
  } else {
    label = score.runId ?? path.basename(path.dirname(scorePath))
  }

  return { score, run, label }
}

function fmt(n: number, decimals = 2): string {
  return n.toFixed(decimals)
}

function tick(b: boolean): string {
  return b ? '✓' : '✗'
}

function fmtMs(ms: number): string {
  if (ms < 1000)    return `${ms.toFixed(0)}ms`
  if (ms < 60_000)  return `${(ms / 1000).toFixed(1)}s`
  return `${(ms / 60_000).toFixed(1)}min`
}

function main() {
  const args = process.argv.slice(2)
  if (args.length < 1) {
    console.error('Usage: compare.mts <score.json|dir> [<score.json|dir> ...]')
    process.exit(1)
  }

  const runs = args.map(arg => loadRun(resolveScorePath(arg)))

  if (runs.length === 0) {
    console.error('No runs to compare')
    process.exit(1)
  }

  // ── Markdown table ────────────────────────────────────────────────────────

  const cols = [
    'Run',
    'Compiles',
    'TSC Errors',
    'Tests Passed',
    'Tests Failed',
    'Tests Total',
    'Cost (USD)',
    'Wall Clock',
  ]

  const rows = runs.map(({ score, label }) => [
    label,
    tick(score.compiles),
    String(score.tscErrors),
    score.testsRan ? String(score.testsPassed) : '—',
    score.testsRan ? String(score.testsFailed) : '—',
    score.testsRan ? String(score.testsTotal)  : '—',
    `$${fmt(score.cost, 4)}`,
    fmtMs(score.wallClockMs),
  ])

  // Column widths
  const widths = cols.map((col, i) =>
    Math.max(col.length, ...rows.map(r => r[i]?.length ?? 0)),
  )

  function padRow(cells: string[]): string {
    return '| ' + cells.map((cell, i) => cell.padEnd(widths[i]!)).join(' | ') + ' |'
  }

  function separator(): string {
    return '| ' + widths.map(w => '-'.repeat(w)).join(' | ') + ' |'
  }

  const lines: string[] = [
    '',
    '## Benchmark Comparison',
    '',
    padRow(cols),
    separator(),
    ...rows.map(padRow),
    '',
  ]

  // ── Delta analysis (first run vs rest) ──────────────────────────────────

  if (runs.length >= 2) {
    const reference = runs[0]!
    lines.push('### Delta vs First Run')
    lines.push('')
    for (const { score, label } of runs.slice(1)) {
      const costDelta  = score.cost        - reference.score.cost
      const timeDelta  = score.wallClockMs - reference.score.wallClockMs
      const testsDelta = score.testsPassed  - reference.score.testsPassed
      const tscDelta   = score.tscErrors   - reference.score.tscErrors

      lines.push(`**${label}** vs **${reference.label}**:`)
      lines.push(`- Cost: ${costDelta >= 0 ? '+' : ''}$${fmt(costDelta, 4)}`)
      lines.push(`- Time: ${timeDelta >= 0 ? '+' : ''}${fmtMs(timeDelta)}`)
      lines.push(`- Tests passed: ${testsDelta >= 0 ? '+' : ''}${testsDelta}`)
      lines.push(`- TSC errors: ${tscDelta >= 0 ? '+' : ''}${tscDelta}`)
      lines.push('')
    }
  }

  // ── Compute parity (vs matched-single) ──────────────────────────────────
  //
  // Reported so the reader can judge the comparison. NEVER used to normalize or
  // adjust any correctness number — that would manufacture parity rather than
  // measure it.

  lines.push('### Compute Parity')
  lines.push('')

  const reference = runs.find(r => r.run.arm === 'matched-single')
  if (!reference) {
    lines.push('Compute parity: no matched-single arm in this comparison set')
    lines.push('')
  } else {
    const tokensOf = (r: RunJson) =>
      (r.compute?.totalTokensIn ?? 0) + (r.compute?.totalTokensOut ?? 0)
    const callsOf  = (r: RunJson) => r.compute?.modelCalls ?? 0

    const refTokens = tokensOf(reference.run)
    const refCalls  = callsOf(reference.run)

    lines.push('Compute parity (vs matched-single):')
    for (const { run, label } of runs) {
      if (run.arm === 'matched-single') continue
      const armLabel  = run.arm ?? label
      const tokenRatio = refTokens > 0 ? tokensOf(run) / refTokens : NaN
      const callRatio  = refCalls  > 0 ? callsOf(run)  / refCalls  : NaN
      const tokenStr = Number.isFinite(tokenRatio) ? `${fmt(tokenRatio, 2)}x` : 'n/a'
      const callStr  = Number.isFinite(callRatio)  ? `${fmt(callRatio, 1)}x`  : 'n/a'
      lines.push(`  ${armLabel.padEnd(16)} ${tokenStr} tokens, ${callStr} model calls`)
    }
    lines.push('')
  }

  const output = lines.join('\n')
  console.log(output)

  // Also write to bench-results/comparison.md if that dir exists
  const compPath = path.join('bench-results', 'comparison.md')
  try {
    const header = `# Benchmark Comparison\n\nGenerated: ${new Date().toISOString()}\n`
    fs.writeFileSync(compPath, header + output)
    console.error(`\nComparison written to ${compPath}`)
  } catch {
    // bench-results might not exist — that's fine, stdout is the primary output
  }
}

main()
