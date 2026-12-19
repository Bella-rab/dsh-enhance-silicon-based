import { compactPartialBuffer, parsePartialOptimizerOutput } from '../host/prompt.js'
import { NS } from './locale.js'

const ROUTE = `api/${NS}/optimize`
export const DIRECTIONS = ['default', 'concise', 'detailed', 'structured']

const INITIAL = { open: false, status: 'idle', error: null, result: null, live: null, last: null, applied: null, direction: 'default' }

/**
 * Split one draft into its optional leading slash command and the body to optimize.
 * A typed `/word ...` prefix is split by pattern so the command word is never rewritten.
 */
export function parseDraft(input) {
  const draft = typeof input?.draft === 'string' ? input.draft : ''
  const trimmed = draft.trim()
  if (!trimmed) {
    return { draft, empty: true, commandOnly: false, body: '', prefix: undefined, bodyOffset: draft.length }
  }
  const match = /^(\/[A-Za-z][\w-]*)(?:\s+([\s\S]+))?$/.exec(trimmed)
  if (!match) {
    return { draft, empty: false, commandOnly: false, body: trimmed, prefix: undefined, bodyOffset: draft.indexOf(trimmed) }
  }
  const prefix = match[1]
  const rest = (match[2] ?? '').trim()
  if (!rest) {
    return { draft, empty: false, commandOnly: true, body: '', prefix, bodyOffset: draft.length }
  }
  const start = draft.indexOf(rest, prefix.length)
  return { draft, empty: false, commandOnly: false, body: rest, prefix, bodyOffset: start < 0 ? 0 : start }
}

/**
 * Decide whether the result panel should close because the message was sent.
 * Signals: a submit phase (sending/submitting), an emptied draft, the session starting to run, or the queue growing.
 * While loading, nothing closes the panel; cancelling is explicit (Esc).
 */
export function shouldAutoClose(input) {
  if (!input.open || input.status === 'loading') return false
  return (
    input.phase === 'sending' ||
    input.phase === 'submitting' ||
    !input.draft.trim() ||
    (!input.prevRunning && input.running) ||
    input.queued > input.prevQueued
  )
}

