/** VM unit tests of the registered slot's callbacks, not a browser or DSH session. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../packages/model-picker-silicon-based/client.js', import.meta.url), 'utf8')
const levels = ['Low', 'High', 'Max'].map(name => ({ id: name.toLowerCase(), name }))
const route = { provider: 'deepseek-account', model: 'org/shared' }
const shared = { id: route.model, name: 'DeepSeek Flash', reasoning: { efforts: levels } }
const groups = [
  { id: 'all', name: 'Proxy', models: [
    { ...shared, reasoning: { efforts: levels, defaultEffort: 'high' } },
    { id: 'mini', name: 'MiniMax', description: 'Basic' },
  ] },
  { id: route.provider, name: 'Account', models: [shared] },
  { id: 'empty', name: 'Empty', models: [] },
]

function fixture(overrides = {}) {
  let state = { current: route, pending: null, groups, status: 'ready', failures: [], error: null, ...overrides }
  const calls = []
  let settle, loads = 0
  const directory = {
    store: { getSnapshot: () => state },
    async load() { loads++ },
    select(selection) {
      calls.push({ ...selection })
      assert.equal(state.pending, null, 'only one write at a time')
      state = { ...state, pending: selection, status: 'selecting', error: null }
      return new Promise(resolve => {
        settle = error => {
          state = { ...state, pending: null, ...(error
            ? { status: 'error', error: error.message }
            : { status: 'ready', current: selection }) }
          resolve(error ? { ok: false, error } : { ok: true })
        }
      })
    },
  }

  // Retain local state across explicit callback invocations. No DOM, layout,
  // React scheduler or live service is involved. Timers are never run here.
  const listeners = new Map(), timers = new Set()
  const events = {
    addEventListener(name, fn) { listeners.set(name, fn) },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  let definition, registration, seat
  vm.runInNewContext(source, {
    window: { ...events, __ModuleLoader__: { load(value) { definition = value } } },
    document: events,
    setTimeout(fn) { timers.add(fn); return fn },
    clearTimeout(fn) { timers.delete(fn) },
  })
  let cursor, dirty, effects
  const cells = []
  function onEffect(fn, deps) {
    const i = cursor++, previous = cells[i]
    if (previous && deps.every((value, j) => Object.is(previous.deps[j], value))) return
    effects.push(() => {
      previous?.dispose?.()
      cells[i] = { deps, dispose: fn() }
    })
  }
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useId: () => 'unit',
    useMemo: fn => fn(),
    useSyncExternalStore: (_, read) => read(),
    useEffect: onEffect,
    useLayoutEffect: onEffect,
    useRef(initial) { return cells[cursor++] ??= { current: initial } },
    useState(initial) {
      const i = cursor++
      if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial
      return [cells[i], value => {
        if (!Object.is(cells[i], value)) dirty = true
        cells[i] = value
      }]
    },
  }
  definition.factory(() => react).apply({
    locale: { register() {} }, effect: fn => fn(),
    slots: { inject: (_, fn) => fn(), register(options, component) { registration = options; seat = component } },
    sessions: { subagentAddress: id => id === 'main' ? undefined : { mode: id } },
    modelDirectories: { directoryFor: () => directory },
  })
  const slot = sessionId => seat({ sessionId, ...registration.inject(sessionId) })
  const picker = slot('main')
  const props = {
    ...picker.props, locked: false, t: key => key, useDocumentPortal: () => 'portal',
    useDocumentViewport: () => ({ width: 1024, height: 768 }), useMobile: () => false,
  }
  let nodes
  const visit = node => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== 'object') return
    nodes.push(node)
    node.children.forEach(visit)
  }
  function refresh(patch) {
    state = { ...state, ...patch }
    for (let pass = 0; pass < 6; pass++) {
      cursor = 0
      dirty = false
      effects = []
      nodes = []
      visit(picker.type(props))
      effects.forEach(run => run())
      if (!dirty) return
    }
    assert.fail('callback state did not settle')
  }
  const all = cls => nodes.filter(node => node.props?.className === `lmp-${cls}`)
  const one = cls => all(cls)[0]?.props
  const search = () => nodes.find(node => node.props?.role === 'combobox').props
  const key = (name, target = search(), extra = {}) => {
    target.onKeyDown({ key: name, preventDefault() {}, stopPropagation() {}, ...extra })
    refresh()
  }
  refresh()
  one('trigger').onClick()
  refresh()
  return {
    calls, slot, props, key, all, one, search, refresh, timers, listeners,
    loads: () => loads,
    query(value) { search().onChange({ target: { value } }); refresh() },
    rail(title) { all('pnav').find(node => node.props.title === title).props.onClick(); refresh() },
    step(name) { key(name, one('effort-input')) },
    async settle(error) {
      settle(error)
      // Drain both the Node and VM promise continuations before observing errors.
      await new Promise(resolve => setImmediate(resolve))
      refresh()
    },
    dispose() { for (const cell of cells) cell?.dispose?.() },
  }
}

test('供应商筛选约束同名模型搜索，保留关键词，空结果和输入法确认不提交', () => {
  const f = fixture()
  assert.deepEqual(f.all('pnav').map(n => n.props.title), ['all', 'providerAccount', 'Proxy'])
  f.query(' ｄｓ FLASH ')
  assert.equal(f.all('row').length, 2)
  f.rail('Proxy') // A real provider can have the ID "all".
  assert.equal(f.all('row').length, 1)
  assert.equal(f.one('effort-input'), undefined)
  assert.match(f.one('row')['aria-label'], /Proxy/)
  f.query('absent')
  assert.equal(f.all('row').length, 0)
  f.key('Enter')
  f.query('shared')
  f.key('Enter', f.search(), { nativeEvent: { isComposing: true } })
  f.key('Enter', f.search(), { keyCode: 229 })
  assert.equal(f.calls.length, 0)
  f.key('Enter')
  assert.deepEqual(f.calls, [{ ...route, provider: 'all', reasoningEffort: 'high' }])
})

test('键盘跨组循环选择，待写入时禁用切换，写入失败后可以重试', async () => {
  const f = fixture({ current: null })
  f.key('ArrowUp')
  assert.equal(f.search()['aria-activedescendant'], f.all('row').at(-1).props.id)
  f.key('Enter')
  assert.deepEqual(f.calls, [{ provider: 'all', model: 'mini' }])
  assert.ok(f.all('row').every(node => node.props.disabled))
  f.key('ArrowDown')
  f.key('Enter')
  assert.equal(f.calls.length, 1)
  await f.settle({ code: 'session/writer-held', message: 'writer-held' })
  assert.equal(f.all('error')[0].children[0], 'inUse')
  f.key('ArrowDown')
  f.key('Enter')
  assert.deepEqual(f.calls.at(-1), route)
})

test('快速双击只写一次，切换供应商后使用新模型的档位，再点当前模型不重置强度', async () => {
  const f = fixture()
  const proxy = f.all('row')[1].props
  proxy.onClick()
  proxy.onClick()
  f.refresh()
  assert.equal(f.calls.length, 1)
  assert.ok(f.one('effort-input').disabled)
  await f.settle()
  assert.equal(f.one('effort-input').value, 1)
  assert.match(f.one('trigger').title, /Proxy.*High/)
  f.step('End')
  assert.deepEqual(f.calls.at(-1), { ...route, provider: 'all', reasoningEffort: 'max' })
  await f.settle()
  f.key('Enter')
  assert.equal(f.calls.length, 2)
  assert.equal(f.one('trigger')['aria-expanded'], false)
})

test('默认和第一档可分别选择，一次拖动只提交一次，取消不写入', async () => {
  const f = fixture()
  const input = f.one('effort-input')
  assert.equal(input.max, 3)
  assert.equal(input['aria-valuetext'], 'providerDefault')
  input.onChange({ target: { value: '1.25' } })
  assert.equal(f.calls.length, 0)
  input.onPointerUp()
  input.onLostPointerCapture()
  input.onBlur()
  f.refresh()
  assert.deepEqual(f.calls, [{ ...route, reasoningEffort: 'low' }])
  await f.settle()
  f.step('Home')
  assert.deepEqual(f.calls.at(-1), route)
  await f.settle()
  const slider = f.one('effort-input')
  slider.onChange({ target: { value: '2.8' } })
  slider.onPointerCancel()
  slider.onLostPointerCapture()
  f.refresh()
  assert.equal(f.calls.length, 2)
})

test('连续调档合并至最新选择，支持在写入中回到原值，不产生重试定时器', async () => {
  const f = fixture()
  f.step('ArrowRight')
  f.step('ArrowRight')
  f.step('End')
  assert.equal(f.calls.length, 1)
  assert.equal(f.one('effort-input')['aria-valuetext'], 'Max')
  await f.settle()
  assert.deepEqual(f.calls.map(x => x.reasoningEffort), ['low', 'max'])
  f.step('Home')
  await f.settle()
  assert.deepEqual(f.calls.at(-1), route)
  assert.equal(f.timers.size, 0)
})

test('保存失败会撤销预览和排队值，后续允许手动重试', async () => {
  const f = fixture()
  f.step('ArrowRight')
  f.step('End')
  await f.settle({ code: 'offline', message: 'no connection' })
  assert.equal(f.calls.length, 1)
  assert.equal(f.one('effort-input').value, 0)
  f.step('End')
  assert.deepEqual(f.calls.at(-1), { ...route, reasoningEffort: 'max' })
  await f.settle()
  assert.equal(f.one('error'), undefined)
})

test('锁定、外部切换模型或修改档位顺序后，旧选择作废', async () => {
  for (const change of ['lock', 'switch', 'scale']) {
    const f = fixture()
    f.step('ArrowRight')
    f.step('End')
    if (change === 'lock') {
      f.props.locked = true
      f.refresh()
      assert.ok(f.one('row').disabled && f.one('effort-input').disabled)
      f.one('row').onClick()
      f.step('ArrowRight')
    } else if (change === 'switch') {
      f.refresh({ pending: { ...route, provider: 'all' } })
      assert.equal(f.one('effort-input').disabled, true)
    } else {
      const changed = { ...shared, reasoning: { efforts: [...levels].reverse() } }
      f.refresh({ groups: [{ ...groups[1], models: [changed] }] })
    }
    await f.settle()
    assert.equal(f.calls.length, 1, change)
  }
})

test('目录异常和部分失败可见，不将缺失的模型标为已选', () => {
  const f = fixture({ groups: [], status: 'error', error: 'offline', retainedEffort: 'High' })
  assert.equal(f.one('trigger').title, 'select')
  assert.equal(f.all('error')[0].children[0], 'offline')
  f.all('error')[0].children[1].props.onClick()
  assert.equal(f.loads(), 2)
  f.refresh({ status: 'ready', groups, error: null, failures: [{ id: 'x', name: 'X', message: 'timeout' }] })
  assert.equal(f.all('error')[0].children[0], 'providerFailure')
  assert.match(f.all('error')[0].children[1][0].children[0], /X.*timeout/)
  assert.ok(!f.one('row').disabled)
})

test('键盘调整分栏，窄屏限制和恢复宽度，ARIA 与可调范围一致', () => {
  const f = fixture()
  const bar = () => f.one('resizer')
  assert.equal(bar().tabIndex, 0)
  assert.equal(bar()['aria-controls'], f.one('rail').id)
  f.key('Home', bar())
  assert.equal(bar()['aria-valuenow'], bar()['aria-valuemin'])
  f.key('ArrowRight', bar())
  assert.equal(bar()['aria-valuenow'], 120)
  f.key('End', bar())
  assert.equal(bar()['aria-valuenow'], 360)
  f.props.useDocumentViewport = () => ({ width: 320, height: 600 })
  f.refresh()
  assert.equal(bar()['aria-valuemax'], 136)
  assert.equal(bar()['aria-valuenow'], 136)
  f.props.useDocumentViewport = () => ({ width: 800, height: 600 })
  f.refresh()
  assert.equal(bar()['aria-valuenow'], 360)
  f.key('ArrowLeft', bar())
  assert.equal(bar()['aria-valuenow'], 350)
})

test('只读子代理隐藏选择器，Esc 关闭后重开复位，卸载清理监听器和计时器', () => {
  const f = fixture()
  assert.equal(f.slot('one-shot'), null)
  assert.ok(f.slot('continuable'))
  f.rail('Proxy')
  f.query('mini')
  const escape = () => f.listeners.get('keydown')({ key: 'Escape', preventDefault() {} })
  escape()
  f.refresh()
  assert.equal(f.one('trigger')['aria-expanded'], false)
  f.one('trigger').onClick()
  f.refresh()
  assert.equal(f.search().value, '')
  assert.equal(f.all('row').length, 3)
  assert.equal(f.timers.size, 0)
  escape()
  f.dispose()
  assert.equal(f.timers.size, 0)
  assert.equal(f.listeners.size, 0)
})
