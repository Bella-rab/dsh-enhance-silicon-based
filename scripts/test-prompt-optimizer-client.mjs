import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createOptimizerController, parseDraft, shouldAutoClose,
} from '../packages/prompt-optimizer-silicon-based/src/controller.js'
import {
  CHOICE_FIELDS, DEFAULTS, createSettings, normalizeSettings, registerSiliconSettings,
} from '../packages/prompt-optimizer-silicon-based/src/settings.js'
import { NS, dictionaries } from '../packages/prompt-optimizer-silicon-based/src/locale.js'

const encoder = new TextEncoder()
const frame = event => `data: ${JSON.stringify(event)}\n\n`

function translate(language = 'zh') {
  return (key, params) => {
    const template = dictionaries[language][key] ?? key
    return params ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)) : template
  }
}

async function until(condition, timeoutMs = 2000) {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition timed out')
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

function sseResponse(frames) {
  const stream = new ReadableStream({
    start(controller) {
      for (const item of frames) controller.enqueue(encoder.encode(typeof item === 'string' ? item : frame(item)))
      controller.close()
    },
  })
  return { ok: true, status: 200, headers: { get: name => (name === 'content-type' ? 'text/event-stream; charset=utf-8' : null) }, body: stream }
}

function jsonResponse(status, body) {
  return { ok: false, status, headers: { get: () => 'application/json' }, json: async () => body }
}

function controllerFixture(t, { settings: overrides = {}, fetchImpl, selection = { provider: 'p-session', model: 'm-session' } } = {}) {
  const requests = []
  const values = { ...DEFAULTS, ...overrides }
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (route, init) => {
    const body = JSON.parse(init.body)
    requests.push({ route, init, body })
    if (fetchImpl) return fetchImpl(requests.length - 1, body, init)
    return sseResponse([
      { type: 'delta', text: '<<<OPTIMIZED>>>\n优化稿\n' },
      { type: 'done', analysis: '', optimized: '优化稿', wellFormed: true, truncated: false, provider: 'p1', model: 'm1' },
    ])
  }
  t.after(() => { globalThis.fetch = originalFetch })
  const ctx = {
    modelDirectories: { directoryFor: () => ({ load: async () => ({ current: selection }) }) },
  }
  const controller = createOptimizerController(ctx, { values: () => values }, translate())
  return { controller, requests, values }
}

test('parseDraft 拆分斜杠命令与正文并保留偏移，命令无正文时标记 commandOnly', () => {
  assert.deepEqual(parseDraft({ draft: '  帮我写个请假条  ' }), {
    draft: '  帮我写个请假条  ', empty: false, commandOnly: false, body: '帮我写个请假条',
    prefix: undefined, bodyOffset: 2,
  })
  const slash = parseDraft({ draft: '/goal 帮我写周报' })
  assert.equal(slash.prefix, '/goal')
  assert.equal(slash.body, '帮我写周报')
  assert.equal(slash.draft.slice(slash.bodyOffset), '帮我写周报')
  assert.equal(parseDraft({ draft: '/goal' }).commandOnly, true)
  assert.equal(parseDraft({ draft: '/goal   ' }).commandOnly, true)
  assert.equal(parseDraft({ draft: '' }).empty, true)
  assert.equal(parseDraft({}).empty, true)
  // A path-like draft is not a slash command.
  assert.equal(parseDraft({ draft: '/path/to/file fix it' }).prefix, undefined)
})

test('shouldAutoClose：加载中从不关闭，发送/清空/开始运行/入队增加才关闭', () => {
  const base = { open: true, status: 'done', draft: '有内容', phase: 'plain', prevRunning: false, running: false, prevQueued: 0, queued: 0 }
  assert.equal(shouldAutoClose(base), false)
  assert.equal(shouldAutoClose({ ...base, open: false }), false)
  assert.equal(shouldAutoClose({ ...base, status: 'loading', phase: 'sending' }), false)
  assert.equal(shouldAutoClose({ ...base, phase: 'sending' }), true)
  assert.equal(shouldAutoClose({ ...base, phase: 'submitting' }), true)
  assert.equal(shouldAutoClose({ ...base, draft: '  ' }), true)
  assert.equal(shouldAutoClose({ ...base, running: true }), true)
  assert.equal(shouldAutoClose({ ...base, prevRunning: true, running: true }), false)
  assert.equal(shouldAutoClose({ ...base, queued: 1 }), true)
  assert.equal(shouldAutoClose({ ...base, prevQueued: 1, queued: 1 }), false)
})

test('控制器流式优化：请求体携带会话模型，done 结果落地，错误后重试复用草稿', async t => {
  const f = controllerFixture(t)
  const { controller, requests } = f
  await controller.optimize({ draft: '帮我写个请假条' }, 's1')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].route, `api/${NS}/optimize`)
  assert.equal(requests[0].init.method, 'POST')
  assert.equal(requests[0].body.text, '帮我写个请假条')
  assert.equal(requests[0].body.sessionId, 's1')
  assert.equal(requests[0].body.provider, 'p-session')
  assert.equal(requests[0].body.model, 'm-session')
  assert.equal(requests[0].body.direction, 'default')
  assert.deepEqual(Object.keys(requests[0].body).sort(), ['direction', 'model', 'provider', 'sessionId', 'text'])
  const state = controller.getSnapshot()
  assert.equal(state.status, 'done')
  assert.equal(state.result.optimized, '优化稿')
  assert.equal(state.result.wellFormed, true)
  assert.equal(controller.getSnapshot(), state)

  globalThis.fetch = async (route, init) => {
    requests.push({ route, init, body: JSON.parse(init.body) })
    return jsonResponse(409, { ok: false, error: '未找到可用模型' })
  }
  await controller.optimize({ draft: '另一个草稿' }, 's1')
  assert.equal(controller.getSnapshot().status, 'error')
  assert.match(controller.getSnapshot().error, /未找到可用模型/)
  assert.equal(controller.getSnapshot().last.draft, '另一个草稿')
  const before = requests.length
  controller.retry()
  await until(() => controller.getSnapshot().status === 'error' && requests.length > before)
  assert.equal(requests.at(-1).body.text, '另一个草稿')

  // Command-only drafts error without calling the model.
  const calls = requests.length
  await controller.optimize({ draft: '/goal' }, 's1')
  assert.equal(controller.getSnapshot().status, 'error')
  assert.equal(controller.getSnapshot().error, translate()('errorCommandOnly'))
  assert.equal(requests.length, calls)
})

