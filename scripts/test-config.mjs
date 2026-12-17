import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { createPanelRegistry } from '../packages/config-silicon-based/src/registry.js'

test('配置项按插件排序，重复注册被拒绝，旧清理函数不移除新面板', () => {
  const panels = createPanelRegistry()
  let changes = 0
  const stop = panels.subscribe(() => changes++)
  const options = { id: 'b', order: 20 }
  const remove = panels.register(options)
  panels.register({ id: 'a', order: 10 })
  assert.deepEqual(panels.getSnapshot().map(p => p.id), ['a', 'b'])
  assert.throws(() => panels.register({ id: 'a' }), /Duplicate/)
  remove()
  stop()
  panels.register(options)
  remove()
  assert.equal(panels.getSnapshot().length, 2)
  assert.equal(changes, 3)
})

function fixture() {
  const writes = [], slots = new Map(), dicts = new Map()
  let service, cursor
  const cells = []
  const snapshot = { status: 'ready', writable: true, value: { holiday: true } }
  const form = {
    getSnapshot: () => snapshot,
    set: async (...args) => { writes.push(args); return true },
    subscribe: () => () => {},
  }
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: current => ({ current }), useLayoutEffect() {},
    useCallback: fn => fn, useId: () => 'test', useSyncExternalStore: (_, read) => read(),
    useState(initial) {
      const index = cursor++
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial
      return [cells[index], value => { cells[index] = typeof value === 'function' ? value(cells[index]) : value }]
    },
  }
  const locale = { register: (name, dict) => dicts.set(name, dict), bind: name => key => dicts.get(name).zh[key] }
  function mount(pkg) {
    let definition
    const source = readFileSync(new URL(`../packages/${pkg}-silicon-based/client.js`, import.meta.url), 'utf8')
    vm.runInNewContext(source, { window: { __ModuleLoader__: { load(v) { definition = v } } } })
    const cleanup = []
    definition.factory(() => react).apply({
      locale, effect: run => run(), configForms: { get: () => form },
      slots: { inject: (_, run) => run(), register: (opts, view) => slots.set(opts.name, view) },
      provide(name, value) { assert.equal(name, 'siliconSettings'); service = value },
      inject([name], run) {
        assert.equal(name, 'siliconSettings')
        run({ siliconSettings: service, effect: fn => cleanup.push(fn()) })
      },
    })
    return () => cleanup.reverse().forEach(dispose => dispose())
  }
  mount('config')
  const page = slots.get('settings.section')({ t: locale.bind('config-silicon-based'), useMediaQuery: () => false })
  function render() {
    cursor = 0
    const nodes = []
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit)
      if (!node || typeof node !== 'object') return
      if (typeof node.type === 'function') return visit(node.type(node.props))
      nodes.push(node)
      node.children.forEach(visit)
    }
    visit(page)
    const tabs = nodes.filter(n => n.props?.role === 'tab')
    const active = tabs.filter(n => n.props['aria-selected'])
    const visible = nodes.filter(n => n.props?.role === 'tabpanel' && !n.props.hidden)
    assert.equal(active.length, 1)
    assert.equal(visible.length, 1)
    assert.equal(visible[0].props.id, active[0].props['aria-controls'])
    assert.equal(visible[0].props['aria-labelledby'], active[0].props.id)
    assert.deepEqual(tabs.filter(n => n.props.tabIndex === 0), active)
    assert.ok(nodes.every(n => n.type !== 'label' && (!n.props?.onClick || n.type === 'button')))
    return {
      tabs, active: active[0].children[0],
      headings: nodes.filter(n => n.type === 'h3').map(n => n.children[0]),
      switches: nodes.filter(n => n.props?.role === 'switch'),
      alert: nodes.find(n => n.props?.role === 'alert'),
      status: nodes.filter(n => n.props?.role === 'status').map(n => n.children[0]).join('\n'),
      dropdown: nodes.find(n => n.props?.['aria-haspopup'] === 'menu'),
      menu: nodes.find(n => n.props?.role === 'menu'),
      choices: nodes.filter(n => n.props?.role === 'menuitemradio'),
      custom: nodes.find(n => n.type === 'input'),
      navigate: nodes.find(n => n.props?.role === 'tablist').props.onKeyDown,
    }
  }
  return { service, render, mount, snapshot, form, writes, slots }
}

