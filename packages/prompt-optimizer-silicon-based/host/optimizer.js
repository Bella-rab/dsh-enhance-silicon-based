export const NS = 'prompt-optimizer-silicon-based'
export const HEADER = 'x-dsh-prompt-optimizer'
export const MAX_INPUT_BYTES = 200 * 1024
const MAX_BODY_CHARS = 1024 * 1024

const SYSTEM_PROMPT = [
  '你是提示词优化助手。把用户提供的原始输入改写为一条更清晰、具体、可直接发送给 AI 助手的提示词。',
  '保留原意、语言、事实、约束和上下文。只补充让目标、范围或输出要求更明确所需的信息，不要编造背景、事实或新的要求。',
  '只输出优化后的提示词本身。不要执行原任务，不要回答原问题，不要添加解释、标题、引号或代码围栏。',
].join('\n')

const reasonsAllowed = /^[A-Z][A-Z0-9_]{0,63}$/

export class OptimizeError extends Error {
  constructor(code, reason) {
    super(code)
    this.code = code
    this.reason = reason
  }
}

function validRoutePart(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\0-\x1f]/.test(value)
}

export function readRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(key => !['text', 'provider', 'model'].includes(key))) {
    throw new OptimizeError('invalid')
  }
  const { text, provider, model } = body
  if (typeof text !== 'string' || !text.trim()) throw new OptimizeError('invalid')
  if (Buffer.byteLength(text, 'utf8') > MAX_INPUT_BYTES) throw new OptimizeError('too-large')
  if (!validRoutePart(provider) || !validRoutePart(model)) throw new OptimizeError('no-model')
  return { text, provider, model }
}

function providerError(error) {
  // FinishReason's error kind carries the provider code on `failure`.
  const code = error?.failure?.code
  return new OptimizeError('provider', typeof code === 'string' && reasonsAllowed.test(code) ? code : 'unknown')
}

export function createOptimizer(ctx) {
  return async function optimize(body, signal) {
    const { text, provider, model } = readRequest(body)
    const parts = []
    let deltas = ''
    let finish
    let toolCall = false
    try {
      for await (const chunk of ctx.llm.stream({
        provider,
        model,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: [{ type: 'text', text }] }],
        signal,
      })) {
        if (chunk.type === 'text-delta') deltas += chunk.text
        else if (chunk.type === 'block-end') {
          if (chunk.block?.type === 'text') parts.push(chunk.block.text)
          else if (chunk.block?.type === 'tool-call') toolCall = true
        } else if (chunk.type === 'finish') finish = chunk.reason
      }
    } catch {
      if (signal?.aborted) throw new OptimizeError('aborted')
      throw new OptimizeError('failed')
    }
    if (signal?.aborted) throw new OptimizeError('aborted')
    if (!finish) throw new OptimizeError('failed')
    if (finish.kind === 'aborted') throw new OptimizeError('aborted')
    if (finish.kind === 'error') throw providerError(finish)
    if (finish.kind === 'max-tokens') throw new OptimizeError('incomplete')
    if (finish.kind !== 'stop' || toolCall) throw new OptimizeError('failed')
    const optimized = (parts.length ? parts.join('') : deltas).replace(/^\uFEFF/, '').trim()
    if (!optimized) throw new OptimizeError('empty')
    return { text: optimized }
  }
}

export function route(run) {
  const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
  return {
    path: `/api/${NS}`, methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      try {
        if (request.method !== 'POST' || request.headers.get(HEADER) !== '1'
          || request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          return json(400, { ok: false, code: 'invalid' })
        }
        const raw = await request.text()
        if (raw.length > MAX_BODY_CHARS) return json(413, { ok: false, code: 'too-large' })
        let body
        try { body = JSON.parse(raw) } catch { return json(400, { ok: false, code: 'invalid' }) }
        return json(200, { ok: true, ...await run(body, request.signal) })
      } catch (error) {
        const code = ['invalid', 'too-large', 'no-model', 'provider', 'aborted', 'incomplete', 'empty', 'failed'].includes(error?.code)
          ? error.code : 'failed'
        const status = code === 'invalid' ? 400 : code === 'too-large' ? 413
          : code === 'aborted' ? 499 : ['provider', 'failed'].includes(code) ? 502 : 409
        return json(status, { ok: false, code, ...(code === 'provider' ? { reason: error.reason } : {}) })
      }
    },
  }
}
