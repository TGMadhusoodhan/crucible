/**
 * Central sampling configuration.
 *
 * Normal app usage: nothing changes unless the env vars are set. Defaults are
 * left undefined so provider behaviour is unaltered for regular users.
 *
 * Benchmark usage: set CRUCIBLE_TEMPERATURE and CRUCIBLE_SEED per run. The
 * harness records describeSampling() in run.json so every result is traceable
 * to the exact sampling config that produced it.
 */

export interface SamplingConfig {
  temperature?: number
  seed?:        number
}

function readEnvNumber(name: string): number | undefined {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n)) {
    throw new Error(`${name} must be a finite number, got "${raw}"`)
  }
  return n
}

let cached: SamplingConfig | null = null

export function getSamplingConfig(): SamplingConfig {
  if (cached) return cached
  const temperature = readEnvNumber('CRUCIBLE_TEMPERATURE')
  const seed        = readEnvNumber('CRUCIBLE_SEED')

  if (temperature !== undefined && (temperature < 0 || temperature > 2)) {
    throw new Error(`CRUCIBLE_TEMPERATURE must be in [0, 2], got ${temperature}`)
  }
  cached = { temperature, seed }
  return cached
}

/** Test hook: clears the memoized config so env changes take effect. */
export function resetSamplingConfig(): void { cached = null }

/**
 * Spread into an OpenAI-compatible chat.completions.create body.
 * Omits keys entirely when unset so provider defaults are preserved.
 */
export function openAISamplingParams(): { temperature?: number; seed?: number } {
  const { temperature, seed } = getSamplingConfig()
  return {
    ...(temperature !== undefined && { temperature }),
    ...(seed        !== undefined && { seed }),
  }
}

/**
 * Spread into an Anthropic messages.create body.
 * The Anthropic API has no seed parameter, so only temperature is forwarded.
 * The seed is still recorded by describeSampling() for the run log, and callers
 * should treat Anthropic arms as sampled-with-repeats rather than seeded.
 */
export function anthropicSamplingParams(): { temperature?: number } {
  const { temperature } = getSamplingConfig()
  return { ...(temperature !== undefined && { temperature }) }
}

/** Serializable description for run.json. */
export function describeSampling(): {
  temperature: number | null
  seed:        number | null
  seedHonored: boolean
} {
  const { temperature, seed } = getSamplingConfig()
  return {
    temperature: temperature ?? null,
    seed:        seed        ?? null,
    seedHonored: seed !== undefined,
  }
}