test('方向切换重新请求并覆盖默认方向', async t => {
  const f = controllerFixture(t, { settings: { direction: 'concise' } })
  await f.controller.optimize({ draft: '草稿' }, 's1')
  assert.equal(f.requests[0].body.direction, 'concise')
  assert.equal(f.controller.getSnapshot().direction, 'concise')
  f.controller.changeDirection('detailed')
  await until(() => f.requests.length === 2 && f.controller.getSnapshot().status === 'done')
  assert.equal(f.requests[1].body.direction, 'detailed')
  assert.equal(f.controller.getSnapshot().direction, 'detailed')
  const before = f.requests.length
  f.controller.changeDirection('detailed')
  assert.equal(f.requests.length, before)
  f.controller.close()
  assert.equal(f.controller.getSnapshot().direction, 'default')
})

test('控制器取消冻结已生成内容，关闭复位；斜杠命令替换时拼回前缀（文本级）', async t => {
  const f = controllerFixture(t)
  await f.controller.optimize({ draft: '/goal 帮我写周报' }, 's1')
  assert.equal(f.requests[0].body.text, '帮我写周报')
  assert.equal(f.requests[0].body.text.startsWith('/goal'), false)
  assert.equal(f.controller.getSnapshot().last.prefix, '/goal')
  f.controller.close()
  assert.deepEqual(f.controller.getSnapshot(), { open: false, status: 'idle', error: null, result: null, live: null, last: null, applied: null, direction: 'default' })

  const cancel = controllerFixture(t, {
    fetchImpl: () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(frame({ type: 'delta', text: '<<<OPTIMIZED>>>\n半截' })))
        },
      })
      return Promise.resolve({ ok: true, status: 200, headers: { get: name => (name === 'content-type' ? 'text/event-stream' : null) }, body: stream })
    },
  })
  const pending = cancel.controller.optimize({ draft: '草稿' }, 's1')
  await until(() => cancel.requests.length === 1)
  await until(() => cancel.controller.getSnapshot().live?.optimized === '半截')
  cancel.controller.cancel()
  assert.equal(cancel.controller.getSnapshot().status, 'cancelled')
  // The custom stream never closes by itself: close it through the fetch abort listener.
  assert.equal(cancel.requests[0].init.signal.aborted, true)
  cancel.controller.close()
  void pending
})

