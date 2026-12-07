/**
 * Benchmark scorer.
 *
 * Given a bench-results/<run-id>/ directory, runs:
 *   1. tsc --noEmit against the generated project
 *   2. vitest against bench-tests/ (if found alongside the task file)
 *
 * Emits score.json in the results directory.
 *
 * Usage:
 *   npx tsx scripts/score.mts bench-results/<run-id>
 *   npx tsx scripts/score.mts bench-results/<run-id> --bench-tests bench/job-queue/bench-tests
 */

import fs             from 'fs'
import path           from 'path'
import { execFile }   from 'child_process'
import { promisify }  from 'util'
import { pathToFileURL } from 'url'

const execFileAsync = promisify(execFile)

// ─── Helpers ──────────────────────────────────────────────────────────────────

function log(msg: string) { console.log(msg) }

async function runCommand(
  cmd:    string,
  args:   string[],
  cwd:    string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      timeout:  120_000,
      maxBuffer: 10 * 1024 * 1024,
    })
    return { stdout: stdout.toString(), stderr: stderr.toString(), code: 0 }
  } catch (err) {
    const e = err as { stdout?: Buffer; stderr?: Buffer; code?: number }
    return {
      stdout: e.stdout?.toString() ?? '',
      stderr: e.stderr?.toString() ?? '',
      code:   e.code  ?? 1,
    }
  }
}

// ─── Dependency install (once, before tsc + vitest) ────────────────────────────
//
// Runs a single resilient install so tsc and vitest never race on node_modules.
//
// A generated package.json that declares nonexistent packages (observed:
// jest/ts-jest/@babel/* pinned to hallucinated versions) makes the WHOLE project
// uninstallable — `npm install` aborts, node_modules stays empty, and tsc emits a
// global TS2688. That is a DEFECT OF THE GENERATED CODE, not the harness, so it
// must be recorded, not silently erased. We therefore:
//   1. probe the ORIGINAL manifest and record whether it installs + what didn't resolve,
//   2. then install a repaired manifest (test-runner/transpiler devDeps dropped,
//      keeping @types/* + typescript, adding @types/node + vitest) so scoring can
//      proceed. The generated manifest is restored afterward.
function parseUnresolvableDeps(output: string): string[] {
  const found = new Set<string>()
  const stripVersion = (s: string) => s.replace(/[.,]+$/, '').replace(/@[^@/]*$/, '')
  for (const raw of output.split('\n')) {
    const line = raw.trim()
    let m: RegExpExecArray | null
    if      ((m = /No matching version found for (\S+)/.exec(line)))     found.add(stripVersion(m[1]!))  // ETARGET
    else if ((m = /No versions available for (\S+)/.exec(line)))         found.add(stripVersion(m[1]!))  // ENOVERSIONS
    else if ((m = /'([^']+)' is not in this registry/.exec(line)))       found.add(stripVersion(m[1]!))  // E404 (named)
    else if ((m = /404 Not Found.*?\/([^/\s]+)\s*$/.exec(line)))         found.add(stripVersion(m[1]!))  // E404 (url tail)
  }
  return [...found].sort()
}

