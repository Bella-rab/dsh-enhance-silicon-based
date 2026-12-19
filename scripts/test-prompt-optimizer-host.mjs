import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config, readSettings, registerHostSettings } from '../packages/prompt-optimizer-silicon-based/host/settings.js'
import {
  buildSystemPrompt, buildUserPayload, createThinkFilter, estimateTokens, parseOptimizerOutput,
  protectDraft, restoreProtected,
} from '../packages/prompt-optimizer-silicon-based/host/prompt.js'
import { createRoutes } from '../packages/prompt-optimizer-silicon-based/host/optimize.js'
import * as plugin from '../packages/prompt-optimizer-silicon-based/index.js'

const NAME = 'prompt-optimizer-silicon-based'
const defaults = {
  direction: 'default', language: 'zh', mode: 'fast', maxTokens: 8192, timeoutSeconds: 120, temperature: 0.2, autoMaxTokens: true,
}

function answer(text, { truncated = false } = {}) {
  return [
    { type: 'text-delta', index: 0, text },
    { type: 'finish', reason: { kind: truncated ? 'max-tokens' : 'stop' } },
  ]
}

function generator(chunks) {
  return (async function* () {
    for (const chunk of chunks) yield chunk
  })()
}

function hangUntilAbort(options) {
  return (async function* () {
    if (!options.signal.aborted) {
      await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }))
    }
    yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'aborted' } } }
  })()
}

