import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { dictionaries, NS } from '../packages/swarm-silicon-based/src/locale.js'
import {
  buildGraph, createBoardStore, filterPosts, groupMembers, modelChoices, splitMentions,
} from '../packages/swarm-silicon-based/src/store.js'
import {
  STORAGE_KEY, createPreferences, normalizePreferences, settingsRows, settingsStore,
} from '../packages/swarm-silicon-based/src/preferences.js'

test('中英文字典键一致且无空文案', () => {
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  for (const key of Object.keys(dictionaries.zh)) {
    assert.equal(typeof dictionaries.zh[key], 'string', `zh.${key}`)
    assert.equal(typeof dictionaries.en[key], 'string', `en.${key}`)
    assert.ok(dictionaries.zh[key].length > 0 && dictionaries.en[key].length > 0, key)
  }
})

test('消息板过滤、@ 分段与提及图（含回放截断）', () => {
  const swarm = {
    members: [
      { name: 'monitor', role: 'monitor', state: 'waiting', group: null },
      { name: 'fix-1', role: 'worker', state: 'waiting', group: 'fix' },
      { name: 'fix-2', role: 'worker', state: 'active', group: 'fix' },
      { name: 'verifier', role: 'verifier', state: 'waiting', group: null },
    ],
    posts: [
      { seq: 1, ts: 1, from: 'system', to: [], kind: 'notice', text: '启动' },
      { seq: 2, ts: 2, from: 'coordinator', to: ['fix', 'verifier'], kind: 'brief', text: '派单 @fix @verifier' },
      { seq: 3, ts: 3, from: 'fix-1', to: ['verifier'], kind: 'report', text: '@verifier 请复核' },
      { seq: 4, ts: 4, from: 'verifier', to: ['fix-1'], kind: 'verdict', text: '@fix-1 有缺陷' },
      { seq: 5, ts: 5, from: 'monitor', to: ['coordinator'], kind: 'notice', text: '@coordinator 全员停摆' },
    ],
  }
  assert.deepEqual(splitMentions('a @fix-1 b').map(part => [part.text, part.mention]), [['a ', false], ['@fix-1', true], [' b', false]])
  assert.deepEqual(filterPosts(swarm.posts, 'fix-1').map(post => post.seq), [3, 4])
  assert.equal(filterPosts(swarm.posts, 'all').length, 5)
  const groups = groupMembers(swarm)
  assert.deepEqual(groups.active.map(member => member.name), ['fix-2'])
  assert.equal(groups.waiting.length, 2)
  assert.ok(!groups.waiting.some(member => member.role === 'monitor'))

  const live = buildGraph(swarm)
  assert.deepEqual(live.nodes.map(node => node.name), ['coordinator', 'monitor', 'fix-1', 'fix-2', 'verifier'])
  const edge = (from, to) => live.edges.find(item => item.from === from && item.to === to)?.count ?? 0
  assert.equal(edge('coordinator', 'fix-1'), 1)
  assert.equal(edge('coordinator', 'fix-2'), 1)
  assert.equal(edge('coordinator', 'verifier'), 1)
  assert.equal(edge('fix-1', 'verifier'), 1)
  assert.equal(edge('verifier', 'fix-1'), 1)
  assert.equal(edge('monitor', 'coordinator'), 1)
  assert.equal(live.postCount, 4)
  assert.equal(live.maxSeq, 5)

  const replay = buildGraph(swarm, 3)
  assert.equal(replay.postCount, 2)
  assert.equal(replay.maxSeq, 3)
  assert.equal(replay.edges.some(item => item.from === 'verifier'), false)
  assert.equal(replay.edges.find(item => item.from === 'fix-1' && item.to === 'verifier').count, 1)
  assert.equal(buildGraph(swarm, 1).edges.length, 0)

  const choices = modelChoices({ groups: [{ id: 'proxy', name: 'Proxy', models: [{ id: 'm1', name: 'Model 1' }] }] })
  assert.deepEqual(choices, [{ provider: 'proxy', providerName: 'Proxy', model: 'm1', name: 'Model 1' }])
})

