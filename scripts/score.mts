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

import fs           from 'fs'
import path         from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'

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

// ─── Type check ───────────────────────────────────────────────────────────────

async function runTypeCheck(projectDir: string): Promise<{ errors: number; output: string }> {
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

  // Install deps if package.json present and node_modules absent
  const pkgPath = path.join(projectDir, 'package.json')
  const nmPath  = path.join(projectDir, 'node_modules')
  if (fs.existsSync(pkgPath) && !fs.existsSync(nmPath)) {
    log('[npm] Installing dependencies…')
    await runCommand('npm', ['install', '--prefer-offline', '--silent'], projectDir)
  }

  const { stdout, stderr, code } = await runCommand('npx', ['tsc', '--noEmit'], projectDir)

  if (wroteTsconfig) fs.unlinkSync(tsconfigPath)

  const combined = (stdout + stderr).trim()
  const errors = combined
    .split('\n')
    .filter(line => line.includes('error TS'))
    .length

  log(`[tsc] ${errors === 0 ? 'Clean' : `${errors} error(s)`} (exit ${code})`)
  if (combined) log(combined.slice(0, 2000)) // show first 2k chars

  return { errors, output: combined }
}

// ─── Test suite ───────────────────────────────────────────────────────────────

async function runTests(
  projectDir:    string,
  benchTestsDir: string,
): Promise<{
  ran:          boolean
  passed:       number
  failed:       number
  total:        number
  output:       string
}> {
  if (!fs.existsSync(benchTestsDir)) {
    log(`[vitest] No bench-tests dir at ${benchTestsDir} — skipping`)
    return { ran: false, passed: 0, failed: 0, total: 0, output: '' }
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

  // Write a minimal vitest config if not present
  const vitestConfigPath = path.join(projectDir, 'vitest.config.ts')
  let wroteConfig = false
  if (!fs.existsSync(vitestConfigPath)) {
    fs.writeFileSync(vitestConfigPath, `import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { testTimeout: 10_000 } })
`)
    wroteConfig = true
  }

  // Install deps including vitest if missing
  const pkgPath = path.join(projectDir, 'package.json')
  if (fs.existsSync(pkgPath)) {
    const pkgRaw  = fs.readFileSync(pkgPath, 'utf8')
    const pkg     = JSON.parse(pkgRaw) as { devDependencies?: Record<string, string> }
    const hasvt   = pkg.devDependencies?.vitest
    if (!hasvt) {
      log('[npm] Adding vitest dev dependency…')
      await runCommand('npm', ['install', '--save-dev', 'vitest', '--prefer-offline', '--silent'], projectDir)
    }
  } else {
    await runCommand('npm', ['install', '--save-dev', 'vitest', '--prefer-offline', '--silent'], projectDir)
  }

  const { stdout, stderr } = await runCommand(
    'npx',
    ['vitest', 'run', 'bench-tests', '--reporter=verbose'],
    projectDir,
  )

  if (wroteConfig) fs.unlinkSync(vitestConfigPath)

  const combined = (stdout + stderr).trim()

  // Parse vitest output for pass/fail counts
  const passMatch  = combined.match(/(\d+)\s+passed/)
  const failMatch  = combined.match(/(\d+)\s+failed/)
  const totalMatch = combined.match(/Tests\s+(\d+)\s+\|/)

  const passed = passMatch  ? parseInt(passMatch[1]!)  : 0
  const failed = failMatch  ? parseInt(failMatch[1]!)  : 0
  const total  = totalMatch ? parseInt(totalMatch[1]!) : passed + failed

  log(`[vitest] ${passed} passed, ${failed} failed of ${total} total`)
  if (combined) log(combined.slice(0, 3000))

  return { ran: true, passed, failed, total, output: combined }
}

// ─── Score output shape ───────────────────────────────────────────────────────

interface ScoreJson {
  runId:        string
  scoredAt:     string
  compiles:     boolean
  tscErrors:    number
  testsPassed:  number
  testsFailed:  number
  testsTotal:   number
  testsRan:     boolean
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

  const projectDir  = path.join(resultsDir, 'project')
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

  const [tscResult, testResult] = await Promise.all([
    runTypeCheck(projectDir),
    benchTestsDir
      ? runTests(projectDir, benchTestsDir)
      : Promise.resolve({ ran: false, passed: 0, failed: 0, total: 0, output: '' }),
  ])

  const score: ScoreJson = {
    runId:       runJson.runId ?? path.basename(resultsDir),
    scoredAt:    new Date().toISOString(),
    compiles:    tscResult.errors === 0,
    tscErrors:   tscResult.errors,
    testsPassed: testResult.passed,
    testsFailed: testResult.failed,
    testsTotal:  testResult.total,
    testsRan:    testResult.ran,
    cost:        runJson.totalCostUsd ?? runJson.cost ?? 0,
    wallClockMs: runJson.wallClockMs ?? 0,
    tscOutput:   tscResult.output.slice(0, 5000) || undefined,
    testOutput:  testResult.output.slice(0, 5000) || undefined,
  }

  const scorePath = path.join(resultsDir, 'score.json')
  fs.writeFileSync(scorePath, JSON.stringify(score, null, 2))
  log(`\nScore written to ${scorePath}`)
  log(`compiles=${score.compiles} | tscErrors=${score.tscErrors} | tests=${score.testsPassed}/${score.testsTotal} | cost=$${score.cost.toFixed(4)}`)
}

main().catch(err => {
  console.error('\nFATAL:', err instanceof Error ? err.message : err)
  process.exit(1)
})