async function until(condition, timeoutMs = 3000) {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition timed out')
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

function createCtx({ chunks, script, providers = [{ id: 'p1' }, { id: 'p2' }], models, selection } = {}) {
  const calls = []
  const ctx = {
    llm: {
      stream(options) {
        calls.push(options)
        if (script) return script(options, calls.length - 1)
        const list = typeof chunks === 'function' ? chunks(options) : chunks ?? answer('ok')
        return generator(list)
      },
      listProviders: () => providers,
      listModels: async provider => models?.[provider] ?? [{ id: `${provider}-m1` }],
    },
    get(service) {
      if (service === 'agentDefaultModel') return selection === undefined ? undefined : { currentSelection: () => selection }
      return undefined
    },
  }
  return { ctx, calls }
}

function post(route, body, { raw, signal } = {}) {
  return route.fetch(new Request(`http://dsh.internal${route.path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ?? JSON.stringify(body),
    signal,
  }))
}

async function events(response) {
  const text = await response.text()
  return text.split('\n\n')
    .map(frame => frame.split('\n').find(line => line.startsWith('data:')))
    .filter(Boolean)
    .map(line => JSON.parse(line.slice(5).trim()))
}

test('Config 提供默认值，拒绝非法枚举，readSettings 展开 volatile 单元', () => {
  assert.deepEqual(readSettings(Config({})), defaults)
  assert.deepEqual(readSettings(Config({
    direction: 'structured', language: 'en', mode: 'full', maxTokens: 16384, timeoutSeconds: 300, temperature: 1, autoMaxTokens: false,
  })), {
    direction: 'structured', language: 'en', mode: 'full', maxTokens: 16384, timeoutSeconds: 300, temperature: 1, autoMaxTokens: false,
  })
  assert.equal(readSettings({ mode: { get: () => 'full' } }).mode, 'full')
  for (const invalid of [{ direction: 'shorter' }, { language: 'ja' }, { mode: 'turbo' }, { maxTokens: 1000 },
    { timeoutSeconds: 30 }, { temperature: 3 }, { autoMaxTokens: 'yes' }]) {
    assert.throws(() => Config(invalid), JSON.stringify(invalid))
  }
})

test('Host 设置声明关闭原生表单；插件 apply 只注册优化路由', () => {
  const configured = []
  registerHostSettings({
    fiber: 'fiber',
    inject(deps, run) {
      assert.deepEqual(deps, ['settings'])
      run({ effect: fn => fn(), settings: { configure: (options, fiber) => configured.push([options, fiber]) } })
    },
  })
  assert.deepEqual(configured, [[{ auto: false }, 'fiber']])
  const routes = []
  const effects = []
  const ctx = {
    connection: { fetch: { register(route) { routes.push(route); return async () => {} } } },
    inject() {},
    effect(fn) { effects.push(fn()) },
  }
  plugin.apply(ctx, Config({}))
  assert.deepEqual(routes.map(route => route.path), [`/api/${NAME}/optimize`])
  assert.ok(routes.every(route => route.methods.length === 1 && route.methods[0] === 'POST' && route.requestBody === 'buffered'))
  assert.equal(effects.length, 1)
  assert.deepEqual(plugin.inject, ['connection', 'llm'])
})

test('系统提示词区分快慢模式与语言，用户载荷只含草稿', () => {
  const fast = buildSystemPrompt('zh', 'fast')
  assert.match(fast, /直接输出优化后的完整提示词/)
  assert.doesNotMatch(fast, /分析维度/)
  const full = buildSystemPrompt('en', 'full')
  assert.match(full, /Analysis dimensions/)
  assert.match(full, /structured template/)
  assert.match(full, /Fidelity & clarification rules/)
  assert.match(full, /Placeholder fidelity/)
  assert.match(full, /leave note/)
  for (const [direction, marker] of [['concise', '更精简'], ['detailed', '更详细'], ['structured', '结构化']]) {
    assert.match(buildSystemPrompt('zh', 'fast', direction), new RegExp(marker))
  }
  assert.doesNotMatch(buildSystemPrompt('zh', 'fast'), /优化方向/)
  assert.equal(buildUserPayload('draft', 'en'), 'Here is my prompt draft:\n\ndraft')
  assert.match(buildUserPayload('草稿', 'zh'), /以下是我的提示词草稿[\s\S]*草稿/)
})

test('标记解析容忍思考块、空白变体与空结果，流式过滤器与 token 估算可用', () => {
  const full = '<<< OPTIMIZED >>>\n新提示词\n<<<ANALYSIS>>>\n目标 | 明确 | -\n<<<END>>>'
  assert.deepEqual(parseOptimizerOutput(full, 'full'), { analysis: '目标 | 明确 | -', optimized: '新提示词', wellFormed: true })
  const think = '<' + 'think' + '>复述 <<<OPTIMIZED>>>旧<<<END>>>' + '<' + '/think' + '>' + full
  assert.equal(parseOptimizerOutput(think, 'full').optimized, '新提示词')
  assert.deepEqual(parseOptimizerOutput('<<<END>>>', 'fast'), { analysis: '', optimized: '', wellFormed: false })
  assert.deepEqual(parseOptimizerOutput('纯文本结果', 'fast'), { analysis: '', optimized: '纯文本结果', wellFormed: true })

  const filter = createThinkFilter()
  assert.equal(filter.push('<' + 'thi'), '')
  assert.equal(filter.push('nk>内部' + '<' + '/think' + '>正文'), '正文')
  assert.equal(filter.flush(), '')
  assert.equal(estimateTokens('中文abc'), Math.ceil(2 + 3 / 4))
})

test('优化路由流式返回结果，请求体、系统提示词与载荷按请求组装', async () => {
  const { ctx, calls } = createCtx({ chunks: answer('<<<OPTIMIZED>>>\n改好的提示词\n<<<END>>>') })
  const routes = createRoutes(ctx, () => ({ ...defaults }))
  const response = await post(routes.optimize, { text: '帮我写个请假条', sessionId: 's-1', provider: 'p2', model: 'm2', direction: 'concise' })
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
  const list = await events(response)
  assert.deepEqual(list.map(event => event.type), ['delta', 'done'])
  assert.equal(list[1].optimized, '改好的提示词')
  assert.equal(list[1].wellFormed, true)
  assert.equal(list[1].truncated, false)
  assert.equal(list[1].provider, 'p2')
  assert.equal(list[1].model, 'm2')
  assert.deepEqual(Object.keys(list[1]).sort(), ['analysis', 'model', 'optimized', 'protectedLost', 'provider', 'references', 'truncated', 'type', 'wellFormed'])

  const options = calls[0]
  assert.equal(options.provider, 'p2')
  assert.equal(options.model, 'm2')
  assert.equal(options.sessionId, 's-1')
  assert.equal(options.temperature, 0.2)
  assert.equal(options.maxTokens, 8192)
  assert.match(options.system, /资深提示词工程专家/)
  assert.match(options.system, /更精简/)
  assert.match(options.messages[0].content[0].text, /以下是我的提示词草稿[\s\S]*帮我写个请假条/)
  assert.equal(options.messages[0].source, undefined)
})

test('方向来自请求或设置，非法值回退默认', async () => {
  const custom = createCtx()
  const routes = createRoutes(custom.ctx, () => ({ ...defaults, direction: 'detailed' }))
  await events(await post(routes.optimize, { text: 'x', direction: 'nonsense', provider: 'p1', model: 'm1' }))
  assert.match(custom.calls[0].system, /更详细/)
  const fallback = createCtx()
  const fallbackRoutes = createRoutes(fallback.ctx, () => ({ ...defaults }))
  await events(await post(fallbackRoutes.optimize, { text: 'x', direction: 'structured', provider: 'p1', model: 'm1' }))
  assert.match(fallback.calls[0].system, /结构化/)
})

test('路由解析：请求路由优先，其次宿主默认模型与首个提供方，最后 409', async () => {
  const hostDefault = createCtx({ selection: { provider: 'p2', model: 'host-default' } })
  const hostRoutes = createRoutes(hostDefault.ctx, () => ({ ...defaults }))
  await events(await post(hostRoutes.optimize, { text: 'x' }))
  assert.deepEqual([hostDefault.calls[0].provider, hostDefault.calls[0].model], ['p2', 'host-default'])
  assert.equal(hostDefault.calls[0].sessionId, 'prompt-optimizer-one-shot')

  const firstProvider = createCtx()
  const firstRoutes = createRoutes(firstProvider.ctx, () => ({ ...defaults }))
  await events(await post(firstRoutes.optimize, { text: 'x' }))
  assert.deepEqual([firstProvider.calls[0].provider, firstProvider.calls[0].model], ['p1', 'p1-m1'])

  const none = createCtx({ providers: [] })
  const noneRoutes = createRoutes(none.ctx, () => ({ ...defaults }))
  const missing = await post(noneRoutes.optimize, { text: 'x' })
  assert.equal(missing.status, 409)
  assert.equal((await missing.json()).ok, false)
  assert.equal(none.calls.length, 0)
})

test('非法请求体被拒绝：非 JSON、非对象、空文本与超大请求体', async () => {
  const routes = createRoutes(createCtx().ctx, () => ({ ...defaults }))
  const notJson = await post(routes.optimize, null, { raw: '{bad' })
  assert.equal(notJson.status, 400)
  for (const raw of ['null', '[]', '"text"', '42']) {
    const response = await post(routes.optimize, null, { raw })
    assert.equal(response.status, 400, raw)
  }
  for (const body of [{}, { text: '' }, { text: '   ' }, { text: 12 }]) {
    const response = await post(routes.optimize, body)
    assert.equal(response.status, 400, JSON.stringify(body))
    assert.match((await response.json()).error, /提示词内容为空/)
  }
  const oversized = await post(routes.optimize, null, { raw: JSON.stringify({ text: 'x'.repeat(300 * 1024) }) })
  assert.equal(oversized.status, 413)
  assert.match((await oversized.json()).error, /256KB/)
})

test('流式错误、工具调用与截断分别进入 error 事件或 truncated 标记', async () => {
  const failing = createRoutes(createCtx({
    chunks: [{ type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'slow down' } } }],
  }).ctx, () => ({ ...defaults }))
  const errorEvents = await events(await post(failing.optimize, { text: 'x', provider: 'p1', model: 'm1' }))
  assert.equal(errorEvents.length, 1)
  assert.equal(errorEvents[0].type, 'error')
  assert.match(errorEvents[0].error, /RATE_LIMIT/)
  assert.match(errorEvents[0].error, /slow down/)

  const toolCalls = createRoutes(createCtx({
    chunks: [{ type: 'finish', reason: { kind: 'tool-calls' } }],
  }).ctx, () => ({ ...defaults }))
  const toolEvents = await events(await post(toolCalls.optimize, { text: 'x', provider: 'p1', model: 'm1' }))
  assert.equal(toolEvents[0].type, 'error')
  assert.match(toolEvents[0].error, /工具调用/)

  const truncated = createRoutes(createCtx({
    chunks: [...answer('<<<OPTIMIZED>>>\n半截', { truncated: true })],
  }).ctx, () => ({ ...defaults }))
  const done = (await events(await post(truncated.optimize, { text: 'x', provider: 'p1', model: 'm1' }))).find(event => event.type === 'done')
  assert.equal(done.truncated, true)
  assert.equal(done.optimized, '半截')
})

test('并发上限为 3，超出返回 429；在途请求结束后恢复', async () => {
  const gates = []
  const { ctx } = createCtx({
    script: (options, index) => {
      if (index >= 3) return generator(answer('ok'))
      return (async function* () {
        await new Promise(resolve => {
          gates.push(resolve)
          if (!options.signal.aborted) options.signal.addEventListener('abort', resolve, { once: true })
        })
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  })
  const routes = createRoutes(ctx, () => ({ ...defaults }))
  const running = [
    post(routes.optimize, { text: 'a', provider: 'p1', model: 'm1' }),
    post(routes.optimize, { text: 'b', provider: 'p1', model: 'm1' }),
    post(routes.optimize, { text: 'c', provider: 'p1', model: 'm1' }),
  ]
  const responses = await Promise.all(running)
  assert.ok(responses.every(response => response.status === 200))
  const rejected = await post(routes.optimize, { text: 'd', provider: 'p1', model: 'm1' })
  assert.equal(rejected.status, 429)
  assert.match((await rejected.json()).error, /上限\(3 个\)/)
  const bodies = responses.map(response => response.text())
  await until(() => gates.length === 3)
  for (const resolve of gates) resolve()
  const finished = await Promise.all(bodies)
  assert.ok(finished.every(text => text.includes('"type":"done"')))
  const after = await post(routes.optimize, { text: 'e', provider: 'p1', model: 'm1' })
  assert.equal(after.status, 200)
  await after.text()
})

test('超时中止模型调用并返回超时错误事件；客户端断开时静默中止', async () => {
  const hanging = createCtx({ script: hangUntilAbort })
  const timeoutRoutes = createRoutes(hanging.ctx, () => ({ ...defaults, timeoutSeconds: 0.02 }))
  const eventsList = await events(await post(timeoutRoutes.optimize, { text: 'x', provider: 'p1', model: 'm1' }))
  assert.equal(eventsList.length, 1)
  assert.equal(eventsList[0].type, 'error')
  assert.match(eventsList[0].error, /优化超时/)
  assert.equal(hanging.calls[0].signal.aborted, true)

  const disconnected = createCtx({ script: hangUntilAbort })
  const disconnectRoutes = createRoutes(disconnected.ctx, () => ({ ...defaults, timeoutSeconds: 60 }))
  const controller = new AbortController()
  const response = await post(disconnectRoutes.optimize, { text: 'x', provider: 'p1', model: 'm1' }, { signal: controller.signal })
  controller.abort()
  assert.equal(await response.text(), '')
  assert.equal(disconnected.calls[0].signal.aborted, true)
})
test('保护引用与代码块为占位符，还原后更新引用偏移，缺失或重复时校正并标记', () => {
  const draft = '先看 @fileA 再改\n```js\nconst a = 1\n```\n然后处理 @fileB'
  const first = draft.indexOf('@fileA')
  const second = draft.indexOf('@fileB')
  const references = [
    { source: 'file', ref: 'a', label: 'fileA', clipboardText: '@fileA', offset: first, length: 6 },
    { source: 'file', ref: 'b', label: 'fileB', clipboardText: '@fileB', offset: second, length: 6 },
  ]
  const protectedDraft = protectDraft(draft, references)
  assert.equal(protectedDraft.items.length, 3)
  assert.equal(protectedDraft.text, '先看 [[PO1]] 再改\n[[PO2]]\n然后处理 [[PO3]]')
  assert.deepEqual(protectedDraft.items.map(item => item.kind), ['ref', 'code', 'ref'])

  const moved = restoreProtected('优化结果:[[PO3]] 先处理,再看 [[PO1]] 与代码:\n[[PO2]]', protectedDraft.items)
  assert.equal(moved.corrected, false)
  assert.equal(moved.text, '优化结果:@fileB 先处理,再看 @fileA 与代码:\n```js\nconst a = 1\n```')
  assert.deepEqual(moved.references.map(reference => [reference.ref, reference.offset, reference.length]), [
    ['b', '优化结果:'.length, 6],
    ['a', '优化结果:@fileB 先处理,再看 '.length, 6],
  ])

  const missing = restoreProtected('只剩 [[PO1]]', protectedDraft.items)
  assert.equal(missing.corrected, true)
  assert.match(missing.text, /只剩 @fileA\n```js\nconst a = 1\n```\n@fileB$/)
  assert.deepEqual(missing.references.map(reference => reference.ref), ['a', 'b'])
  assert.equal(missing.references[1].offset, missing.text.length - 6)

  const duplicated = restoreProtected('[[PO1]] [[PO1]] [[PO9]]', protectedDraft.items)
  assert.equal(duplicated.corrected, true)
  assert.equal((duplicated.text.match(/@fileA/g) ?? []).length, 1)
  assert.equal((duplicated.text.match(/@fileB/g) ?? []).length, 1)
  assert.doesNotMatch(duplicated.text, /\[\[PO/)
  assert.equal(restoreProtected('no placeholders', []).corrected, false)
  // References outside the text bounds are ignored, not trusted.
  assert.equal(protectDraft('short', [{ offset: 2, length: 99 }]).items.length, 0)
})

test('未闭合围栏与多段代码块保持原样，引用优先于重叠的代码块', () => {
  const draft = 'a\n```\nopen only'
  const closed = protectDraft(draft, [])
  assert.equal(closed.items.length, 1)
  assert.equal(closed.items[0].text, '```\nopen only')
  const nested = protectDraft('code:\n```js\nlet x = 1\n```\nend', [])
  assert.equal(restoreProtected(nested.text, nested.items).text, 'code:\n```js\nlet x = 1\n```\nend')
  const overlap = '```\n@file\n```'
  const withRef = protectDraft(overlap, [{ source: 'file', ref: 'f', label: 'f', clipboardText: '@file', offset: 4, length: 5 }])
  assert.deepEqual(withRef.items.map(item => item.kind), ['ref'])
})

test('引用与代码块端到端：模型看到占位符，结果还原原文并回传新引用偏移', async () => {
  const text = '帮我改 @src/app.js\n```js\nconst a = 1\n```'
  const ref = { source: 'file', ref: 'src/app.js', label: 'app.js', clipboardText: '@src/app.js', offset: text.indexOf('@src/app.js'), length: '@src/app.js'.length }
  const okCtx = createCtx({
    chunks: answer('<<<OPTIMIZED>>>\n请修改 [[PO1]] 中的逻辑:\n[[PO2]]\n<<<END>>>'),
  })
  const okRoutes = createRoutes(okCtx.ctx, () => ({ ...defaults }))
  const done = (await events(await post(okRoutes.optimize, { text, provider: 'p1', model: 'm1', references: [ref] }))).find(event => event.type === 'done')
  assert.match(okCtx.calls[0].messages[0].content[0].text, /\[\[PO1\]\][\s\S]*\[\[PO2\]\]/)
  assert.equal(done.optimized, '请修改 @src/app.js 中的逻辑:\n```js\nconst a = 1\n```')
  assert.equal(done.protectedLost, false)
  assert.deepEqual(done.references, [{ ...ref, offset: '请修改 '.length }])

  const lossCtx = createCtx({ chunks: answer('<<<OPTIMIZED>>>\n只保留了 [[PO1]]\n<<<END>>>') })
  const lossRoutes = createRoutes(lossCtx.ctx, () => ({ ...defaults }))
  const lossDone = (await events(await post(lossRoutes.optimize, { text, provider: 'p1', model: 'm1', references: [ref] }))).find(event => event.type === 'done')
  assert.equal(lossDone.protectedLost, true)
  assert.equal(lossDone.optimized, '只保留了 @src/app.js\n```js\nconst a = 1\n```')
})