async function installDeps(projectDir: string, needVitest: boolean): Promise<{
  manifestInstalls:      boolean
  unresolvableDeps:      string[]
  manifestRepairApplied: boolean
}> {
  const pkgPath = path.join(projectDir, 'package.json')
  if (!fs.existsSync(pkgPath)) {
    fs.writeFileSync(pkgPath, JSON.stringify({ name: 'scored-project', version: '0.0.0' }, null, 2))
  }

  const originalRaw = fs.readFileSync(pkgPath, 'utf8')
  const pkg = JSON.parse(originalRaw) as {
    dependencies?:    Record<string, string>
    devDependencies?: Record<string, string>
  }

  // ── Step 1: probe the ORIGINAL manifest, unmodified, so a broken generated
  // package.json surfaces as data instead of being quietly repaired away. ──────
  log('[npm] Probing generated package.json (original manifest)…')
  const probe = await runCommand('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund'], projectDir)
  const manifestInstalls = probe.code === 0
  let unresolvableDeps: string[] = []
  if (!manifestInstalls) {
    unresolvableDeps = parseUnresolvableDeps(probe.stdout + probe.stderr)
    log('  !! GENERATED package.json DOES NOT INSTALL - defect recorded, scoring proceeded with a repaired manifest')
    if (unresolvableDeps.length) log(`  !! unresolvable packages: ${unresolvableDeps.join(', ')}`)
  }

  // ── Step 2: build the repaired manifest — keep only type declarations +
  // typescript from devDependencies (drop test runners/transpilers the scorer
  // replaces), then ensure @types/node + vitest. ──────────────────────────────
  const dev = pkg.devDependencies ?? {}
  const keptDev: Record<string, string> = {}
  for (const [k, v] of Object.entries(dev)) {
    if (k.startsWith('@types/') || k === 'typescript') keptDev[k] = v
  }
  if (!keptDev['@types/node']) keptDev['@types/node'] = 'latest'  // A3: usually undeclared
  if (!keptDev['typescript'])  keptDev['typescript']  = 'latest'
  if (needVitest && !keptDev['vitest']) keptDev['vitest'] = 'latest'

  const droppedDeps     = Object.keys(dev).filter(k => !keptDev[k])
  const filteredDiffers = droppedDeps.length > 0 || Object.keys(keptDev).some(k => dev[k] !== keptDev[k])

  // If the original installed cleanly AND we'd change nothing, the probe already
  // produced a correct node_modules — no repair needed.
  if (manifestInstalls && !filteredDiffers) {
    return { manifestInstalls, unresolvableDeps, manifestRepairApplied: false }
  }

  pkg.devDependencies = keptDev
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2))
  try {
    log('[npm] Installing scoring dependencies (repaired manifest — test-runner devDeps filtered out)…')
    if (droppedDeps.length) log(`[npm] dropped for install: ${droppedDeps.join(', ')}`)
    const r = await runCommand('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', '--silent'], projectDir)
    if (r.code !== 0) {
      log('  !! repaired npm install returned non-zero — scoring may be unreliable:')
      log((r.stdout + r.stderr).slice(-1000))
    }
  } finally {
    fs.writeFileSync(pkgPath, originalRaw)                   // restore generated manifest
    fs.rmSync(path.join(projectDir, 'package-lock.json'), { force: true })
  }
  return { manifestInstalls, unresolvableDeps, manifestRepairApplied: true }
}

// ─── Type check ───────────────────────────────────────────────────────────────

async function runTypeCheck(projectDir: string): Promise<{ errors: number; output: string; exitCode: number }> {
  log('\n[tsc] Running type check…')

  // Write a minimal tsconfig if one isn't present
  const tsconfigPath = path.join(projectDir, 'tsconfig.json')
  let wroteTsconfig = false
  if (!fs.existsSync(tsconfigPath)) {
    const minimal = {
      compilerOptions: {
        target: 'ES2020',
        module: 'commonjs',
        moduleResolution: 'node',
        esModuleInterop: true,
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['src/**/*', '*.ts'],
    }
    fs.writeFileSync(tsconfigPath, JSON.stringify(minimal, null, 2))
    wroteTsconfig = true
  }

  // Dependencies (incl. @types/node) are installed once by installDeps() before
  // the tsc/vitest run, so the two can't race on node_modules and a broken
  // generated devDependency can't abort the install for both.

  const { stdout, stderr, code } = await runCommand('npx', ['tsc', '--noEmit'], projectDir)

  if (wroteTsconfig) fs.unlinkSync(tsconfigPath)

  const combined = (stdout + stderr).trim()

  // Count UNIQUE diagnostics. Two forms:
  //   per-file:  path/to/file.ts(12,3): error TS1234: ...
  //   global:    error TS2688: Cannot find type definition file for 'node'.
  // Global diagnostics carry no file position, so a file-anchored regex misses
  // them entirely — that let tsc exit non-zero while the scorer reported 0 errors.
  const DIAG        = /^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):/
  const GLOBAL_DIAG = /^error\s+(TS\d+):\s*(.*)$/
  const seen = new Set<string>()
  for (const line of combined.split('\n')) {
    const t = line.trim()
    const m = DIAG.exec(t)
    if (m) { seen.add(`${m[1]}:${m[2]}:${m[3]}:${m[4]}`); continue }
    const g = GLOBAL_DIAG.exec(t)
    if (g) seen.add(`global:${g[1]}:${g[2].slice(0, 60)}`)
  }
  const errors = seen.size

  // A parser that silently disagrees with the compiler must fail loudly. If tsc
  // rejected the project but we parsed nothing, the counts cannot be trusted.
  if (code !== 0 && seen.size === 0) {
    log('  !! TSC EXITED NON-ZERO BUT 0 DIAGNOSTICS PARSED - scorer bug, do not trust this run')
  }

  log(`[tsc] ${errors === 0 ? 'Clean' : `${errors} error(s)`} (exit ${code})`)
  if (combined) log(combined.slice(0, 2000)) // show first 2k chars

  return { errors, output: combined, exitCode: code }
}

