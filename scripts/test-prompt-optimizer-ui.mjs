/** VM tests of the bundled client: slot registrations, button/dock flow, replace/undo, shortcut. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import vm from 'node:vm'
import { NS, dictionaries } from '../packages/prompt-optimizer-silicon-based/src/locale.js'

const encoder = new TextEncoder()
const frame = event => `data: ${JSON.stringify(event)}\n\n`

const source = await build({
  entryPoints: [fileURLToPath(new URL('../packages/prompt-optimizer-silicon-based/src/main.js', import.meta.url))],
  write: false, bundle: true, external: ['react'], format: 'iife', globalName: 'client', loader: { '.css': 'text' },
}).then(result => `${result.outputFiles[0].text}\nclient.default`)

function createTestReact() {
  let active = null
  const react = {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useSyncExternalStore: (subscribe, read) => read(),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useRef: initial => active.ref(initial),
    useState: initial => active.state(initial),
  }
  function mount(component) {
    let cursor = 0
    let dirty = false
    let effects = []
    const cells = []
    const hooks = {
      effect(fn, deps) {
        const index = cursor++
        const previous = cells[index]
        if (previous && deps && previous.deps && previous.deps.length === deps.length && deps.every((value, i) => Object.is(value, previous.deps[i]))) return
        effects.push(() => {
          previous?.dispose?.()
          cells[index] = { deps, dispose: fn() }
        })
      },
      ref(initial) {
        return (cells[cursor++] ??= { current: initial })
      },
      state(initial) {
        const index = cursor++
        if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial
        return [cells[index], value => {
          const next = typeof value === 'function' ? value(cells[index]) : value
          if (!Object.is(cells[index], next)) {
            cells[index] = next
            dirty = true
          }
        }]
      },
    }
    function render(props) {
      const previousActive = active
      active = hooks
      try {
        for (let pass = 0; pass < 16; pass++) {
          cursor = 0
          dirty = false
          effects = []
          const nodes = []
          const visit = node => {
            if (Array.isArray(node)) return node.forEach(visit)
            if (node === null || node === undefined || typeof node === 'boolean') return
            if (typeof node === 'string' || typeof node === 'number') return void nodes.push(String(node))
            if (typeof node.type === 'function') return visit(node.type(node.props))
            nodes.push(node)
            for (const child of node.children ?? []) visit(child)
          }
          visit(component(props))
          for (const run of effects) run()
          if (!dirty) return nodes
        }
        throw new Error('render did not settle')
      } finally {
        active = previousActive
      }
    }
    return { render }
  }
  return { react, mount }
}

const text = nodes => nodes.join(' ')
const dict = value => JSON.parse(JSON.stringify(value))
function findSelect(nodes) {
  return nodes.find(node => typeof node === 'object' && node.type === 'select')
}
function findButton(nodes, label) {
  return nodes.find(node => typeof node === 'object' && node.type === 'button' && node.children.some(child => typeof child === 'string' && child.includes(label)))
}
async function until(condition, timeoutMs = 2000) {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition timed out')
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

function fixture(t, { draft = '帮我写个请假条', claim, occurrences = [] } = {}) {
  const { react, mount } = createTestReact()
  const translate = (key, params) => {
    const template = dictionaries.zh[key] ?? key
    return params ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)) : template
  }
  const tBound = (key, params) => translate(key, params)
  const formSnapshot = { status: 'ready', writable: true, value: {} }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => () => {},
    set: async () => true,
  }
  const registrations = { slots: {}, panel: undefined, command: undefined, locales: {} }
  let inputState = { draft, occurrences, claim, phase: 'plain', attachmentIds: [], queue: [], draftRev: 1 }
  const drafts = []
  const inputActions = {
    setDraft(payload) {
      drafts.push(payload)
      const value = typeof payload === 'string' ? payload : payload.text
      inputState = {
        ...inputState,
        draft: value,
        occurrences: Array.isArray(payload?.references) ? payload.references.map((reference, index) => ({ ...reference, occurrenceId: index })) : [],
        claim: payload?.command,
      }
    },
  }
  const requests = []
  const streams = []
  const sandbox = {
    require: id => { assert.equal(id, 'react'); return react },
    console, setTimeout, clearTimeout, setInterval, clearInterval, TextDecoder, AbortController,
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      addEventListener(type, fn) { sandbox.document[type] = fn },
      removeEventListener(type, fn) { if (sandbox.document[type] === fn) delete sandbox.document[type] },
    },
    fetch: async (route, init) => {
      requests.push({ route, init, body: JSON.parse(init.body) })
      const stream = new ReadableStream({
        start(controller) {
          streams.push(controller)
          init.signal.addEventListener('abort', () => {
            try { controller.error(new Error('aborted')) } catch {}
          }, { once: true })
        },
      })
      return { ok: true, status: 200, headers: { get: name => (name === 'content-type' ? 'text/event-stream; charset=utf-8' : null) }, body: stream }
    },
  }
  const plugin = vm.runInNewContext(source, sandbox)
  const ctx = {
    effect: fn => fn(),
    inject(deps, run) {
      if (deps[0] === 'siliconSettings') run({ effect: fn => fn(), siliconSettings: { registerGeneralSection(panel) { registrations.panel = panel; return () => {} } } })
      else if (deps[0] === 'shortcuts') run({ effect: fn => fn(), shortcuts: { register(command) { registrations.command = command; return () => {} } } })
    },
    locale: {
      register(ns, dict) { registrations.locales[ns] = dict; return () => {} },
      bind: () => tBound,
    },
    slots: { inject: (_, run) => run(), register(options, component) { registrations.slots[options.name] = { options, component }; return () => {} } },
    configForms: { get: id => { assert.equal(id, NS); return form } },
    get: () => undefined,
    modelDirectories: { directoryFor: () => ({ load: async () => ({ current: { provider: 'p-session', model: 'm-session' } }) }) },
    sessions: {
      list: { getSnapshot: () => ({ ids: ['s1'] }) },
      retainInfo: id => ({ getSnapshot: () => ({ retainedBy: { mainView: id === 's1' ? 1 : 0 } }) }),
      binding: id => (id === 's1' ? { ctx: {}, eventSource: { getSnapshot: () => ({ entries: [] }) } } : undefined),
    },
    conversation: { input: { for: () => ({ state: { getSnapshot: () => inputState } }) } },
  }
  plugin.apply(ctx)
  const button = mount(registrations.slots['conversation.input.right'].component)
  const dock = mount(registrations.slots['conversation.input.dock'].component)
  const buttonProps = () => ({ sessionId: 's1', useInput: selector => selector(inputState), t: tBound })
  const dockProps = () => ({ sessionId: 's1', useInput: selector => selector(inputState), useSession: selector => selector({ running: false }), inputActions, t: tBound })
  const send = async (index, event) => streams[index].enqueue(encoder.encode(frame(event)))
  const end = index => streams[index].close()
  return {
    registrations, requests, drafts, sandbox, send, end,
    button: () => button.render(buttonProps()),
    dock: () => dock.render(dockProps()),
    input: () => inputState,
  }
}

const doneEvent = (overrides = {}) => ({
  type: 'done', analysis: '', optimized: '优化后的提示词', wellFormed: true, truncated: false,
  provider: 'p1', model: 'm1', ...overrides,
})

test('客户端注册两个输入框槽位、设置面板、双语字典与可配置的快捷键命令', async t => {
  const f = fixture(t)
  assert.deepEqual(Object.keys(f.registrations.slots).sort(), ['conversation.input.dock', 'conversation.input.right'])
  for (const [name, slot] of Object.entries(f.registrations.slots)) {
    assert.equal(slot.options.name, name)
    assert.equal(slot.options.id, NS)
    assert.equal(slot.options.locale, NS)
  }
  assert.equal(f.registrations.panel.id, NS)
  assert.equal(f.registrations.panel.title(), dictionaries.zh.title)
  assert.deepEqual(dict(f.registrations.panel.switches.map(item => item.field)), ['autoMaxTokens'])
  assert.deepEqual(dict(f.registrations.panel.rows.map(row => row.field)), ['direction', 'language', 'mode', 'maxTokens', 'timeoutSeconds', 'temperature'])
  assert.deepEqual(Object.keys(f.registrations.locales[NS]).sort(), ['en', 'zh'])
  assert.deepEqual(Object.keys(f.registrations.locales[NS].zh).sort(), Object.keys(f.registrations.locales[NS].en).sort())

  const command = f.registrations.command
  assert.equal(command.id, 'prompt.optimize')
  assert.equal(command.label(), dictionaries.zh.shortcutLabel)
  assert.deepEqual(dict(command.regions), ['page', 'editable'])
  assert.deepEqual(dict(command.modals), [])
  assert.deepEqual(dict(command.defaults['web:windows']), { code: 'KeyE', modifiers: ['primary', 'alt'] })
  assert.deepEqual(dict(command.defaults['desktop:macos']), { code: 'KeyE', modifiers: ['primary', 'shift'] })

  const context = (overrides = {}) => ({ region: 'page', modal: null, target: null, source: 'keyboard', ...overrides })
  assert.equal(command.resolve(context({ region: 'editable', target: { closest: () => null } })).status, 'pass')
  assert.equal(command.resolve(context({ modal: 'settings' })).status, 'pass')
  const empty = fixture(t, { draft: '   ' })
  assert.deepEqual(dict(empty.registrations.command.resolve(context())), { status: 'blocked', reason: dictionaries.zh.shortcutEmpty })

  const inside = command.resolve(context({ region: 'editable', target: { closest: selector => (selector === '[data-composer-card]' ? {} : null) } }))
  assert.equal(inside.status, 'handled')
  inside.run()
  await until(() => f.requests.length === 1)
  assert.equal(f.requests[0].body.text, '帮我写个请假条')
  assert.equal(f.requests[0].body.direction, 'default')
  assert.deepEqual(f.requests[0].body.references, [])
  assert.deepEqual(Object.keys(f.requests[0].body).sort(), ['direction', 'model', 'provider', 'references', 'sessionId', 'text'])
  await f.send(0, doneEvent())
  f.end(0)
})

test('按钮触发优化，结果面板流式预览，替换与撤回走文本级草稿', async t => {
  const f = fixture(t)
  assert.deepEqual(f.dock(), [])
  const button = findButton(f.button(), dictionaries.zh.buttonOptimize)
  assert.ok(button)
  assert.equal(button.props.disabled, false)
  button.props.onClick()
  await until(() => f.requests.length === 1)
  assert.equal(f.requests[0].body.text, '帮我写个请假条')
  const loadingDock = f.dock()
  assert.match(text(loadingDock), /等待模型响应/)
  assert.equal(findSelect(loadingDock).props.disabled, true)
  assert.deepEqual(dict(findSelect(loadingDock).props.value), 'default')
  assert.equal(findButton(f.button(), dictionaries.zh.buttonOptimize).props.disabled, true)

  await f.send(0, { type: 'delta', text: '<<<OPTIMIZED>>>\n请帮我撰写一张请假条' })
  await f.send(0, doneEvent({ analysis: '目标 | 清晰 | -', optimized: '请帮我撰写一张请假条' }))
  f.end(0)
  await until(() => findButton(f.dock(), dictionaries.zh.replace))
  const done = f.dock()
  assert.match(text(done), /请帮我撰写一张请假条/)
  assert.match(text(done), /p1 \/ m1/)
  assert.match(text(done), /目标 \| 清晰 \| -/)
  for (const label of [dictionaries.zh.replace, dictionaries.zh.copy, dictionaries.zh.reoptimize, dictionaries.zh.panelClose]) {
    assert.ok(findButton(done, label), label)
  }

  findButton(done, dictionaries.zh.replace).props.onClick()
  assert.deepEqual(f.drafts, ['请帮我撰写一张请假条'])
  assert.equal(f.input().draft, '请帮我撰写一张请假条')
  const applied = f.dock()
  assert.match(text(applied), /已替换/)
  assert.ok(findButton(applied, dictionaries.zh.undo))
  assert.equal(findButton(applied, dictionaries.zh.replace), undefined)
  findButton(applied, dictionaries.zh.undo).props.onClick()
  assert.deepEqual(dict(f.drafts), ['请帮我撰写一张请假条', { text: '帮我写个请假条', references: [] }])
  assert.equal(f.input().draft, '帮我写个请假条')
  const undone = f.dock()
  assert.match(text(undone), /已撤回/)
})

test('斜杠命令只优化正文，替换时拼回命令前缀', async t => {
  const f = fixture(t, { draft: '/goal 帮我写周报' })
  findButton(f.button(), dictionaries.zh.buttonOptimize).props.onClick()
  await until(() => f.requests.length === 1)
  assert.equal(f.requests[0].body.text, '帮我写周报')
  await f.send(0, doneEvent({ optimized: '请帮我撰写一份周报' }))
  f.end(0)
  await until(() => findButton(f.dock(), dictionaries.zh.replace))
  findButton(f.dock(), dictionaries.zh.replace).props.onClick()
  assert.deepEqual(f.drafts, ['/goal 请帮我撰写一份周报'])
})

test('取消、失败重试、Esc 关闭与清空自动收起都走同一面板', async t => {
  const f = fixture(t, { draft: '草稿内容' })
  findButton(f.button(), dictionaries.zh.buttonOptimize).props.onClick()
  await until(() => f.requests.length === 1)
  await f.send(0, { type: 'delta', text: '<<<OPTIMIZED>>>\n半截' })
  await until(() => f.dock().join(' ').includes('半截'))
  f.sandbox.document.keydown({ key: 'Escape' })
  assert.equal(f.requests[0].init.signal.aborted, true)
  await until(() => findButton(f.dock(), dictionaries.zh.reoptimize))
  const cancelled = f.dock()
  assert.match(text(cancelled), /已取消优化/)
  assert.match(text(cancelled), /半截/)

  findButton(cancelled, dictionaries.zh.reoptimize).props.onClick()
  await until(() => f.requests.length === 2)
  await f.send(1, { type: 'error', error: '上游模型错误' })
  f.end(1)
  await until(() => findButton(f.dock(), dictionaries.zh.retry))
  assert.match(text(f.dock()), /上游模型错误/)
  findButton(f.dock(), dictionaries.zh.retry).props.onClick()
  await until(() => f.requests.length === 3)
  await f.send(2, doneEvent())
  f.end(2)
  await until(() => findButton(f.dock(), dictionaries.zh.replace))
  const select = findSelect(f.dock())
  assert.equal(select.props.disabled, false)
  select.props.onChange({ target: { value: 'structured' } })
  await until(() => f.requests.length === 4)
  assert.equal(f.requests[3].body.direction, 'structured')
  await f.send(3, doneEvent({ optimized: '结构化结果' }))
  f.end(3)
  await until(() => text(f.dock()).includes('结构化结果'))

  f.sandbox.document.keydown({ key: 'Escape' })
  assert.deepEqual(f.dock(), [])
  assert.equal(f.sandbox.document.keydown, undefined)

  // A cleared draft closes the panel by itself.
  const g = fixture(t, { draft: '待优化内容' })
  findButton(g.button(), dictionaries.zh.buttonOptimize).props.onClick()
  await until(() => g.requests.length === 1)
  await g.send(0, doneEvent())
  g.end(0)
  await until(() => findButton(g.dock(), dictionaries.zh.replace))
  g.input().draft = ''
  g.dock()
  assert.deepEqual(g.dock(), [])
})
test('替换保留 @ 引用与 / 命令芯片，模型遗漏占位符时给出校正提示', async t => {
  const draft = '/goal 看 @a.js 并优化'
  const at = draft.indexOf('@a.js')
  const occurrence = { occurrenceId: 1, source: 'file', ref: 'a.js', label: 'a.js', clipboardText: '@a.js', offset: at, length: 5 }
  const f = fixture(t, { draft, claim: { token: '/goal ' }, occurrences: [occurrence] })
  findButton(f.button(), dictionaries.zh.buttonOptimize).props.onClick()
  await until(() => f.requests.length === 1)
  assert.equal(f.requests[0].body.text, '看 @a.js 并优化')
  assert.deepEqual(f.requests[0].body.references, [{ source: 'file', ref: 'a.js', label: 'a.js', clipboardText: '@a.js', offset: at - 6, length: 5 }])

  const resultReference = { source: 'file', ref: 'a.js', label: 'a.js', clipboardText: '@a.js', offset: 3, length: 5 }
  await f.send(0, doneEvent({ optimized: '请修改 @a.js 并优化', references: [resultReference], protectedLost: false }))
  f.end(0)
  await until(() => findButton(f.dock(), dictionaries.zh.replace))
  assert.doesNotMatch(text(f.dock()), /自动校正还原/)

  findButton(f.dock(), dictionaries.zh.replace).props.onClick()
  assert.equal(f.drafts.length, 1)
  assert.deepEqual(dict(f.drafts[0]), {
    text: '/goal 请修改 @a.js 并优化',
    references: [{ ...resultReference, offset: 3 + 6 }],
    command: { token: '/goal ' },
  })
  assert.equal(f.input().draft, '/goal 请修改 @a.js 并优化')
  assert.deepEqual(dict(f.input().claim), { token: '/goal ' })

  findButton(f.dock(), dictionaries.zh.undo).props.onClick()
  assert.equal(f.drafts.length, 2)
  assert.deepEqual(dict(f.drafts[1]), {
    text: draft,
    references: [{ source: 'file', ref: 'a.js', label: 'a.js', clipboardText: '@a.js', offset: at, length: 5 }],
    command: { token: '/goal ' },
  })
  assert.equal(f.input().draft, draft)

  const g = fixture(t, { draft: '带代码的草稿' })
  findButton(g.button(), dictionaries.zh.buttonOptimize).props.onClick()
  await until(() => g.requests.length === 1)
  await g.send(0, doneEvent({ protectedLost: true }))
  g.end(0)
  await until(() => findButton(g.dock(), dictionaries.zh.replace))
  assert.match(text(g.dock()), /自动校正还原/)
})
