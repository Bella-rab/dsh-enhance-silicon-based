import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

// Fixture preference store for the shared model row. Keeps the storage key
// main's optimizer used so the existing assertions still describe the flow.
const MODEL_STORAGE_KEY = 'dsh.silicon-based.prompt-optimizer.model'

function createModelPreferences(storage) {
  const normalize = value => {
    if (value === null) return null
    if (!value || typeof value !== 'object') return undefined
    const { provider, model } = value
    if (typeof provider !== 'string' || !provider || typeof model !== 'string' || !model) return undefined
    return { provider, model }
  }
  const same = (left, right) => left === right || left?.provider === right?.provider && left?.model === right?.model
  let snapshot = { model: null }
  const listeners = new Set()
  return {
    getSnapshot: () => snapshot,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    set(next) {
      const model = normalize(next)
      if (model === undefined) return false
      const previous = snapshot
      if (!same(previous.model, model)) snapshot = { model }
      if (model === null) storage.removeItem(MODEL_STORAGE_KEY)
      else storage.setItem(MODEL_STORAGE_KEY, JSON.stringify(model))
      if (snapshot !== previous) for (const notify of listeners) notify()
      return true
    },
  }
}

// Exercises the actual settings bundle with isolated hook state per component.
// This is a callback harness, not a browser or a substitute for visual review.
function mount({ accept = () => true } = {}) {
  const scopes = new Map()
  const timers = new Map()
  let timerId = 0
  let cells
  let cursor = 0
  let path = 'root'
  let dirty = false
  let effects = []
  let nodes = []
  let root
  const cleanups = []
  const storage = new Map()

  function trackEffect(fn, deps) {
    const store = cells
    const index = cursor++
    const previous = store[index]
    if (previous && deps !== undefined && deps.every((value, i) => Object.is(value, previous.deps[i]))) return
    effects.push(() => {
      previous?.dispose?.()
      store[index] = { deps, dispose: fn() }
    })
  }
  const react = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: fn => fn,
    useEffect: trackEffect,
    useLayoutEffect: trackEffect,
    useId: () => `id-${path}`,
    useMemo: fn => fn(),
    useRef(initial) { return cells[cursor++] ??= { current: initial } },
    useState(initial) {
      const store = cells
      const index = cursor++
      if (!(index in store)) store[index] = typeof initial === 'function' ? initial() : initial
      return [store[index], value => {
        store[index] = typeof value === 'function' ? value(store[index]) : value
        dirty = true
      }]
    },
    useSyncExternalStore: (_, read) => read(),
  }

  const window = {
    addEventListener() {}, removeEventListener() {},
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  }
  function load(file) {
    let definition
    vm.runInNewContext(readFileSync(file, 'utf8'), {
      window: { ...window, __ModuleLoader__: { load(value) { definition = value } } },
      document: { addEventListener() {}, removeEventListener() {} },
      setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id },
      clearTimeout(id) { timers.delete(id) },
    })
    return definition.factory(() => react)
  }

  function visit(node, nodePath) {
    if (Array.isArray(node)) return node.forEach((child, index) => visit(child, `${nodePath}/${index}`))
    if (!node || typeof node !== 'object') return
    if (typeof node.type === 'function') {
      const previousCells = cells
      const previousCursor = cursor
      const previousPath = path
      const childPath = `${nodePath}/${node.type.name}`
      if (!scopes.has(childPath)) scopes.set(childPath, [])
      cells = scopes.get(childPath)
      cursor = 0
      path = childPath
      const rendered = node.type(node.props)
      cells = previousCells
      cursor = previousCursor
      path = previousPath
      return visit(rendered, childPath)
    }
    nodes.push(node)
    node.children.forEach((child, index) => visit(child, `${nodePath}/${index}`))
  }

  function refresh() {
    for (let pass = 0; pass < 12; pass++) {
      dirty = false
      effects = []
      nodes = []
      visit(root, 'settings')
      for (const run of effects) run()
      if (!dirty) return
    }
    assert.fail('callback state did not settle')
  }

  const entries = []
  const sections = []
  let service
  function effect(fn) {
    const dispose = fn()
    if (typeof dispose === 'function') cleanups.push(dispose)
    return dispose
  }
  const locale = { register: () => () => {}, bind: () => key => key }
  const form = { getSnapshot: () => ({ status: 'ready', writable: true, value: {} }), subscribe: () => () => {}, set: async () => true }
  const groups = [
    { id: 'other', name: 'Other', models: [{ id: 'second', name: 'Second Model', reasoning: { efforts: [{ id: 'high', name: 'High' }] } }] },
    { id: 'deepseek-account', name: 'DeepSeek Account', models: [{ id: 'flash', name: 'Flash' }] },
  ]
  const remote = { models: { catalog: async () => ({ ok: true, value: { default: groups[1].models[0], groups, failures: [] } }) } }
  const context = {
    locale, effect,
    get: name => name === 'remote.models' ? remote.models : undefined,
    configForms: { get: () => form },
    slots: {
      inject: (_, run) => {
        const dispose = run()
        if (typeof dispose === 'function') cleanups.push(dispose)
        return dispose
      },
      register(options, component) { entries.push({ options, component }); return () => {} },
    },
    provide(name, value) {
      assert.equal(name, 'siliconSettings')
      service = value
      const register = value.registerGeneralSection
      value.registerGeneralSection = section => {
        sections.push(section)
        const row = section.rows[0]
        const save = row.onChange
        row.onChange = next => accept(next) && save(next)
        return register(section)
      }
    },
    inject(deps, run) {
      if (deps.includes('siliconSettings')) run({ effect, siliconSettings: service })
    },
  }
  load(new URL('../packages/settings-silicon-based/client.js', import.meta.url)).apply(context)
  // A minimal business section exercises the shared model row without
  // depending on any particular optimizer plugin implementation.
  const preferences = createModelPreferences(window.localStorage)
  service.registerGeneralSection({
    id: 'fixture-optimizer', order: 60, title: () => 'optimizer',
    store: preferences,
    rows: [{
      field: 'model', control: 'model', label: () => 'modelLabel', hint: () => 'modelHint',
      onChange: model => preferences.set(model),
    }],
  })
  const page = entries.find(entry => entry.options.name === 'settings.section')
  root = page.component({
    t: key => key, useMediaQuery: () => false, useMobile: () => false,
    useDocumentPortal: () => 'portal', useDocumentViewport: () => ({ width: 1024, height: 768 }),
  })
  refresh()

  const classes = name => nodes.filter(node => node.props?.className?.split(' ').includes(name))
  const rows = () => classes('lmp-row')
  const trigger = () => classes('lmp-trigger-setting')[0]
  return {
    section: sections[0], storage, trigger, rows, refresh, classes,
    search: () => nodes.find(node => node.props?.role === 'combobox'),
    dialog: () => nodes.find(node => node.props?.role === 'dialog'),
    async settle() {
      await new Promise(resolve => setImmediate(resolve))
      await new Promise(resolve => setImmediate(resolve))
      refresh()
    },
    flushTimers() { for (const [id, run] of [...timers]) { timers.delete(id); run() } },
    dispose() {
      for (const scope of scopes.values()) for (const cell of scope) cell?.dispose?.()
      for (const dispose of cleanups.reverse()) dispose?.()
    },
  }
}