test('通用固定在首位，同一插件可同时注册独立标签和分栏，按各自顺序卸载', async () => {
  const { service, render, writes } = fixture()
  assert.equal(render().active, '通用')
  assert.match(render().status, /暂无通用设置/)
  const saved = []
  const makeGroup = (id, order) => ({
    id, order, title: () => id,
    form: {
      subscribe: () => () => {},
      getSnapshot: () => ({ status: 'ready', writable: true, value: { enabled: false } }),
      set: async (...args) => { saved.push([id, ...args]); return true },
    },
    switches: [{ field: 'enabled', label: () => `${id} 开关` }],
  })
  const removeTab = service.registerTab({ id: 'a', order: -1, title: () => '独立' })
  const removeB = service.registerGeneralSection(makeGroup('b', 20))
  const removeA = service.registerGeneralSection(makeGroup('a', 10))
  const removeC = service.registerGeneralSection({ id: 'c', title: () => '自定义', order: 30,
    Content: ({ useMediaQuery }) => ({ type: 'input', props: { disabled: useMediaQuery('test') }, children: [] }),
  })
  assert.throws(() => service.registerGeneralSection(makeGroup('a', 40)), /Duplicate/)
  const { tabs, headings, switches, custom } = render()
  assert.deepEqual(tabs.map(n => n.children[0]), ['通用', '独立'])
  assert.deepEqual(headings, ['a', 'b', '自定义'])
  assert.equal(custom.props.disabled, false)
  const writing = switches[1].props.onClick()
  assert.deepEqual(render().switches.map(n => n.props.disabled), [false, true])
  await writing
  assert.deepEqual(saved, [['b', 'enabled', true]])
  assert.deepEqual(writes, [])
  tabs[1].props.onClick()
  assert.deepEqual(render().headings, [])
  removeA()
  assert.equal(render().active, '独立')
  removeTab()
  assert.equal(render().active, '通用')
  assert.deepEqual(render().headings, ['b', '自定义'])
  removeB()
  removeC()
  assert.match(render().status, /暂无通用设置/)
})

test('方向键循环切换，Home 和 End 跳到首尾，导航不写入设置', () => {
  const { render, mount, writes, service } = fixture()
  mount('model-picker')
  mount('composer-effects')
  service.registerTab({ id: 'extra', title: () => '测试插件', order: 30 })
  let focused = 0
  render().navigate({ key: 'End', ctrlKey: true, preventDefault: () => assert.fail('Ctrl+End belongs to the page') })
  for (const [key, expected] of [['ArrowLeft', 2], ['ArrowRight', 0], ['ArrowRight', 1], ['End', 2], ['Home', 0]]) {
    const { tabs, navigate } = render()
    const buttons = tabs.map((tab, index) => ({ click: tab.props.onClick, focus: () => { focused = index } }))
    let prevented = false
    navigate({ key, currentTarget: { querySelectorAll: () => buttons }, target: buttons[focused], preventDefault: () => { prevented = true } })
    assert.ok(prevented)
    assert.equal(focused, expected)
    assert.equal(render().active, tabs[expected].children[0])
  }
  assert.deepEqual(writes, [])
})

