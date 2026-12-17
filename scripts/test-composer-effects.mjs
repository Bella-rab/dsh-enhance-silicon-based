/** Exercise registered atmosphere slots and preferences in the standalone client. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { Config } from '../packages/config-silicon-based/index.js'

const source = readFileSync(new URL('../packages/composer-effects-silicon-based/client.js', import.meta.url), 'utf8')
const storageKey = 'dsh.silicon-based.composer-effects.environment'
const legacyKey = 'dsh.silicon-based.composer-effects.effect'

function fixture(initial = 'invalid', form = { getSnapshot: () => ({ status: 'ready', value: {} }), subscribe: () => () => {} }) {
  let definition, dictionaries, subscribe, measure, connect, content
  let language = 'zh'
  const events = new Map()
  const saved = new Map([[legacyKey, initial]])
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    addEventListener: (key, handler) => events.set(key, handler),
    removeEventListener(key, handler) { if (events.get(key) === handler) events.delete(key) },
  }
  const nodes = []
  const react = {
    createElement(type, props, ...children) {
      if (type === 'i' || type === 'svg') nodes.push(props.className)
      return { type, props, children }
    },
    useSyncExternalStore(listen, read) { subscribe = listen; return read() },
    useRef: current => ({ current }),
    useId: () => 'effect-description',
    useLayoutEffect(fn) { measure = fn },
  }
  const observer = {}
  class ResizeObserver {
    constructor(resize) { observer.resize = resize }
    observe(card) { observer.card = card }
    disconnect() { observer.card = null }
  }
  vm.runInNewContext(source, { window, ResizeObserver })
  const slots = {}
  definition.factory(() => react).apply({
    effect: run => run(),
    inject([service], run) {
      assert.equal(service, 'siliconSettings')
      connect = form => {
        const disposers = []
        run({
          effect(fn) { disposers.push(fn()) },
          siliconSettings: { form, registerGeneralSection(panel) {
            content = panel.Content
            assert.equal(panel.id, 'composer-effects-silicon-based')
            assert.equal(panel.form, form)
            assert.deepEqual(Array.from(panel.switches, item => item.label()), ['节日氛围'])
            assert.equal(panel.switches[0].hint, undefined)
            return () => { content = undefined }
          } },
        })
        return () => disposers.reverse().forEach(dispose => dispose())
      }
    },
    locale: { register(_, value) { dictionaries = value }, bind: () => key => dictionaries[language][key] },
    slots: {
      inject: (_, run) => run(),
      register({ name }, render) { slots[name] = render },
    },
  })
  assert.equal(slots['settings.general.item'], undefined)
  const disconnect = connect(form)
  const row = (lang = 'zh') => {
    language = lang
    const element = content(props)
    return element.type(element.props)
  }
  const settings = lang => row(lang).children.at(-1)
  const props = { useMediaQuery: () => false }
  return {
    saved, events, nodes, props, settings, observer, disconnect, storage: window.localStorage,
    hint: () => row().children[1].children.find(item => item?.props?.role === 'status')?.children[0] ?? '',
    subscribe: listener => subscribe(listener), measure: () => measure(),
    choose: value => settings().props.onSelect(value),
    overlay: () => slots['conversation.input.overlay'](props),
    sky: () => slots['conversation.input.dock'](props),
  }
}

test('节日开关默认开启，保留已关闭的选择及旧版季节设置', () => {
  assert.equal(Config({}).holiday.get(), true)
  assert.equal(Config({ holiday: false }).holiday.get(), false)
  assert.throws(() => Config({ holiday: 'invalid' }))
  assert.equal(Config({}).seasonal.get(), true)
  assert.equal(Config({ seasonal: false }).seasonal.get(), false)
  assert.throws(() => Config({ seasonal: 'invalid' }))
})

test('旧版效果兼容，移除的效果和原先关闭的季节氛围保持关闭', () => {
  for (const value of ['off', 'snow', 'rain', 'stars', 'bubbles']) {
    const f = fixture(value)
    assert.equal(f.settings().props.selectedId, ['snow', 'rain'].includes(value) ? value : 'off')
    assert.equal(f.saved.has(storageKey), false)
  }
  const f = fixture('rain', { getSnapshot: () => ({ status: 'ready', value: { seasonal: false } }), subscribe: () => () => {} })
  assert.equal(f.settings().props.selectedId, 'off')
  f.choose('rain')
  assert.equal(f.overlay().props['data-sce-effect'], 'rain')
})

test('配置载入和卸载不修改已选环境，仅监听存储变更', () => {
  let snapshot = { status: 'loading' }
  const listeners = new Set()
  const f = fixture('snow', {
    getSnapshot: () => snapshot,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  })
  function update(value, status = 'ready') {
    snapshot = { status, value }
    for (const listener of listeners) listener()
  }
  assert.equal(f.sky(), null)
  assert.equal(f.overlay(), null)
  let changes = 0
  const unsubscribe = f.subscribe(() => changes++)
  update({ seasonal: true })
  assert.equal(changes, 1)
  assert.equal(f.overlay().props['data-sce-effect'], 'snow')
  assert.deepEqual([...f.events.keys()], ['storage'])
  f.choose('off')
  update({ seasonal: false })
  assert.equal(f.sky(), null)
  assert.equal(f.overlay(), null)
  f.choose('rain')
  assert.equal(f.overlay().props['data-sce-effect'], 'rain')
  assert.equal(f.saved.get(storageKey), 'rain')
  f.props.useMediaQuery = () => true
  assert.equal(f.sky(), null)
  assert.match(f.hint(), /减少动态效果/)
  f.props.useMediaQuery = () => false
  f.disconnect()
  assert.equal(listeners.size, 0)
  assert.equal(f.overlay().props['data-sce-effect'], 'rain')
  unsubscribe()
  assert.equal(f.events.size, 0)
})

test('设置按注册顺序提供双语选项，每项可保存，查看设置不创建粒子', () => {
  const f = fixture()
  const options = lang => f.settings(lang).props.items
  const ids = lang => Array.from(options(lang), option => option.id)
  const available = ids('zh')
  assert.deepEqual(available, ids('en'))
  assert.deepEqual(available, ['off', 'snow', 'rain'])
  for (const lang of ['zh', 'en']) {
    for (const option of options(lang)) {
      assert.ok(option.label?.trim())
      f.choose(option.id)
      assert.equal(f.saved.get(storageKey), option.id)
      assert.equal(f.settings(lang).props.selectedId, option.id)
    }
  }
  assert.deepEqual(f.nodes, [])
  for (const id of available) {
    f.choose(id)
    const active = Boolean(f.overlay() || f.sky())
    assert.equal(active, id !== 'off', id)
  }
})

test('无效配置回退到落雪，雪花与角霜分别按需创建并复用', () => {
  const f = fixture()
  assert.equal(f.settings().props.selectedId, 'snow')
  const sky = f.sky()
  assert.equal(sky.props['aria-hidden'], 'true')
  assert.equal(f.nodes.length, 56)
  assert.ok(f.nodes.every(cls => cls === 'sce-flake'))
  const frost = () => f.overlay().children.at(-1).children[0]
  const original = frost()
  assert.equal(original.length, 3)
  for (const svg of original) {
    assert.equal(svg.type, 'svg')
    for (const { props: { d } } of svg.children) {
      assert.match(d, /^M/)
      assert.doesNotMatch(d, /NaN|Infinity/)
    }
  }
  f.choose('off')
  assert.equal(f.overlay(), null)
  assert.equal(f.sky(), null)
  f.choose('snow')
  assert.equal(frost(), original)
  assert.equal(f.sky().children.at(-1).children[0], sky.children.at(-1).children[0])
})

test('雨丝和近景水花按需创建，减少动态效果保留选择', () => {
  const f = fixture()
  f.choose('rain')
  const sky = f.sky()
  const drops = sky.children.at(-1).children[0]
  assert.equal(drops.length, 36)
  assert.equal(drops.filter(node => node.children[0]?.props?.className === 'sce-splash').length, 12)
  assert.ok(drops.every(node => node.props.className.includes('sce-rain')))
  assert.match(sky.children[0].children[0], /@keyframes sce-ripple/)
  assert.equal(f.overlay().children.at(-1).children[0].props.className, 'sce-wet-edge')
  f.props.useMediaQuery = query => query === '(prefers-reduced-motion: reduce)'
  assert.equal(f.overlay(), null)
  assert.equal(f.sky(), null)
  assert.equal(f.nodes.length, 36)
  assert.equal(f.settings().props.selectedId, 'rain')
  f.props.useMediaQuery = () => false
  assert.equal(f.sky().children.at(-1).children[0], drops)
})

test('存储失败仍可关闭，跨窗口同步和高度监听均可释放', () => {
  const f = fixture('snow')
  const root = f.overlay()
  let height
  const card = { offsetHeight: 80 }
  root.props.ref.current = { closest: () => card, style: { setProperty: (_, value) => { height = value } } }
  const dispose = f.measure()
  assert.equal(f.observer.card, card)
  assert.equal(height, '80px')
  f.observer.resize([{ borderBoxSize: [{ blockSize: 128 }] }])
  assert.equal(height, '128px')
  dispose()
  assert.equal(f.observer.card, null)

  let updates = 0
  const unsubscribe = f.subscribe(() => updates++)
  f.storage.setItem = () => { throw new Error('storage full') }
  f.choose('off')
  assert.equal(f.overlay(), null)
  assert.equal(f.sky(), null)
  f.events.get('storage')({ key: 'other' })
  assert.equal(f.settings().props.selectedId, 'off')
  f.events.get('storage')({ key: storageKey })
  assert.equal(f.settings().props.selectedId, 'snow')
  assert.equal(updates, 2)
  unsubscribe()
  assert.equal(f.events.size, 0)
})