export function createOptimizerController(ctx, settings, t) {
  let state = INITIAL
  const listeners = new Set()
  let abort = null
  let liveRaw = ''
  let frozenAnalysis = ''
  let frozenOptimized = ''
  let liveTimer = null

  const clearLiveTimer = () => {
    if (liveTimer) {
      clearTimeout(liveTimer)
      liveTimer = null
    }
  }

  const set = patch => {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  async function optimize(input, sessionId, override = {}) {
    const values = settings.values()
    const direction = DIRECTIONS.includes(override.direction)
      ? override.direction
      : DIRECTIONS.includes(values.direction) ? values.direction : 'default'
    const parsed = parseDraft(input)
    if (parsed.empty || state.status === 'loading') return
    if (parsed.commandOnly) {
      set({
        open: true, status: 'error', error: t('errorCommandOnly'), live: null, result: null,
        last: { draft: parsed.draft, prefix: parsed.prefix, sessionId, body: '', direction },
        applied: null, direction,
      })
      return
    }
    abort?.abort()
    clearLiveTimer()
    liveRaw = ''
    frozenAnalysis = ''
    frozenOptimized = ''
    const controller = new AbortController()
    abort = controller
    const watchdogMs = Math.max(1000, ((Number(values.timeoutSeconds) || 120) + 5) * 1000)
    let clientTimedOut = false
    const watchdog = setTimeout(() => {
      clientTimedOut = true
      controller.abort()
    }, watchdogMs)
    const failTimeout = () => {
      clearLiveTimer()
      const seconds = Math.round(watchdogMs / 1000)
      set({ status: 'error', live: null, error: t('errorTimeout', { seconds }) })
    }
    const startedAt = Date.now()
    set({
      open: true, status: 'loading', error: null, result: null, live: { analysis: '', optimized: '' },
      last: { draft: parsed.draft, prefix: parsed.prefix, body: parsed.body, sessionId, direction },
      applied: null, direction,
    })
    try {
      let selection
      try {
        const directoryState = await ctx.modelDirectories.directoryFor(sessionId).load()
        const current = directoryState?.current
        if (current?.provider && current.model) {
          selection = { provider: current.provider, model: current.model }
        } else {
          console.warn(`[${NS}] 会话没有可用的模型选择,改用 Host 回退:`, directoryState?.error ?? current)
        }
      } catch (cause) {
        console.warn(`[${NS}] 会话模型查询失败,改用 Host 回退:`, cause)
      }
      const resp = await fetch(ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: parsed.body,
          sessionId,
          provider: selection?.provider,
          model: selection?.model,
          direction,
        }),
        signal: controller.signal,
      })
      if (!resp.ok || !(resp.headers.get('content-type') ?? '').includes('text/event-stream')) {
        const data = await resp.json().catch(() => null)
        if (!controller.signal.aborted) {
          set({ status: 'error', live: null, error: String(data?.error ?? `请求失败(HTTP ${resp.status})`) })
        }
        return
      }
      const reader = resp.body?.getReader()
      if (!reader) throw new Error('当前环境不支持流式响应')
      const decoder = new TextDecoder()
      let buffer = ''
      let terminal = false
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let sep
        while ((sep = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, sep)
          buffer = buffer.slice(sep + 2)
          const line = frame.split('\n').find(l => l.startsWith('data:'))
          if (!line) continue
          let event
          try {
            event = JSON.parse(line.slice(5).trim())
          } catch {
            console.warn(`[${NS}] 跳过无法解析的 SSE 帧:`, line.slice(0, 120))
            continue
          }
          if (event.type === 'delta') {
            liveRaw += String(event.text ?? '')
            if (!liveTimer) {
              liveTimer = setTimeout(() => {
                liveTimer = null
                if (state.status === 'loading' && abort === controller) {
                  const compacted = compactPartialBuffer(liveRaw)
                  if (compacted.compacted !== null) {
                    if (compacted.analysis) frozenAnalysis = compacted.analysis
                    if (compacted.optimized) frozenOptimized = compacted.optimized
                    liveRaw = compacted.compacted
                  }
                  const partial = parsePartialOptimizerOutput(liveRaw)
                  const live = { analysis: partial.analysis || frozenAnalysis, optimized: partial.optimized || frozenOptimized }
                  // Fast mode tolerates models that skip the markers: preview the raw stream until a marker forms.
                  if (values.mode === 'fast' && !live.analysis && !live.optimized && liveRaw.trim() && !liveRaw.includes('<<<')) {
                    live.optimized = liveRaw.trim()
                  }
                  set({ live })
                }
              }, 50)
            }
          } else if (event.type === 'done') {
            terminal = true
            clearLiveTimer()
            set({
              status: 'done',
              live: null,
              result: {
                analysis: String(event.analysis ?? ''),
                optimized: String(event.optimized ?? ''),
                wellFormed: event.wellFormed !== false,
                truncated: event.truncated === true,
                provider: String(event.provider ?? ''),
                model: String(event.model ?? ''),
                fallbackUsed: event.fallbackUsed === true,
                durationMs: Date.now() - startedAt,
              },
            })
          } else if (event.type === 'error') {
            terminal = true
            clearLiveTimer()
            set({ status: 'error', live: null, error: String(event.error ?? '未知错误') })
          }
        }
      }
      if (!terminal) {
        if (!controller.signal.aborted) {
          clearLiveTimer()
          set({ status: 'error', live: null, error: '连接中断:响应流提前结束' })
        } else if (clientTimedOut && abort === controller) {
          failTimeout()
        }
      }
    } catch (cause) {
      if (controller.signal.aborted) {
        if (clientTimedOut && abort === controller) failTimeout()
        return
      }
      set({ status: 'error', live: null, error: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      clearTimeout(watchdog)
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => state,
    optimize,
    retry() {
      if (state.last) void optimize({ draft: state.last.draft }, state.last.sessionId, { direction: state.direction })
    },
    changeDirection(direction) {
      if (!DIRECTIONS.includes(direction) || state.status === 'loading' || direction === state.direction) return
      if (!state.last) {
        set({ direction })
        return
      }
      void optimize({ draft: state.last.draft }, state.last.sessionId, { direction })
    },
    markApplied(applied) {
      set({ applied })
    },
    clearApplied() {
      if (state.applied) set({ applied: null })
    },
    close() {
      abort?.abort()
      abort = null
      clearLiveTimer()
      set({ ...INITIAL })
    },
    cancel() {
      if (state.status !== 'loading') return
      abort?.abort()
      abort = null
      clearLiveTimer()
      set({ status: 'cancelled' })
    },
  }
}