test('环境菜单可用键盘浏览，取消不改选择，选中后收起并返回焦点', () => {
  const { mount, render, writes } = fixture()
  mount('composer-effects')
  const key = (key, extra) => ({ key, nativeEvent: {}, preventDefault() {}, stopPropagation() {}, ...extra })
  const { dropdown } = render()
  assert.equal(dropdown.type, 'button')
  assert.equal(dropdown.props['aria-expanded'], false)
  dropdown.props.onKeyDown(key('ArrowDown'))
  const open = render()
  assert.equal(open.dropdown.props['aria-controls'], open.menu.props.id)
  assert.equal(open.dropdown.props['aria-expanded'], true)
  assert.deepEqual(open.choices.map(row => row.children[0]), ['关闭', '落雪与冰霜', '下雨'])
  assert.deepEqual(open.choices.map(row => row.props['aria-checked']), [false, true, false])
  let focus = 1
  const children = open.choices.map((row, i) => ({ focus: () => { focus = i }, click: row.props.onClick }))
  open.dropdown.props.ref.current = { focus: () => { focus = 'trigger' } }
  for (const [name, expected] of [['End', 2], ['ArrowDown', 0], ['ArrowUp', 2], ['Home', 0], ['Escape', 'trigger']]) {
    open.menu.props.onKeyDown(key(name, { currentTarget: { children }, target: children[focus] }))
    assert.equal(focus, expected)
  }
  assert.equal(render().menu, undefined)
  assert.equal(render().dropdown.children[0], '落雪与冰霜')
  render().dropdown.props.onClick()
  const next = render()
  next.dropdown.props.ref.current = { focus: () => { focus = 'returned' } }
  next.choices[2].props.onClick()
  assert.equal(focus, 'returned')
  assert.equal(render().dropdown.children[0], '下雨')
  assert.equal(render().menu, undefined)
  assert.deepEqual(writes, [])
})

test('氛围仅在通用分栏显示，切换模型选择器不写入，只有 switch 提交对应字段', async () => {
  const { render, mount, snapshot, form, writes, slots } = fixture()
  const removePicker = mount('model-picker')
  const removeEffects = mount('composer-effects')
  const { tabs, headings, switches: [holiday], dropdown } = render()
  const [general, picker] = tabs
  assert.deepEqual(tabs.map(tab => tab.children[0]), ['通用', '模型选择器'])
  assert.deepEqual(headings, ['氛围'])
  assert.equal(holiday.props['aria-label'], '节日氛围')
  assert.equal(holiday.props['aria-describedby'], undefined)
  assert.equal(slots.has('settings.general.item'), false)
  assert.match(dropdown.props['aria-label'], /^环境氛围 /)
  dropdown.props.onClick()
  const open = render()
  open.dropdown.props.ref.current = { focus() {} }
  open.choices[0].props.onClick()
  picker.props.onClick()
  assert.deepEqual(render().headings, [])
  assert.equal(render().switches.length, 0)
  assert.equal(render().dropdown, undefined)
  assert.equal(render().active, '模型选择器')
  general.props.onClick()
  assert.equal(render().dropdown.children[0], '关闭')
  assert.deepEqual(writes, [])
  snapshot.writable = false
  assert.equal(render().switches[0].props.disabled, true)
  assert.match(render().status, /开关.*只读/)
  snapshot.status = 'unavailable'
  assert.equal(render().switches.length, 0)
  assert.match(render().status, /无法读取开关状态/)
  snapshot.status = 'ready'
  snapshot.writable = true
  await render().switches[0].props.onClick()
  assert.deepEqual(writes, [['holiday', false]])
  snapshot.value.holiday = false
  assert.equal(render().switches[0].props['aria-checked'], false)
  assert.equal(render().dropdown.children[0], '关闭')
  let finish
  form.set = () => new Promise(resolve => { finish = resolve })
  const saving = render().switches[0].props.onClick()
  picker.props.onClick()
  assert.equal(render().switches.length, 0)
  general.props.onClick()
  assert.equal(render().switches[0].props.disabled, true)
  picker.props.onClick()
  finish(false)
  await saving
  assert.match(render().alert.children.join(''), /氛围.*未能保存/)
  general.props.onClick()
  assert.equal(render().switches[0].props.disabled, false)
  removeEffects()
  assert.equal(render().active, '通用')
  assert.match(render().status, /暂无通用设置/)
  assert.equal(render().alert, undefined)
  removePicker()
  assert.equal(render().tabs.length, 1)
  assert.equal(writes.length, 1)
})
