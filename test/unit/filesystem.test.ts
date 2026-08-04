import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs   from 'fs'
import path from 'path'
import os   from 'os'
import { writeOutput, readOutputFile, listOutputFiles } from '@/lib/memory/filesystem'

// ─── filesystem helpers ───────────────────────────────────────────────────────
//
// Tests for writeOutput (nested path support), readOutputFile (path traversal
// protection), and listOutputFiles (recursive listing).
//
// Uses a temp directory as DATA_DIR to avoid touching real project data.

// Override DATA_DIR env var before module load — filesystem reads it at call time
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'crucible-test-'))
process.env.DATA_DIR = TEST_DATA_DIR
const PROJECT_ID = 'test-project'

function projectOutputDir() {
  return path.join(TEST_DATA_DIR, 'projects', PROJECT_ID, 'output')
}

afterEach(() => {
  // Clean the output dir between tests — not the whole temp dir
  const outDir = projectOutputDir()
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true })
  }
})

// Cleanup the whole temp dir at the end of the suite
afterEach(() => { /* per-test cleanup above */ })
// Final cleanup handled by OS (mkdtemp) — but also:
process.on('exit', () => { try { fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true }) } catch { /* ignore */ } })

// ─── writeOutput ──────────────────────────────────────────────────────────────

describe('writeOutput', () => {

  it('writes a flat filename to the output directory', () => {
    // GIVEN: a flat filename and content
    const filename = 'output.txt'
    const content  = 'hello world'

    // WHEN: writing the output
    writeOutput(PROJECT_ID, filename, content)

    // THEN: file exists at the expected path
    const expected = path.join(projectOutputDir(), filename)
    expect(fs.existsSync(expected)).toBe(true)
    expect(fs.readFileSync(expected, 'utf8')).toBe(content)
  })

  it('creates intermediate directories for nested paths', () => {
    // GIVEN: a nested file path
    const filename = 'src/app/page.tsx'
    const content  = 'export default function Page() {}'

    // WHEN: writing the output
    writeOutput(PROJECT_ID, filename, content)

    // THEN: intermediate dirs created and file exists
    const expected = path.join(projectOutputDir(), 'src', 'app', 'page.tsx')
    expect(fs.existsSync(expected)).toBe(true)
    expect(fs.readFileSync(expected, 'utf8')).toBe(content)
  })

  it('overwrites an existing file', () => {
    // GIVEN: an existing file
    writeOutput(PROJECT_ID, 'output.txt', 'original')

    // WHEN: writing again with new content
    writeOutput(PROJECT_ID, 'output.txt', 'updated')

    // THEN: content is updated
    const actual = fs.readFileSync(path.join(projectOutputDir(), 'output.txt'), 'utf8')
    expect(actual).toBe('updated')
  })
})

// ─── readOutputFile ───────────────────────────────────────────────────────────

describe('readOutputFile', () => {

  it('reads an existing flat file', () => {
    // GIVEN: a file on disk
    writeOutput(PROJECT_ID, 'result.txt', 'the content')

    // WHEN: reading it
    const content = readOutputFile(PROJECT_ID, 'result.txt')

    // THEN: correct content returned
    expect(content).toBe('the content')
  })

  it('reads an existing nested file', () => {
    // GIVEN: a nested file on disk
    writeOutput(PROJECT_ID, 'src/lib/utils.ts', 'export const noop = () => {};')

    // WHEN: reading it with the nested path
    const content = readOutputFile(PROJECT_ID, 'src/lib/utils.ts')

    // THEN: correct content returned
    expect(content).toContain('noop')
  })

  it('throws when the file does not exist', () => {
    // GIVEN: no file at this path
    // WHEN / THEN: throws a descriptive error
    expect(() => readOutputFile(PROJECT_ID, 'nonexistent.txt')).toThrow('Output file not found')
  })

  // ── Path traversal protection (regression for the bug fixed in code-review) ─

  it('rejects path traversal via ../ to escape output directory', () => {
    // GIVEN: a traversal filename using parent directory escape
    const traversal = '../secrets.txt'

    // WHEN / THEN: throws Invalid filename (not allowed to escape outDir)
    expect(() => readOutputFile(PROJECT_ID, traversal)).toThrow('Invalid filename')
  })

  it('rejects path traversal via directory prefix collision (the startsWith bug)', () => {
    // GIVEN: filename that resolves to a sibling directory
    // If outDir = '.../output' and filename = '../output2/evil',
    // resolved = '.../output2/evil' — startsWith('.../output') = TRUE (the bug).
    // Our fixed check adds path.sep to prevent this.
    const traversal = '../output2/evil.txt'

    // WHEN / THEN: our fixed check catches this
    expect(() => readOutputFile(PROJECT_ID, traversal)).toThrow('Invalid filename')
  })

  it('rejects absolute path filenames', () => {
    // GIVEN: an absolute path (attacker trying to read /etc/passwd)
    const absolute = '/etc/passwd'

    // WHEN / THEN: throws Invalid filename
    expect(() => readOutputFile(PROJECT_ID, absolute)).toThrow('Invalid filename')
  })
})

// ─── listOutputFiles ──────────────────────────────────────────────────────────

describe('listOutputFiles', () => {

  it('returns empty array when output directory does not exist', () => {
    // GIVEN: no output directory for this project
    // WHEN: listing files
    const files = listOutputFiles(PROJECT_ID)

    // THEN: empty array, no error
    expect(files).toEqual([])
  })

  it('lists a single flat file', () => {
    // GIVEN: one file on disk
    writeOutput(PROJECT_ID, 'output.txt', 'content')

    // WHEN: listing files
    const files = listOutputFiles(PROJECT_ID)

    // THEN: exactly one entry with the flat filename
    expect(files).toHaveLength(1)
    expect(files[0]).toBe('output.txt')
  })

  it('lists nested files with their relative paths', () => {
    // GIVEN: files in nested directories
    writeOutput(PROJECT_ID, 'src/app/page.tsx',    'page')
    writeOutput(PROJECT_ID, 'src/lib/utils.ts',    'utils')
    writeOutput(PROJECT_ID, 'src/components/Card.tsx', 'card')

    // WHEN: listing files
    const files = listOutputFiles(PROJECT_ID)

    // THEN: all three files returned with relative paths (using forward slashes from path.relative)
    expect(files).toHaveLength(3)
    expect(files).toContain('src/app/page.tsx')
    expect(files).toContain('src/lib/utils.ts')
    expect(files).toContain('src/components/Card.tsx')
  })

  it('recurses into multiple levels of nesting', () => {
    // GIVEN: files nested 3 levels deep
    writeOutput(PROJECT_ID, 'a/b/c/deep.ts', 'deep')

    // WHEN: listing files
    const files = listOutputFiles(PROJECT_ID)

    // THEN: deep file is included
    expect(files).toContain('a/b/c/deep.ts')
  })
})
