import Anthropic from '@anthropic-ai/sdk'
import type {
  AlignmentMessage,
  Provider,
  ThinkingOutput,
} from '@/types'
import { thinkingOutputSchema } from '@/types'
import { dbg } from '@/lib/debug'
import { alignmentOutputSchema } from '@/lib/schemas'
import type { StreamUsage } from './base'
import {
  ALIGNMENT_SYSTEM_PROMPT,
  THINKING_SYSTEM_PROMPT,
  BaseAdapter,
  buildAlignmentPrompt,
  buildThinkingConversionPrompt,
  buildThinkingPrompt,
  isUnparseableThinkingOutput,
  parseJSON,
  parseThinkingOutput,
  parseWithRepair,
  withRetry,
} from './base'
import { anthropicSamplingParams } from './sampling'

function wrapErr(err: unknown, phase: string, modelId: string): Error {
  if (err instanceof Anthropic.APIError) {
    const hint = err.status === 404
      ? ` — model "${modelId}" not found. Check model ID in project settings.`
      : err.status === 401
      ? ` — invalid Anthropic API key. Re-connect in Settings.`
      : err.status === 429
      ? ` — rate limit hit. Wait a moment then try again.`
      : ''
    return new Error(`Anthropic ${phase} failed (HTTP ${err.status}): ${err.message}${hint}`)
  }
  return new Error(`Anthropic ${phase} error: ${err instanceof Error ? err.message : String(err)}`)
}

export class ClaudeAdapter extends BaseAdapter {
  private readonly client: Anthropic

  constructor(
    private readonly modelId: string,
    apiKey: string,
  ) {
    super()
    this.client = new Anthropic({ apiKey })
  }

  getProvider(): Provider { return 'anthropic' }
  getModelId(): string    { return this.modelId }

  // ─── Phase 1: Thinking ──────────────────────────────────────────────────────

  async think(taskDescription: string, contextText?: string): Promise<ThinkingOutput> {
    const prompt = buildThinkingPrompt(taskDescription, contextText)
    try {
      const res = await this.client.messages.create({
        model:      this.modelId,
        ...anthropicSamplingParams(),
        max_tokens: 8192,
        system:     THINKING_SYSTEM_PROMPT,
        messages:   [{ role: 'user', content: prompt }],
      })
      const block  = res.content[0]
      const text   = block?.type === 'text' ? block.text : ''
      if (!text.trim()) throw new Error('empty response from model — retrying')
      const tokens = res.usage.input_tokens + res.usage.output_tokens
      this.emitUsage(this.usageFromMessage(res.usage), 'think')

      // If parseJSON returns null (no JSON found at all), try one repair call
      // before falling through to the prose-conversion path.
      if (!parseJSON<unknown>(text, 'think')) {
        try {
          const repaired = await parseWithRepair(
            text, thinkingOutputSchema,
            (err) => this.completeNonStreaming(THINKING_SYSTEM_PROMPT,
              `Your previous response could not be parsed as JSON. Error: ${err}\nTask: ${taskDescription.slice(0, 300)}\n\nRespond with ONLY the required JSON — no markdown fences, no prose.`,
              'think:repair'),
            'think',
            (reason) => dbg.phase1('json-repair', { reason, model: this.modelId }),
          )
          return { ...repaired, provider: 'anthropic', model_id: this.modelId, tokens_used: tokens }
        } catch {
          return await this.convertFreeFormToThinkingJson(text, taskDescription, tokens)
        }
      }

      const output = parseThinkingOutput(text, 'anthropic', this.modelId, tokens)
      if (isUnparseableThinkingOutput(output)) {
        return await this.convertFreeFormToThinkingJson(text, taskDescription, tokens)
      }
      return output
    } catch (err) {
      throw wrapErr(err, 'think', this.modelId)
    }
  }

  private async convertFreeFormToThinkingJson(
    freeFormText: string,
    taskDescription: string,
    prevTokens: number,
  ): Promise<ThinkingOutput> {
    try {
      const conversionPrompt = buildThinkingConversionPrompt(freeFormText, taskDescription)
      const res = await this.client.messages.create({
        model:      this.modelId,
        ...anthropicSamplingParams(),
        max_tokens: 2048,
        messages:   [{ role: 'user', content: conversionPrompt }],
      })
      const block  = res.content[0]
      const text   = block?.type === 'text' ? block.text : ''
      const tokens = prevTokens + res.usage.input_tokens + res.usage.output_tokens
      this.emitUsage(this.usageFromMessage(res.usage), 'think')
      const converted = parseThinkingOutput(text, 'anthropic', this.modelId, tokens)
      // If conversion also failed, return a clean fallback — never put raw code in the UI
      if (isUnparseableThinkingOutput(converted)) {
        return this.cleanFallback(taskDescription, tokens, 'anthropic')
      }
      return converted
    } catch {
      return this.cleanFallback(taskDescription, prevTokens, 'anthropic')
    }
  }