test('配置页用模型选择器保存优化模型，并可恢复跟随当前模型', async () => {
  const f = mount()
  assert.equal(f.classes('sbc-page').length, 1)
  assert.equal(f.classes('sbc-model-field').length, 1)
  assert.equal(f.classes('sbc-section').length, 2)
  await f.settle()
  assert.match(f.trigger().props['aria-label'], /modelLabel.*modelFollow/)
  assert.ok(f.trigger().props['aria-describedby'])
  assert.equal(f.trigger().props['aria-haspopup'], 'dialog')
  assert.equal(f.trigger().props['aria-expanded'], false)
  f.trigger().props.onClick()
  f.refresh()
  await f.settle()
  assert.equal(f.trigger().props['aria-expanded'], true)
  assert.equal(f.dialog().props.role, 'dialog')
  assert.equal(f.rows().length, 3)
  const second = f.rows().find(row => row.props['aria-label']?.includes('Second Model'))
  assert.ok(second)
  second.props.onClick()
  await f.settle()
  assert.deepEqual(JSON.parse(JSON.stringify(f.section.store.getSnapshot())), { model: { provider: 'other', model: 'second' } })
  assert.deepEqual(JSON.parse(f.storage.get('dsh.silicon-based.prompt-optimizer.model')), { provider: 'other', model: 'second' })
  assert.equal(f.trigger().props['aria-expanded'], false)
  f.flushTimers()
  f.refresh()
  assert.equal(f.dialog(), undefined)
  assert.match(f.trigger().props['aria-label'], /modelLabel.*Other.*Second Model/)
  f.trigger().props.onClick()
  f.refresh()
  await f.settle()
  assert.equal(f.rows()[0].props['role'], 'option')
  assert.equal(f.rows()[0].props['aria-selected'], false)
  f.rows()[0].props.onClick()
  await f.settle()
  assert.equal(f.section.store.getSnapshot().model, null)
  assert.equal(f.storage.has('dsh.silicon-based.prompt-optimizer.model'), false)
  assert.match(f.trigger().props['aria-label'], /modelLabel.*modelFollow/)
  f.dispose()
})

