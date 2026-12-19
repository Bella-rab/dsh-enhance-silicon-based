import {
  DIRECTIONS, buildSystemPrompt, buildUserPayload, createThinkFilter, estimateTokens, parseOptimizerOutput,
  protectDraft, restoreProtected,
} from './prompt.js'

const NS = 'prompt-optimizer-silicon-based'
const MAX_CONCURRENT_OPTIMIZES = 3
const MAX_BODY_BYTES = 256 * 1024
const SSE_HEARTBEAT_MS = 15_000
// Providers such as opencode require a session header; use a synthetic id when the caller sends none.
const ONESHOT_SESSION_ID = 'prompt-optimizer-one-shot'

const NO_ROUTE_MESSAGE = '未找到可用模型。请先在「设置 → 模型」中配置提供方,或在「更好的 DSH 配置 → 提示词优化」中固定模型。'

function json(status, body) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function asOptionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

async function readBody(request) {
  let raw
  try {
    raw = await request.text()
  } catch {
    return { error: json(400, { ok: false, error: '请求体不是合法的 JSON 对象' }) }
  }
  if (!raw.trim()) return { value: {} }
  // The shared /api carrier buffers up to 300 MB; keep this route's own body bounded.
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return { error: json(413, { ok: false, error: '请求体超过 256KB 上限' }) }
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { error: json(400, { ok: false, error: '请求体不是合法的 JSON 对象' }) }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { error: json(400, { ok: false, error: '请求体必须是 JSON 对象' }) }
  }
  return { value: parsed }
}

// Streaming chunk folding. A finish with error/aborted throws; max-tokens marks truncation.
async function collectText(stream, onDelta) {
  let deltas = ''
  const blocks = new Map()
  let truncated = false
  for await (const chunk of stream) {
    switch (chunk.type) {
      case 'text-delta':
        deltas += chunk.text
        onDelta?.(chunk.text)
        break
      case 'block-end':
        if (chunk.block?.type === 'text') blocks.set(chunk.index, chunk.block.text)
        break
      case 'finish': {
        const reason = chunk.reason
        if (reason.kind === 'error' || reason.kind === 'aborted') {
          throw new Error(`模型调用失败(${reason.failure?.code ?? 'UNKNOWN'}): ${reason.failure?.message ?? reason.kind}`)
        }
        if (reason.kind === 'tool-calls') {
          throw new Error('模型意外请求工具调用(优化调用不提供工具),请检查模型路由配置')
        }
        if (reason.kind === 'max-tokens') truncated = true
        break
      }
      default:
        break
    }
  }
  const text = deltas || [...blocks.entries()].sort(([a], [b]) => a - b).map(([, t]) => t).join('')
  return { text, truncated }
}

// Request selection → host default model → first registered provider.
async function resolveRoute(ctx, bodyProvider, bodyModel) {
  let provider = asOptionalString(bodyProvider)
  let model = asOptionalString(bodyModel)
  if (!provider && !model) {
    const defaults = ctx.get('agentDefaultModel')
    const selected = defaults?.currentSelection?.()
    if (selected?.provider && selected.model) return { provider: selected.provider, model: selected.model }
  }
  if (!provider || !model) {
    const llm = ctx.llm
    const first = llm.listProviders()[0]
    if (!provider && first) provider = first.id
    if (provider && !model) {
      try {
        model = (await llm.listModels(provider))[0]?.id
      } catch {
        // A catalog failure does not prove the route unusable; fall through to the explicit error.
      }
    }
  }
  return provider && model ? { provider, model } : undefined
}

