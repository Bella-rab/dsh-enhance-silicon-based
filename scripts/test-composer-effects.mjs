/** Exercise registered atmosphere slots and preferences in the standalone client. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../packages/composer-effects-silicon-based/client.js', import.meta.url), 'utf8')
const storageKey = 'dsh.silicon-based.composer-effects.effect'

function fixture(initial = 'invalid') {
  let definition, dictionaries, subscribe, measure
  const events = new Map()
  const saved = new Map([[storageKey, initial]])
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
    locale: { register(_, value) { dictionaries = value } },
    slots: {
      inject: (_, run) => run(),
      register({ name }, render) { slots[name] = render },
    },
  })
  const settings = (lang = 'zh') => slots['settings.general.item']({ t: key => dictionaries[lang][key] }).children.at(-1).children[0]
  const props = { useMediaQuery: () => false }
  return {
    saved, events, nodes, props, settings, observer, storage: window.localStorage,
    subscribe: listener => subscribe(listener), measure: () => measure(),
    choose: value => settings().props.onChange({ target: { value } }),
    overlay: () => slots['conversation.input.overlay'](props),
    sky: () => slots['conversation.input.dock'](props),
  }
}

test('设置按注册顺序提供双语选项，每项可保存，查看设置不创建粒子', () => {
  const f = fixture()
  const options = lang => f.settings(lang).children[0]
  const ids = lang => Array.from(options(lang), option => option.props.value)
  const available = ids('zh')
  assert.deepEqual(available, ids('en'))
  const existing = ['off', 'snow', 'stars', 'bubbles', 'rain']
  assert.deepEqual(available.filter(id => existing.includes(id)), existing)
  for (const lang of ['zh', 'en']) {
    for (const option of options(lang)) {
      assert.ok(option.children[0]?.trim())
      f.choose(option.props.value)
      assert.equal(f.saved.get(storageKey), option.props.value)
      assert.equal(f.settings(lang).props.value, option.props.value)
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
  assert.equal(f.settings().props.value, 'snow')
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

test('切换特效只绘制当前粒子、载入对应样式，减少动态效果保留选择', () => {
  const f = fixture()
  for (const [mode, count] of [['stars', 20], ['bubbles', 16], ['rain', 24]]) {
    f.choose(mode)
    assert.equal(f.sky(), null)
    const overlay = f.overlay()
    const particles = overlay.children.at(-1).children[0]
    assert.equal(particles.length, count)
    assert.ok(particles.every(node => node.props.className.includes(`sce-${mode}`)))
    const css = overlay.children[0].children[0]
    assert.ok(css.includes(`.sce-${mode}`))
    assert.doesNotMatch(css, /\.sce-frost/)
  }
  f.choose('snow')
  f.props.useMediaQuery = query => query === '(prefers-reduced-motion: reduce)'
  assert.equal(f.overlay(), null)
  assert.equal(f.sky(), null)
  assert.equal(f.nodes.length, 20 + 16 + 24)
  assert.equal(f.settings().props.value, 'snow')
  f.props.useMediaQuery = () => false
  assert.ok(f.overlay() && f.sky())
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
  assert.equal(f.settings().props.value, 'off')
  f.events.get('storage')({ key: storageKey })
  assert.equal(f.settings().props.value, 'snow')
  assert.equal(updates, 2)
  unsubscribe()
  assert.equal(f.events.size, 0)
})