test('偏好存储与配置注册：选项使用字符串 id，model 行保存完整路由', () => {
  const saved = new Map()
  const storage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: key => saved.delete(key),
  }
  const prefs = createPreferences(() => storage)
  let changes = 0
  const unsubscribe = prefs.subscribe(() => changes++)
  assert.deepEqual(prefs.getSnapshot(), { maxWorkers: 4, isolateWorktrees: true, stallTimeoutMs: 120000, verifierModel: null })
  assert.equal(prefs.set({ maxWorkers: 6, isolateWorktrees: false, stallTimeoutMs: 300000, verifierModel: { provider: 'p', model: 'm' } }), true)
  assert.equal(changes, 1)
  assert.deepEqual(JSON.parse(saved.get(STORAGE_KEY)), {
    maxWorkers: 6, isolateWorktrees: false, stallTimeoutMs: 300000, verifierModel: { provider: 'p', model: 'm' },
  })
  assert.equal(normalizePreferences({ maxWorkers: 7 }).maxWorkers, 4)
  unsubscribe()

  const store = settingsStore(prefs)
  const t = key => key
  const rows = settingsRows(prefs, t)
  assert.deepEqual(rows.map(row => row.field), ['maxWorkers', 'isolateWorktrees', 'stallTimeoutMs', 'verifierModel'])
  const snapshot = store.getSnapshot()
  for (const row of rows) {
    if (row.options) assert.ok(row.options.map(option => option.id).includes(snapshot[row.field]), row.field)
  }
  assert.equal(rows[0].onChange('8'), true)
  assert.equal(prefs.getSnapshot().maxWorkers, 8)
  assert.equal(rows[1].onChange(false), true)
  assert.equal(prefs.getSnapshot().isolateWorktrees, false)
  assert.equal(rows[2].onChange('60000'), true)
  assert.equal(prefs.getSnapshot().stallTimeoutMs, 60000)
  assert.equal(rows[3].onChange({ provider: 'x', model: 'y' }), true)
  assert.deepEqual(prefs.getSnapshot().verifierModel, { provider: 'x', model: 'y' })
  assert.equal(rows[3].onChange(null), true)
  assert.equal(prefs.getSnapshot().verifierModel, null)
  assert.equal(store.getSnapshot().maxWorkers, '8')
  assert.equal(store.getSnapshot(), store.getSnapshot())
})