test('控制器客户端看门狗：Host 无响应时超时落错并中止请求', async t => {
  const f = controllerFixture(t, {
    fetchImpl: (index, body, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true })
    }),
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = f.controller.optimize({ draft: '草稿' }, 's1')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.requests.length, 1)
  t.mock.timers.tick(125_000)
  await pending
  const state = f.controller.getSnapshot()
  assert.equal(state.status, 'error')
  assert.ok(state.error.includes('请求超时(客户端 125 秒无响应'), state.error)
  assert.equal(f.requests[0].init.signal.aborted, true)
})

test('设置适配：菜单快照映射为字符串 id，写入还原为数字，失败时给出提示', async () => {
  let snapshot = { status: 'loading' }
  const listeners = new Set()
  const writes = []
  let acceptWrites = true
  const form = {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    async set(field, value) { writes.push([field, value]); return acceptWrites },
  }
  const update = next => { snapshot = next; for (const listener of listeners) listener() }
  let panel
  const ctx = {
    configForms: { get(id) { assert.equal(id, NS); return form } },
    locale: { bind: () => translate() },
    inject(deps, run) {
      assert.deepEqual(deps, ['siliconSettings'])
      run({
        effect: fn => fn(),
        siliconSettings: {
          registerGeneralSection(value) {
            panel = value
            return () => { panel = undefined }
          },
        },
      })
    },
  }
  const settings = createSettings(ctx)
  registerSiliconSettings(ctx, settings)
  assert.equal(panel.id, NS)
  assert.equal(panel.title(), dictionaries.zh.title)
  assert.equal(panel.form, form)
  assert.deepEqual(panel.switches.map(item => item.field), ['autoMaxTokens'])
  assert.deepEqual(panel.rows.map(row => row.field), ['direction', 'language', 'mode', 'maxTokens', 'timeoutSeconds', 'temperature'])
  assert.deepEqual(settings.values(), DEFAULTS)
  assert.equal(settings.menuSnapshot().maxTokens, '8192')
  assert.equal(settings.menuSnapshot().direction, 'default')
  assert.equal(settings.menuSnapshot(), settings.menuSnapshot())

  update({ status: 'ready', writable: true, value: { maxTokens: 16384, temperature: 0.5, mode: 'full', direction: 'structured', autoMaxTokens: false } })
  assert.equal(settings.menuSnapshot().maxTokens, '16384')
  assert.equal(settings.menuSnapshot().temperature, '0.5')
  assert.equal(settings.menuSnapshot().mode, 'full')
  assert.equal(settings.menuSnapshot().direction, 'structured')
  assert.equal(settings.values().autoMaxTokens, false)
  assert.equal(settings.values().language, 'zh')
  update({ status: 'ready', writable: true, value: { maxTokens: 1234, mode: 'bogus', direction: 'bogus' } })
  assert.equal(settings.menuSnapshot().maxTokens, '8192')
  assert.equal(settings.menuSnapshot().mode, 'fast')
  assert.equal(settings.menuSnapshot().direction, 'default')
  assert.equal(normalizeSettings({ language: 'en', autoMaxTokens: false }).language, 'en')
  assert.deepEqual(Object.keys(CHOICE_FIELDS).sort(), ['direction', 'language', 'maxTokens', 'mode', 'temperature', 'timeoutSeconds'])

  panel.rows.find(row => row.field === 'maxTokens').onChange('32768')
  panel.rows.find(row => row.field === 'timeoutSeconds').onChange('300')
  panel.rows.find(row => row.field === 'temperature').onChange('0.5')
  panel.rows.find(row => row.field === 'language').onChange('en')
  panel.rows.find(row => row.field === 'direction').onChange('detailed')
  await until(() => writes.length === 5)
  assert.deepEqual(writes, [['maxTokens', 32768], ['timeoutSeconds', 300], ['temperature', 0.5], ['language', 'en'], ['direction', 'detailed']])

  acceptWrites = false
  panel.rows.find(row => row.field === 'mode').onChange('full')
  await until(() => panel.rows.find(row => row.field === 'mode').hint() === dictionaries.zh.saveFailed)

  let changes = 0
  const stop = settings.subscribe(() => { changes += 1 })
  update({ status: 'ready', writable: true, value: { language: 'en' } })
  assert.ok(changes >= 1)
  stop()
  assert.match(panel.rows.find(row => row.field === 'timeoutSeconds').options[1].label(), /120/)
})