  private cleanFallback(taskDescription: string, tokens: number, provider: Provider): ThinkingOutput {
    return {
      understood_as: taskDescription.length > 0
        ? taskDescription.slice(0, 160)
        : 'Task analysis complete',
      assumptions: [],
      questions: [],
      recommended_approach: 'Approach determined during code generation.',
      risks: [],
      provider,
      model_id: this.modelId,
      tokens_used: tokens,
    }
  }

  // ─── Phase 1.5: Alignment ───────────────────────────────────────────────────

  async chat(taskDescription: string, otherThinking: ThinkingOutput, myThinking: ThinkingOutput, round: 1 | 2): Promise<AlignmentMessage> {
    const prompt = buildAlignmentPrompt(round, taskDescription, myThinking, otherThinking, undefined, undefined)
    try {
      const text = await this.completeNonStreaming(ALIGNMENT_SYSTEM_PROMPT, prompt, 'chat')
      if (!text.trim()) throw new Error('empty response from model — retrying')
      const validated = await parseWithRepair(
        text, alignmentOutputSchema,
        (err) => this.completeNonStreaming(ALIGNMENT_SYSTEM_PROMPT,
          `Your previous response could not be parsed. Error: ${err}\nOriginal request:\n${prompt.slice(0, 500)}\n\nRespond with ONLY the corrected JSON — no markdown fences, no prose.`,
          'chat:repair'),
        'chat',
        (reason) => dbg.align('json-repair', { reason, model: this.modelId }),
      )
      return this.makeAlignmentMessage(round, 'reviewer', validated as Record<string, unknown>)
    } catch (err) {
      throw wrapErr(err, 'chat', this.modelId)
    }
  }

  // ─── Provider primitives ────────────────────────────────────────────────────

  // Normalize Anthropic usage (input_tokens = uncached only) into TOTAL-input
  // StreamUsage so the uncached = tokensIn - cacheRead - cacheWrite formula holds.
  private usageFromMessage(u: {
    input_tokens: number
    output_tokens: number
    cache_read_input_tokens?: number | null
    cache_creation_input_tokens?: number | null
  }): StreamUsage {
    const cacheReadTokens  = u.cache_read_input_tokens     ?? 0
    const cacheWriteTokens = u.cache_creation_input_tokens ?? 0
    return {
      tokensIn:  u.input_tokens + cacheReadTokens + cacheWriteTokens,
      tokensOut: u.output_tokens,
      cacheReadTokens,
      cacheWriteTokens,
    }
  }

  protected async completeRaw(systemPrompt: string, userMsg: string): Promise<{ text: string; usage: StreamUsage }> {
    try {
      return await withRetry(async () => {
        const res = await this.client.messages.create({
          model:      this.modelId,
          ...anthropicSamplingParams(),
          max_tokens: 8192,
          // Cache the system prompt — same prompt used repeatedly for review/spec calls.
          system:     [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
          messages:   [{ role: 'user', content: userMsg }],
        })
        const block = res.content[0]
        return { text: block?.type === 'text' ? block.text : '', usage: this.usageFromMessage(res.usage) }
      }, this.retryEmitter)
    } catch (err) {
      throw wrapErr(err, 'completeNonStreaming', this.modelId)
    }
  }

  // streamRaw() is a one-shot primitive — retry is handled at the generate()/applyPatch()/
  // fixFile() level in BaseAdapter so the token accumulator can be reset on each attempt.
  protected async streamRaw(systemPrompt: string, userMsg: string, onToken: (token: string) => void): Promise<StreamUsage> {
    try {
      let tokensIn         = 0
      let tokensOut        = 0
      let cacheReadTokens  = 0
      let cacheWriteTokens = 0

      const s = this.client.messages.stream({
        model:      this.modelId,
        ...anthropicSamplingParams(),
        max_tokens: 32768,
        // Cache the generation system prompt — it's identical for every file in the session.
        system:     [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
        messages:   [{ role: 'user', content: userMsg }],
      })
      for await (const event of s) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          onToken(event.delta.text)
        }
        if (event.type === 'message_start') {
          const u = event.message.usage
          cacheReadTokens  = u.cache_read_input_tokens    ?? 0
          cacheWriteTokens = u.cache_creation_input_tokens ?? 0
          // Anthropic's input_tokens = uncached only; normalize to TOTAL so the
          // subtraction formula in recordUsage/computeCostUsd works for all providers.
          tokensIn = u.input_tokens + cacheReadTokens + cacheWriteTokens
        }
        if (event.type === 'message_delta') {
          tokensOut = event.usage.output_tokens
        }
      }
      return { tokensIn, tokensOut, cacheReadTokens, cacheWriteTokens }
    } catch (err) {
      throw wrapErr(err, 'stream', this.modelId)
    }
  }
}