test('看板轮询存储：订阅拉取、动作后强制刷新、退订清理计时器', async () => {
  const calls = []
  const timers = []
  const cleared = []
  const originalFetch = globalThis.fetch
  const swarm = { id: 's1', title: 'T', status: 'active', members: [], posts: [], nextSeq: 1, config: {} }
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push({ url, body, headers: options.headers })
    if (body.action === 'get') return { ok: true, json: async () => ({ ok: true, swarm, viewer: { role: 'coordinator' } }) }
    if (body.action === 'post') return { ok: true, json: async () => ({ ok: true, seq: 2 }) }
    return { ok: true, json: async () => ({ ok: false, code: 'failed', message: '未知操作' }) }
  }
  try {
    const store = createBoardStore({
      pollMs: 1000,
      setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
      clearInterval: id => { cleared.push(id) },
    })
    const face = store.for('root-1')
    const snapshots = []
    const unsubscribe = face.subscribe(() => snapshots.push(face.getSnapshot()))
    assert.equal(face.getSnapshot().phase, 'loading')
    await new Promise(resolve => setTimeout(resolve, 0))
    await face.refresh()
    assert.equal(calls[0].url, 'api/swarm-silicon-based')
    assert.equal(calls[0].headers['x-dsh-swarm'], '1')
    assert.equal(calls[0].body.sessionId, 'root-1')
    assert.equal(face.getSnapshot().phase, 'ready')
    assert.equal(face.getSnapshot().swarm.title, 'T')
    assert.equal(timers.length, 1)
    assert.equal(timers[0].ms, 1000)
    assert.ok(snapshots.length >= 1)

    timers[0].fn()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.ok(calls.filter(call => call.body.action === 'get').length >= 2)

    const result = await face.act({ action: 'post', text: 'hi' })
    assert.equal(result.seq, 2)
    assert.equal(calls.at(-1).body.action, 'get')
    await assert.rejects(() => face.act({ action: 'nope' }), /未知操作/)
    unsubscribe()
    assert.deepEqual(cleared, [1])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('客户端包：注册右侧「蜂群」标签、会话头部入口、输入框状态条和配置项', () => {
  const source = readFileSync(new URL('../packages/swarm-silicon-based/client.js', import.meta.url), 'utf8')
  let definition
  const context = vm.createContext({ window: { __ModuleLoader__: { load(value) { definition = value } } } })
  new vm.Script(source, { filename: 'swarm-silicon-based/client.js' }).runInContext(context)
  assert.equal(definition.id, 'swarm-silicon-based')
  const react = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    useSyncExternalStore: (_, read) => read(),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useMemo: fn => fn(),
    useEffect() {},
    useRef: value => ({ current: value }),
    useCallback: fn => fn,
  }
  const mod = definition.factory(id => {
    if (id !== 'react') throw new Error(`Unexpected runtime dependency ${id}`)
    return react
  })
  const slots = []
  const tabs = []
  const openedTabs = []
  const openedSessions = []
  const locales = []
  let settings = null
  const cleanups = []
  const t = key => dictionaries.zh[key] ?? key
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return dispose
    },
    inject(names, fn) {
      if (names.length === 1 && names[0] === 'siliconSettings') {
        fn({
          effect: effect => effect(),
          siliconSettings: {
            registerGeneralSection(options) { settings = options; return () => {} },
          },
        })
      }
    },
    locale: {
      register(namespace, dict) {
        locales.push(namespace)
        assert.equal(JSON.stringify(dict), JSON.stringify(dictionaries))
        return () => {}
      },
      bind: () => t,
    },
    slots: {
      inject(_slot, fn) { return fn() },
      register(options, component) { slots.push({ options, component }); return () => {} },
    },
    sidebarRightTabs: { register(value) { tabs.push(value); return () => {} } },
    sidebarRight: { openTab(kind) { openedTabs.push(kind) } },
    uiWorkspace: { openSession(id) { openedSessions.push(id) } },
    get: () => undefined,
  }
  mod.apply(ctx)
  assert.ok(locales.includes(NS))
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].id, NS)
  assert.equal(tabs[0].kind, 'swarm')
  assert.equal(tabs[0].title(), '蜂群')
  assert.deepEqual(
    slots.map(slot => slot.options.name).sort(),
    ['conversation.composer.dock', 'conversation.session.header.actions', 'sidebar.right.pane.tab'].sort(),
  )
  const panelSlot = slots.find(slot => slot.options.name === 'sidebar.right.pane.tab')
  assert.equal(panelSlot.options.key, NS)
  const panelInjected = panelSlot.options.inject('session-1')
  assert.equal(typeof panelInjected.store.getSnapshot, 'function')
  assert.equal(typeof panelInjected.openSession, 'function')
  assert.equal(panelInjected.modelCatalog, null)
  panelInjected.openSession('worker-1')
  assert.deepEqual(openedSessions, ['worker-1'])

  const headerSlot = slots.find(slot => slot.options.name === 'conversation.session.header.actions')
  const headerInjected = headerSlot.options.inject('session-1')
  headerInjected.openBoard()
  assert.deepEqual(openedTabs, ['swarm'])
  assert.equal(typeof headerSlot.component, 'function')

  assert.ok(settings)
  assert.equal(settings.id, NS)
  assert.equal(settings.title(), '蜂群')
  assert.equal(settings.rows.length, 4)
  const snapshot = settings.store.getSnapshot()
  for (const row of settings.rows) {
    if (row.options) assert.ok(row.options.map(option => option.id).includes(snapshot[row.field]), row.field)
  }
  assert.equal(typeof settings.store.subscribe, 'function')
  for (const dispose of cleanups) dispose?.()
})