export function createRoutes(ctx, settings) {
  let inFlight = 0

  async function handleOptimize(request) {
    const parsedBody = await readBody(request)
    if (parsedBody.error) return parsedBody.error
    const body = parsedBody.value
    const text = asOptionalString(body.text)
    if (!text) return json(400, { ok: false, error: '提示词内容为空' })
    if (inFlight >= MAX_CONCURRENT_OPTIMIZES) {
      return json(429, { ok: false, error: `同时进行的优化已达上限(${MAX_CONCURRENT_OPTIMIZES} 个),请稍后再试。` })
    }
    inFlight += 1
    let handedOff = false
    try {
      const cfg = settings()
      const language = cfg.language === 'en' ? 'en' : 'zh'
      const mode = cfg.mode === 'fast' ? 'fast' : 'full'
      const direction = DIRECTIONS.includes(body.direction)
        ? body.direction
        : DIRECTIONS.includes(cfg.direction) ? cfg.direction : 'default'
      const route = await resolveRoute(ctx, body.provider, body.model)
      if (!route) return json(409, { ok: false, error: NO_ROUTE_MESSAGE })

      const sessionId = asOptionalString(body.sessionId) ?? ONESHOT_SESSION_ID
      const protectedDraft = protectDraft(text, body.references)
      const payloadText = buildUserPayload(protectedDraft.text, language)
      const system = buildSystemPrompt(language, mode, direction)
      const maxTokens = cfg.autoMaxTokens === false
        ? cfg.maxTokens
        : Math.min(32768, Math.max(cfg.maxTokens, Math.ceil(estimateTokens(text) * (mode === 'fast' ? 1.5 : 2))))
      const timeoutSec = Number(cfg.timeoutSeconds) > 0 ? Number(cfg.timeoutSeconds) : 120
      const temperature = Number.isFinite(cfg.temperature) ? cfg.temperature : 0.2

      const encoder = new TextEncoder()
      const abort = new AbortController()
      const onAbort = () => abort.abort()
      if (request.signal.aborted) abort.abort()
      else request.signal.addEventListener('abort', onAbort, { once: true })

      const stream = new ReadableStream({
        async start(streamController) {
          let closed = false
          const enqueue = chunk => {
            if (closed) return
            try {
              streamController.enqueue(encoder.encode(chunk))
            } catch {
              closed = true
            }
          }
          const send = event => enqueue(`data: ${JSON.stringify(event)}\n\n`)
          // Comment frames keep reverse proxies from closing an idle connection; the client parser only reads `data:` lines.
          const heartbeat = setInterval(() => {
            if (!abort.signal.aborted) enqueue(': ping\n\n')
          }, SSE_HEARTBEAT_MS)
          let timedOut = false
          const timer = setTimeout(() => {
            timedOut = true
            abort.abort()
          }, timeoutSec * 1000)
          try {
            let raw = null
            let lastError = null
            try {
              const options = {
                provider: route.provider,
                model: route.model,
                system,
                messages: [{ role: 'user', content: [{ type: 'text', text: payloadText }] }],
                maxTokens,
                temperature,
                signal: abort.signal,
                sessionId,
              }
              const thinkFilter = createThinkFilter()
              raw = await collectText(ctx.llm.stream(options), delta => {
                const clean = thinkFilter.push(delta)
                if (clean) send({ type: 'delta', text: clean })
              })
              const thinkTail = thinkFilter.flush()
              if (thinkTail) send({ type: 'delta', text: thinkTail })
            } catch (error) {
              lastError = error
            }
            if (raw) {
              const parsed = parseOptimizerOutput(raw.text, mode)
              const restored = parsed.optimized ? restoreProtected(parsed.optimized, protectedDraft.items) : { text: '', references: [], corrected: false }
              send({
                type: 'done',
                analysis: parsed.analysis,
                optimized: restored.text,
                wellFormed: parsed.wellFormed,
                truncated: raw.truncated,
                provider: route.provider,
                model: route.model,
                references: restored.references,
                protectedLost: restored.corrected,
              })
            } else if (timedOut) {
              send({
                type: 'error',
                error: `优化超时:${timeoutSec} 秒内未生成完毕。可在「更好的 DSH 配置 → 提示词优化」中调高「超时时间」。`,
              })
            } else if (!abort.signal.aborted && lastError) {
              const message = lastError instanceof Error ? lastError.message : String(lastError)
              console.error(`[${NS}] optimize failed:`, lastError)
              send({ type: 'error', error: message })
            }
          } catch (error) {
            if (!abort.signal.aborted) {
              const message = error instanceof Error ? error.message : String(error)
              console.error(`[${NS}] optimize failed:`, error)
              send({ type: 'error', error: message })
            }
          } finally {
            clearTimeout(timer)
            clearInterval(heartbeat)
            request.signal.removeEventListener('abort', onAbort)
            closed = true
            inFlight -= 1
            try {
              streamController.close()
            } catch {
              // Already closed or cancelled.
            }
          }
        },
        cancel() {
          abort.abort()
          request.signal.removeEventListener('abort', onAbort)
        },
      })
      handedOff = true
      return new Response(stream, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          'x-accel-buffering': 'no',
        },
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[${NS}] optimize failed:`, error)
      return json(500, { ok: false, error: message })
    } finally {
      if (!handedOff) inFlight -= 1
    }
  }

  return {
    optimize: { path: `/api/${NS}/optimize`, methods: ['POST'], requestBody: 'buffered', fetch: handleOptimize },
  }
}