test('方向键可恢复跟随模型，拒绝清除时保留选择和菜单，搜索结果可正常提交', async () => {
  let allowClear = false
  const f = mount({ accept: value => value !== null || allowClear })
  const key = name => {
    f.search().props.onKeyDown({ key: name, preventDefault() {}, stopPropagation() {} })
    f.refresh()
  }
  await f.settle()
  f.trigger().props.onClick()
  await f.settle()
  assert.equal(f.search().props['aria-activedescendant'], f.rows()[0].props.id)
  f.search().props.onChange({ target: { value: 'flash' } })
  f.refresh()
  assert.equal(f.rows().length, 1)
  key('Enter')
  await f.settle()
  assert.equal(f.section.store.getSnapshot().model.model, 'flash')
  f.trigger().props.onClick()
  await f.settle()
  key('ArrowUp')
  assert.equal(f.search().props['aria-activedescendant'], f.rows()[0].props.id)
  key('Enter')
  await f.settle()
  assert.equal(f.trigger().props['aria-expanded'], true)
  assert.equal(f.classes('lmp-error')[0].children[0], 'modelFailed')
  assert.equal(f.section.store.getSnapshot().model.model, 'flash')
  allowClear = true
  key('Enter')
  await f.settle()
  assert.equal(f.trigger().props['aria-expanded'], false)
  assert.equal(f.section.store.getSnapshot().model, null)
  f.dispose()
})

test('目录返回失败、拒绝或同步抛错时能重试，并保留上次成功的目录', async () => {
  const { createModelCatalog } = await import('../packages/settings-silicon-based/src/model-catalog.js')
  const value = { groups: [], failures: [] }
  const success = () => Promise.resolve({ ok: true, value })
  let catalog = success
  const shared = createModelCatalog(() => ({ catalog }))
  await shared.load()
  for (const failure of [
    async () => ({ ok: false, error: { message: 'offline' } }),
    async () => { throw new Error('unreachable') },
    () => { throw new Error('disconnected') },
  ]) {
    catalog = failure
    assert.equal(await shared.load(), null)
    assert.equal(shared.getSnapshot().status, 'error')
    assert.equal(shared.getSnapshot().value, value)
    catalog = success
    assert.equal(await shared.load(), value)
    assert.equal(shared.getSnapshot().status, 'ready')
  }
})

test('目录未加载时快照保持同一引用，避免 useSyncExternalStore 无限重渲染', async () => {
  const { createModelCatalog, createModelDirectory } = await import('../packages/settings-silicon-based/src/model-catalog.js')
  let resolveCatalog
  const catalog = createModelCatalog(() => ({ catalog: () => new Promise(resolve => { resolveCatalog = resolve }) }))
  const directory = createModelDirectory(catalog, {
    readValue: () => null, onChange: () => true, errorText: () => '无法加载',
  })
  // React reads the snapshot repeatedly while the catalog is still idle.
  const first = directory.getSnapshot()
  assert.equal(directory.getSnapshot(), first)
  assert.equal(directory.getSnapshot(), first)
  const stop = directory.subscribe(() => {})
  assert.equal(directory.getSnapshot(), first)
  void directory.load()
  assert.equal(directory.getSnapshot().status, 'loading')
  resolveCatalog({ ok: true, value: { groups: [], failures: [] } })
  await new Promise(resolve => setImmediate(resolve))
  const ready = directory.getSnapshot()
  assert.equal(ready.status, 'ready')
  assert.equal(directory.getSnapshot(), ready)
  stop()
})