// ─── Test suite ───────────────────────────────────────────────────────────────

// ─── Contract method verification (runtime) ─────────────────────────────────
//
// A successful createQueue import only proves the factory exists. The contract
// also pins the METHOD NAMES on the returned instance (observed defect: the
// generated queue named methods enqueueJob/getJobs/cancelJob where the contract
// requires enqueue/listJobs/cancel — every test failed on naming, yet the import
// succeeded so it was NOT flagged a contract violation). So we instantiate and
// check each JobQueue method exists as a function on the instance.

// Extract the method names declared in the `export interface JobQueue { … }`
// block: identifiers immediately followed by `(` or `<…>(`. JSDoc and plain
// property members (no call parens) are skipped.
function parseContractMethods(contractSrc: string): string[] {
  const head = /export\s+interface\s+JobQueue\s*\{/.exec(contractSrc)
  if (!head) return []
  const open = contractSrc.indexOf('{', head.index)
  let depth = 0, end = -1
  for (let j = open; j < contractSrc.length; j++) {
    if      (contractSrc[j] === '{') depth++
    else if (contractSrc[j] === '}') { depth--; if (depth === 0) { end = j; break } }
  }
  if (end < 0) return []
  const body = contractSrc.slice(open + 1, end)
  const methods = new Set<string>()
  for (const line of body.split('\n')) {
    const m = /^\s*([a-zA-Z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/.exec(line)
    if (m) methods.add(m[1]!)
  }
  return [...methods]
}

async function checkContractMethods(
  projectDir:      string,
  contractSrcPath: string,
): Promise<{ checked: boolean; missing: string[]; note: string }> {
  if (!fs.existsSync(contractSrcPath)) return { checked: false, missing: [], note: 'no contract.d.ts' }
  const methods = parseContractMethods(fs.readFileSync(contractSrcPath, 'utf8'))
  if (methods.length === 0) return { checked: false, missing: [], note: 'no JobQueue methods parsed' }

  const entry = ['src/index.ts', 'src/index.mts', 'src/index.js', 'src/index.mjs', 'index.ts', 'index.js']
    .map(f => path.join(projectDir, f))
    .find(p => fs.existsSync(p))
  if (!entry) return { checked: false, missing: [], note: 'no src/index entry found' }

  try {
    const mod = await import(pathToFileURL(entry).href) as { createQueue?: (o?: unknown) => unknown }
    if (typeof mod.createQueue !== 'function') {
      return { checked: true, missing: methods, note: 'createQueue is not a function' }
    }
    const instance = mod.createQueue({ maxWorkers: 1 }) as Record<string, unknown> | null | undefined
    // typeof instance[name] walks the prototype chain (class methods live on the
    // prototype), where Object.keys would only see own enumerable properties.
    const missing = methods.filter(m => typeof instance?.[m] !== 'function')
    return { checked: true, missing, note: '' }
  } catch (err) {
    return { checked: false, missing: [], note: `instantiation failed: ${err instanceof Error ? err.message : String(err)}` }
  }
}

// Count `it(` blocks across the task's bench-tests source files. This is the
// number of acceptance tests that MUST execute; anything less means tests
// silently failed to collect and the run has no correctness signal.
function countItBlocks(benchTestsDir: string): number {
  let n = 0
  for (const f of fs.readdirSync(benchTestsDir)) {
    if (!/\.(test|spec)\.(ts|tsx|js|mjs)$/.test(f)) continue
    const src = fs.readFileSync(path.join(benchTestsDir, f), 'utf8')
    n += (src.match(/\bit\s*\(/g) ?? []).length
  }
  return n
}

async function runTests(
  projectDir:    string,
  benchTestsDir: string,
): Promise<{
  ran:               boolean
  passed:            number
  failed:            number
  total:             number
  testsCollected:    number
  testsExpected:     number
  output:            string
  contractViolation: boolean
  collectionFailed:  boolean
}> {
  if (!fs.existsSync(benchTestsDir)) {
    log(`[vitest] No bench-tests dir at ${benchTestsDir} — skipping`)
    return { ran: false, passed: 0, failed: 0, total: 0, testsCollected: 0, testsExpected: 0, output: '', contractViolation: false, collectionFailed: false }
  }

  log('\n[vitest] Running acceptance tests…')

  // Copy bench-tests into project dir so vitest can find them
  const destTestsDir = path.join(projectDir, 'bench-tests')
  if (!fs.existsSync(destTestsDir)) {
    fs.mkdirSync(destTestsDir, { recursive: true })
    for (const f of fs.readdirSync(benchTestsDir)) {
      fs.copyFileSync(path.join(benchTestsDir, f), path.join(destTestsDir, f))
    }
  }

  // The acceptance tests import type-only from '../contract.js'. Copy the
  // task's contract.d.ts into the project root so that resolves.
  const contractSrc = path.join(path.dirname(benchTestsDir), 'contract.d.ts')
  if (fs.existsSync(contractSrc)) {
    fs.copyFileSync(contractSrc, path.join(projectDir, 'contract.d.ts'))
  }

  // Expected test count = number of `it(` blocks in the task's bench-tests source.
  // A collected count that differs means tests silently failed to execute.
  const testsExpected = countItBlocks(benchTestsDir)

  // Write our OWN vitest config at an absolute path and pass it via --config so
  // vitest cannot walk up and inherit crucible's root config (whose
  // include: ['test/unit/**/*.test.ts'] would run this repo's tests, or none).
  // root is pinned to the project dir so all globs resolve there — no doubling.
  const scoreConfigPath = path.resolve(projectDir, 'vitest.score.config.mts')
  fs.writeFileSync(scoreConfigPath, `import { defineConfig } from 'vitest/config'
export default defineConfig({
  root: ${JSON.stringify(projectDir)},
  test: {
    root:        ${JSON.stringify(projectDir)},
    include:     ['bench-tests/**/*.test.ts'],
    testTimeout: 10_000,
    globals:     true,
  },
})
`)

  // vitest is installed by installDeps() before this runs — see main().

  // Absolute path: vitest resolves --outputFile against its own cwd, so a relative
  // path would be resolved twice and land in a doubled directory the reader misses.
  const jsonOut = path.resolve(projectDir, '.vitest-result.json')
  // Log the exact absolute root passed to vitest so the run line is verifiable
  // and any path duplication would be immediately obvious here.
  log(`[vitest] root=${projectDir}`)
  const { stdout, stderr } = await runCommand(
    'npx',
    [
      'vitest', 'run',
      '--root',   projectDir,           // absolute — RUN line must show this exact path
      '--config', scoreConfigPath,      // pin config → no ancestor inheritance
      '--reporter=json',
      `--outputFile=${jsonOut}`,
    ],
    projectDir,
  )

  fs.rmSync(scoreConfigPath, { force: true })

  const combined = (stdout + stderr).trim()
  const noTestFiles = /No test files found/i.test(combined)

  let passed = 0
  let failed = 0
  let total  = 0
  let contractViolation = false

  if (fs.existsSync(jsonOut)) {
    try {
      const report = JSON.parse(fs.readFileSync(jsonOut, 'utf8')) as {
        numPassedTests?: number
        numFailedTests?: number
        numTotalTests?:  number
        testResults?: { message?: string; assertionResults?: { status: string }[] }[]
      }
      passed = report.numPassedTests ?? 0
      failed = report.numFailedTests ?? 0
      total  = report.numTotalTests  ?? passed + failed

      // A suite that throws at import time reports 0 tests. Distinguish that
      // from "all tests failed": it is a contract violation (defect D2), and it
      // must never be silently scored as 0/0.
      const suiteErrors = (report.testResults ?? [])
        .map(r => r.message ?? '')
        .join('\n')
      if (suiteErrors.includes('CONTRACT_VIOLATION')) contractViolation = true
    } catch {
      // fall through with zeros; caller sees collectionFailed below
    }
    fs.rmSync(jsonOut, { force: true })
  }

  const testsCollected = total

  // Hard guard: a run only has a correctness signal if the acceptance tests
  // actually executed. Zero collected, vitest's "No test files found", or a
  // collected count that disagrees with the expected `it(` count all mean the
  // tests did not run as intended — flag it and NEVER report a pass rate.
  const collectionFailed =
    noTestFiles ||
    testsCollected === 0 ||
    (testsExpected > 0 && testsCollected !== testsExpected)

  if (collectionFailed) {
    log('  !! ACCEPTANCE TESTS DID NOT EXECUTE - this run has no correctness signal')
    log(`     collected=${testsCollected} expected=${testsExpected}${noTestFiles ? ' (vitest: No test files found)' : ''}`)
  }

  log(`[vitest] ${passed} passed, ${failed} failed of ${total} total (collected=${testsCollected}, expected=${testsExpected})`)
  if (combined) log(combined.slice(0, 3000))

  return { ran: true, passed, failed, total, testsCollected, testsExpected, output: combined, contractViolation, collectionFailed }
}

// ─── Score output shape ───────────────────────────────────────────────────────

interface ScoreJson {
  runId:        string
  scoredAt:     string
  compiles:     boolean
  tscErrors:    number
  tscExitCode:  number
  manifestInstalls:      boolean   // did the ORIGINAL generated package.json install
  unresolvableDeps:      string[]  // packages the original manifest could not resolve
  manifestRepairApplied: boolean   // scoring used a repaired manifest to proceed
  testsPassed:  number
  testsFailed:  number
  testsTotal:   number
  testsCollected: number   // tests vitest actually executed
  testsExpected:  number   // `it(` blocks in the task's bench-tests
  testsRan:     boolean
  contractViolation: boolean
  contractMethodsMissing: string[]   // JobQueue methods absent on the createQueue() instance
  collectionFailed:  boolean
  passRate:     number          // testsPassed / testsTotal, 0 if suite didn't collect
  costPerTestPassed: number | null
  sampling?:    unknown         // copied from run.json for provenance
  modelSnapshots?: unknown      // copied from run.json
  cost:         number
  wallClockMs:  number
  tscOutput?:   string
  testOutput?:  string
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.error('Usage: score.mts <bench-results-dir> [--bench-tests <path>]')
    process.exit(1)
  }

  const resultsDir = args[0]!
  let benchTestsDir = ''

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--bench-tests' && args[i + 1]) {
      benchTestsDir = args[++i]!
    }
  }

  if (!fs.existsSync(resultsDir)) {
    console.error(`Results directory not found: ${resultsDir}`)
    process.exit(1)
  }

  const runJsonPath = path.join(resultsDir, 'run.json')
  if (!fs.existsSync(runJsonPath)) {
    console.error(`run.json not found in ${resultsDir}`)
    process.exit(1)
  }

  const runJson = JSON.parse(fs.readFileSync(runJsonPath, 'utf8')) as {
    runId: string
    taskFile?: string
    totalCostUsd?: number
    cost?: number
    wallClockMs?: number
  }

  // Absolute — vitest runs with cwd=projectDir and resolves --root/--config
  // against that cwd, so a RELATIVE projectDir would be joined onto itself and
  // produce a doubled path where no tests exist. Resolve once, here.
  const projectDir  = path.resolve(resultsDir, 'project')
  if (!fs.existsSync(projectDir)) {
    console.error(`project/ subdirectory not found in ${resultsDir}`)
    process.exit(1)
  }

  // Auto-detect bench-tests dir from task file path
  if (!benchTestsDir && runJson.taskFile) {
    const candidate = path.join(path.dirname(runJson.taskFile), 'bench-tests')
    if (fs.existsSync(candidate)) benchTestsDir = candidate
  }

  log(`Scoring: ${resultsDir}`)
  log(`Project: ${projectDir}`)
  if (benchTestsDir) log(`Tests:   ${benchTestsDir}`)

  // Install once up front so the parallel tsc + vitest steps below share one
  // node_modules and never race installing into it. Also records whether the
  // generated manifest is itself installable (a code defect if not).
  const install = await installDeps(projectDir, Boolean(benchTestsDir))

  const [tscResult, testResult] = await Promise.all([
    runTypeCheck(projectDir),
    benchTestsDir
      ? runTests(projectDir, benchTestsDir)
      : Promise.resolve({ ran: false, passed: 0, failed: 0, total: 0, testsCollected: 0, testsExpected: 0, output: '', contractViolation: false, collectionFailed: false }),
  ])

  // Runtime contract check: instantiate createQueue() and confirm every JobQueue
  // method exists on the instance. A run that imports but lacks contract methods
  // is a contract violation, not an ordinary test failure.
  const contractSrcPath = benchTestsDir
    ? path.join(path.dirname(benchTestsDir), 'contract.d.ts')
    : ''
  const contractCheck = await checkContractMethods(projectDir, contractSrcPath)
  if (contractCheck.note) log(`[contract] ${contractCheck.note}`)
  const contractViolation = testResult.contractViolation || contractCheck.missing.length > 0

  const score: ScoreJson = {
    runId:       runJson.runId ?? path.basename(resultsDir),
    scoredAt:    new Date().toISOString(),
    // A non-zero tsc exit means the project did not compile, full stop — even if
    // the parser found no diagnostics to count (the A2 disagreement case).
    compiles:    tscResult.errors === 0 && tscResult.exitCode === 0,
    tscErrors:   tscResult.errors,
    tscExitCode: tscResult.exitCode,
    manifestInstalls:      install.manifestInstalls,
    unresolvableDeps:      install.unresolvableDeps,
    manifestRepairApplied: install.manifestRepairApplied,
    testsPassed: testResult.passed,
    testsFailed: testResult.failed,
    testsTotal:  testResult.total,
    testsCollected: testResult.testsCollected,
    testsExpected:  testResult.testsExpected,
    testsRan:    testResult.ran,
    contractViolation,
    contractMethodsMissing: contractCheck.missing,
    collectionFailed:  testResult.collectionFailed,
    // No pass rate is trusted unless the acceptance tests actually executed.
    passRate:    (!testResult.collectionFailed && testResult.total > 0)
      ? testResult.passed / testResult.total
      : 0,
    costPerTestPassed: (!testResult.collectionFailed && testResult.passed > 0)
      ? (runJson.totalCostUsd ?? runJson.cost ?? 0) / testResult.passed
      : null,
    sampling:       (runJson as Record<string, unknown>).sampling,
    modelSnapshots: (runJson as Record<string, unknown>).modelSnapshots,
    cost:        runJson.totalCostUsd ?? runJson.cost ?? 0,
    wallClockMs: runJson.wallClockMs ?? 0,
    tscOutput:   tscResult.output.slice(0, 5000) || undefined,
    testOutput:  testResult.output.slice(0, 5000) || undefined,
  }

  const scorePath = path.join(resultsDir, 'score.json')
  fs.writeFileSync(scorePath, JSON.stringify(score, null, 2))
  log(`\nScore written to ${scorePath}`)
  const passRateStr = score.collectionFailed ? 'N/A (no signal)' : `${(score.passRate * 100).toFixed(1)}%`
  log(`compiles=${score.compiles} | tscErrors=${score.tscErrors} | tests=${score.testsPassed}/${score.testsTotal} collected=${score.testsCollected}/${score.testsExpected} (passRate=${passRateStr}) | cost=$${score.cost.toFixed(4)}`)
  log(`manifestInstalls=${score.manifestInstalls} | manifestRepairApplied=${score.manifestRepairApplied}${score.unresolvableDeps.length ? ` | unresolvable=[${score.unresolvableDeps.join(', ')}]` : ''}`)
  if (!score.manifestInstalls) log('  !! GENERATED package.json DOES NOT INSTALL - defect recorded, scoring proceeded with a repaired manifest')
  if (score.contractViolation) {
    log(score.contractMethodsMissing.length > 0
      ? `  !! CONTRACT VIOLATION: instance is missing contract methods: [${score.contractMethodsMissing.join(', ')}]`
      : '  !! CONTRACT VIOLATION: implementation did not export createQueue from src/index')
  }
  if (score.collectionFailed)  log('  !! ACCEPTANCE TESTS DID NOT EXECUTE - this run has no correctness signal (collected ' + `${score.testsCollected}/${score.testsExpected})`)
}

main().catch(err => {
  console.error('\nFATAL:', err instanceof Error ? err.message : err)
  process.exit(1)
})
