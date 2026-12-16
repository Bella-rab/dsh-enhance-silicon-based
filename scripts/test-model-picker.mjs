/**
 * Renders the bundle's model-picker component with a minimal hook runtime and
 * asserts the panel structure and selection calls. Catches render/logic bugs
 * without a browser. Run: node scripts/test-model-picker.mjs
 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(join(here, '..', 'client.js'), 'utf8')

function createRuntime() {
  const frames = new Map()
  let root = null
  let current = null
  let scheduled = false
  let snapshot = null
  const draw = () => {
    current = null
    snapshot = renderNode(root)
    for (const frame of frames.values()) {
      if (frame.effects.length > 0) {
        const pending = frame.effects
        frame.effects = []
        for (const fn of pending) {
          const cleanup = fn()
          if (typeof cleanup === 'function') frame.cleanups.push(cleanup)
        }
      }
    }
  }
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => { scheduled = false; draw() })
  }
  function renderNode(node) {
    if (node === null || node === undefined || node === false) return node
    if (Array.isArray(node)) return node.map(renderNode)
    if (typeof node !== 'object') return node
    if (typeof node.type === 'function') {
      let frame = frames.get(node.type)
      if (frame === undefined) {
        frame = { hooks: [], index: 0, effects: [], cleanups: [], mounted: false }
        frames.set(node.type, frame)
      }
      frame.index = 0
      const previous = current
      current = frame
      let output
      try { output = node.type({ ...node.props, children: node.children }) } finally { current = previous }
      frame.mounted = true
      return renderNode(output)
    }
    return { type: node.type, props: node.props, children: renderNode(node.children) }
  }
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
    useState(initial) {
      const frame = current
      const slot = frame.index++
      if (!(slot in frame.hooks)) frame.hooks[slot] = typeof initial === 'function' ? initial() : initial
      return [frame.hooks[slot], (next) => {
        frame.hooks[slot] = typeof next === 'function' ? next(frame.hooks[slot]) : next
        schedule()
      }]
    },
    useEffect(fn) {
      const frame = current
      const slot = frame.index++
      if (!(slot in frame.hooks)) { frame.hooks[slot] = true; frame.effects.push(fn) }
    },
    useRef(initial) {
      const frame = current
      const slot = frame.index++
      if (!(slot in frame.hooks)) frame.hooks[slot] = { current: initial }
      return frame.hooks[slot]
    },
    useMemo(fn) { current.index += 1; return fn() },
    useSyncExternalStore(subscribe, getSnapshot) {
      const frame = current
      const slot = frame.index++
      if (!(slot in frame.hooks)) {
        frame.hooks[slot] = true
        subscribe(() => schedule())
      }
      return getSnapshot()
    },
  }
  return {
    React,
    mount(component, props) {
      root = { type: component, props, children: [] }
      draw()
      return () => snapshot
    },
    flush: () => new Promise((resolve) => setTimeout(resolve, 10)),
  }
}

const textOf = (node, out = []) => {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { node.forEach((n) => textOf(n, out)); return out }
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (node && typeof node === 'object' && 'children' in node) textOf(node.children, out)
  return out
}
const findAll = (node, predicate, out = []) => {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((n) => findAll(n, predicate, out)); return out }
  if (predicate(node)) out.push(node)
  if (node.children) findAll(node.children, predicate, out)
  return out
}
const buttons = (node) => findAll(node, (n) => n.type === 'button')
const byName = (node, re) => buttons(node).filter((b) => re.test(textOf(b).join('') + ' ' + (b.props['aria-label'] || '')))

const failures = []
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  (${detail})`}`)
}

const runtime = createRuntime()
let definition = null
const railStorageKey = 'dsh.silicon-based.model-picker.rail-width'
const storage = new Map([[railStorageKey, '240']])
const windowListeners = new Map()
global.window = {
  __ModuleLoader__: { load: (d) => { definition = d } },
  localStorage: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => { storage.set(key, String(value)) },
  },
  addEventListener(type, fn) {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set())
    windowListeners.get(type).add(fn)
  },
  removeEventListener(type, fn) { windowListeners.get(type)?.delete(fn) },
}
global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })
// eslint-disable-next-line no-eval
eval(source)

const mod = definition.factory((id) => {
  if (id === 'react') return runtime.React
  throw new Error('unexpected require: ' + id)
})

const localeDicts = {
  en: {
    title: 'Models', search: 'Search models…', empty: 'No models available.', noResults: 'No matching models.',
    reasoning: 'Effort', loading: 'Loading models…', close: 'Close', failed: 'Could not change the model',
    inUse: 'in use', select: 'Select model', providerAccount: 'DeepSeek Account', providerDefault: 'Default', all: 'All providers', resize: 'Resize',
  },
}
const locale = {
  register() { return () => {} },
  bind: () => (key) => localeDicts.en[key] ?? key,
  resolveText: (t) => String(t),
}

const seatRegistrations = []
const ctx = {
  locale,
  plugin: (definition) => { definition.apply(ctx) },
  effect: (fn) => { fn(); return () => {} },
  get: () => undefined,
  contextMenus: { register: () => () => {} },
  slots: {
    inject: (slot, fn) => { fn(); return () => {} },
    register: (options, component) => {
      if (options.name === 'conversation.input.model') seatRegistrations.push({ options, component })
      return () => {}
    },
  },
}
// modelDirectories is only used inside the slot inject callback, which the mock
// never invokes, so a stub is enough to let the child plugin apply.
ctx.modelDirectories = { directoryFor: () => { throw new Error('not used in test') } }

mod.apply(ctx)
check('注册了模型座位组件', seatRegistrations.length === 1)
check('座位优先级低于官方（-10）', seatRegistrations[0].options.priority === -10, String(seatRegistrations[0].options.priority))
const Seat = seatRegistrations[0].component

// fake directory store
let snapshot = {
  current: { provider: 'p1', model: 'm1', reasoningEffort: 'high' },
  routable: true,
  groups: [
    { id: 'p1', name: 'Provider One', models: [
      { id: 'm1', name: 'Model One', reasoning: { defaultEffort: 'high', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }, { id: 'max', name: 'Max' }] } },
      { id: 'm2', name: 'Model Two' },
      { id: 'ds-flash', name: 'DS Flash 聚合' },
      { id: 'deepseek-trae', name: 'DeepSeek V4.1 Flash · Trae CN' },
      { id: 'minimax-m3.1-flash', name: 'MiniMax-M3.1-Flash · MiniMax Code' },
    ] },
    { id: 'p2', name: 'Provider Two', models: [{ id: 'm3', name: 'Model Three' }] },
  ],
  failures: [], status: 'ready', pending: null, error: null,
}
const listeners = new Set()
const directory = {
  getSnapshot: () => snapshot,
  subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
}
const selections = []
const select = (s) => {
  selections.push(s)
  // Emulate the shared directory publishing an effort-only selection; model
  // switches are left out so the fixture keeps its reasoning-capable model.
  if (s.provider === 'p1' && s.model === 'm1') {
    snapshot = { ...snapshot, current: { ...s } }
    for (const fn of Array.from(listeners)) fn()
  }
  return Promise.resolve({ ok: true })
}
const Fragment = (props) => props.children
const useDocumentPortal = () => Fragment

const view = runtime.mount(Seat, {
  locked: false, directory, load: () => {}, select,
  t: locale.bind('x'), useDocumentPortal,
})
await runtime.flush()

// trigger
let tree = view()
const trigger = buttons(tree).find((b) => b.props['aria-haspopup'] === 'dialog')
check('渲染了模型触发按钮', trigger !== undefined)
const triggerText = trigger ? textOf(trigger).join('') : ''
check('触发按钮显示当前模型', triggerText.includes('Model One'), triggerText)
check('触发按钮显示当前推理等级', triggerText.includes('High'), triggerText)

// open panel
trigger.props.onClick()
await runtime.flush()
tree = view()
const dialog = findAll(tree, (n) => n.props && n.props.role === 'dialog')[0]
check('打开后渲染 dialog', dialog !== undefined)
check('面板带有入场动画类（缓动出现）', dialog.props.className === 'lmp-pop' && dialog.props['data-leaving'] === undefined)
const search = findAll(tree, (n) => n.type === 'input' && n.props.type === 'text')[0]
check('有搜索框', search !== undefined && search.props.placeholder === 'Search models…')
const rowTexts = buttons(tree).map((b) => textOf(b).join('').trim())
check('列出了模型行', rowTexts.includes('Model One') && rowTexts.includes('Model Two'), JSON.stringify(rowTexts))
const rowLogos = findAll(tree, (n) => n.props && n.props.className === 'lmp-logo')
const modelRows = findAll(tree, (n) => n.props && n.props.role === 'menuitemradio')
check('每个模型行都有 logo 占位', rowLogos.length === modelRows.length && rowLogos.length > 0, `${rowLogos.length} vs ${modelRows.length}`)
// Brand matching: a known vendor gets its own mark, an unknown name falls back
// to the neutral placeholder.
const branded = findAll(tree, (n) => n.props && n.props.className === 'lmp-logo' && n.props['data-generic'] === undefined)
check('已知品牌行使用品牌 logo', branded.length === 3, String(branded.length))
const railLabels = findAll(tree, (n) => n.props && n.props.role === 'tab').map((b) => textOf(b).join(''))
check('有全部 + 两个 provider 轨道', railLabels.length === 3, JSON.stringify(railLabels))
check('“全部”标签读作“全部供应商”', railLabels.includes('All providers'), JSON.stringify(railLabels))
check('来源栏展示完整供应商名', railLabels.includes('Provider One') && railLabels.includes('Provider Two'), JSON.stringify(railLabels))
const rail = findAll(tree, (n) => n.props && n.props.className === 'lmp-rail')[0]
check('来源栏使用记住的宽度', rail !== undefined && rail.props.style.width === 240, rail && String(rail.props.style.width))
const resizer = findAll(tree, (n) => n.props && n.props.role === 'separator')[0]
resizer.props.onPointerDown({ preventDefault() {}, clientX: 100 })
for (const fn of Array.from(windowListeners.get('pointermove') ?? [])) fn({ clientX: 160 })
await runtime.flush()
for (const fn of Array.from(windowListeners.get('pointerup') ?? [])) fn()
check('拖动后新宽度写回存储', storage.get(railStorageKey) === '300', storage.get(railStorageKey))
const range = findAll(tree, (n) => n.type === 'input' && n.props.type === 'range')[0]
check('有推理等级滑块', range !== undefined && String(range.props.max) === '2', range && String(range.props.max))
const effortHead = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-label')[0]
check('滑块有“思考强度”标签', effortHead !== undefined && textOf(effortHead).join('') === 'Effort', effortHead && textOf(effortHead).join(''))
const dots = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-dot')
check('滑块按等级渲染刻度点', dots.length === 3, String(dots.length))
const lowBar = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
check('非最高档时整行刻度点保持可见', lowBar !== undefined && lowBar.props['data-max'] === undefined, lowBar && String(lowBar.props['data-max']))

// choose another model
const modelTwo = buttons(tree).find((b) => textOf(b).join('').trim() === 'Model Two')
modelTwo.props.onClick()
await runtime.flush()
check('选中模型调用 select', selections.length === 1 && selections[0].model === 'm2' && selections[0].provider === 'p1', JSON.stringify(selections))

// change effort via slider
tree = view()
const range2 = findAll(tree, (n) => n.type === 'input' && n.props.type === 'range')[0]
range2.props.onPointerDown()
range2.props.onChange({ target: { value: '0.4' } })
await runtime.flush()
const liveLabel = findAll(view(), (n) => n.props && n.props.className === 'lmp-effort-value')[0]
check('拖动时等级名立即跟随（本地预览）', liveLabel !== undefined && textOf(liveLabel).join('') === 'Low', liveLabel && textOf(liveLabel).join(''))
const liveBar = findAll(view(), (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
check('拖动中滑块连续跟随鼠标（不按档位跳）', liveBar !== undefined && liveBar.props.style['--lmp-frac'] === '0.2', liveBar && String(liveBar.props.style['--lmp-frac']))
range2.props.onPointerUp()
await runtime.flush()
const snappedBar = findAll(view(), (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
check('松开后回弹到最近档位', snappedBar !== undefined && snappedBar.props.style['--lmp-frac'] === '0', snappedBar && String(snappedBar.props.style['--lmp-frac']))
check('滑块切换等级调用 select', selections.length === 2 && selections[1].reasoningEffort === 'low', JSON.stringify(selections))

// A catalog refresh (the Host re-saves the default model on every selection and
// that invalidates the catalog) must not repaint a loading row over a list we
// already have, or the list flashes on each effort change.
snapshot = { ...snapshot, status: 'loading' }
for (const fn of Array.from(listeners)) fn()
await runtime.flush()
tree = view()
check('目录刷新时不显示加载行（避免闪动）', !textOf(tree).join('').includes('Loading models…'), textOf(tree).join(''))
check('目录刷新时模型行仍在', buttons(tree).some((b) => textOf(b).join('').includes('Model One')))

// An effort-only selection pending must not disable the model rows.
snapshot = {
  ...snapshot, status: 'selecting',
  pending: { provider: 'p1', model: 'm1', reasoningEffort: 'low' },
}
for (const fn of Array.from(listeners)) fn()
await runtime.flush()
tree = view()
const modelOneRow = buttons(tree).find((b) => textOf(b).join('').trim() === 'Model One')
check('切换思考强度时模型行不禁用', modelOneRow !== undefined && modelOneRow.props.disabled !== true, modelOneRow && String(modelOneRow.props.disabled))
snapshot = { ...snapshot, status: 'ready', pending: null }
for (const fn of Array.from(listeners)) fn()
await runtime.flush()

// Dragging through the last interval keeps the previous level's look; only the
// final stop turns on the top-level gradient/particles.
tree = view()
const lastRange = findAll(tree, (n) => n.type === 'input' && n.props.type === 'range')[0]
lastRange.props.onChange({ target: { value: '1.8' } })
await runtime.flush()
const midBar = findAll(view(), (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
check('最后一段滑动时不提前切换最高档动画', midBar !== undefined && midBar.props['data-max'] === undefined, midBar && String(midBar.props['data-max']))
lastRange.props.onChange({ target: { value: '2' } })
await runtime.flush()
const endBar = findAll(view(), (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
check('滑到最高档末端才出现最高档动画', endBar !== undefined && endBar.props['data-max'] === '', endBar && String(endBar.props['data-max']))
lastRange.props.onPointerCancel()
await runtime.flush()

// The top level shows the full gradient track and the drifting particles.
snapshot = { ...snapshot, current: { provider: 'p1', model: 'm1', reasoningEffort: 'max' } }
for (const fn of Array.from(listeners)) fn()
await runtime.flush()
tree = view()
const maxBar = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-bar')[0]
const particles = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-particle')
check('最高档轨道使用渐变并出现粒子', maxBar !== undefined && maxBar.props['data-max'] === '' && particles.length === 15, String(particles.length))
check('最高档时整行刻度点隐藏（由 data-max 驱动）', maxBar.props['data-max'] === '')
const sizes = particles.map((p) => Number.parseFloat(p.props.style['--lmp-size']))
check('粒子越靠左越小', sizes[0] < sizes[4] && sizes[4] < sizes[particles.length - 1], JSON.stringify(sizes))
const glow = findAll(tree, (n) => n.props && n.props.className === 'lmp-effort-glow')
check('最高档渲染发光层（由 data-max 驱动呼吸）', glow.length === 1)

// Closing animates out before the panel unmounts.
const closeTrigger = buttons(view()).find((b) => b.props['aria-haspopup'] === 'dialog')
closeTrigger.props.onClick()
await runtime.flush()
const leavingDialog = findAll(view(), (n) => n.props && n.props.role === 'dialog')[0]
check('关闭时先播放退场动画再卸载', leavingDialog !== undefined && leavingDialog.props['data-leaving'] === '', leavingDialog && String(leavingDialog.props['data-leaving']))
await new Promise((resolve) => setTimeout(resolve, 180))
await runtime.flush()
check('退场动画结束后面板卸载', findAll(view(), (n) => n.props && n.props.role === 'dialog').length === 0)

// Reopen for the search checks below.
buttons(view()).find((b) => b.props['aria-haspopup'] === 'dialog').props.onClick()
await runtime.flush()

snapshot = { ...snapshot, current: { provider: 'p1', model: 'm1', reasoningEffort: 'high' } }
for (const fn of Array.from(listeners)) fn()
await runtime.flush()

// search filters
tree = view()
const search2 = findAll(tree, (n) => n.type === 'input' && n.props.type === 'text')[0]
search2.props.onChange({ target: { value: 'Three' } })
await runtime.flush()
tree = view()
const filtered = buttons(tree).map((b) => textOf(b).join('').trim())
check('搜索跨 provider 命中 Model Three', filtered.some((t) => t.includes('Model Three')), JSON.stringify(filtered))
check('搜索过滤掉未匹配的 Model One', !filtered.some((t) => t.includes('Model One') && t !== 'Model One· High'), JSON.stringify(filtered))

// ---- search rules (mirroring the shipped @deepseek-ai/dsh-util-text-search) ----
const runSearch = async (text) => {
  const input = findAll(view(), (n) => n.type === 'input' && n.props.type === 'text')[0]
  input.props.onChange({ target: { value: text } })
  await runtime.flush()
  return findAll(view(), (n) => n.props && n.props.role === 'menuitemradio')
    .map((b) => textOf(b).join('').trim())
}
const names = async (text) => await runSearch(text)

const dsHits = await names('ds')
check('"ds" 命中 DS Flash 聚合', dsHits.some((t) => t.includes('DS Flash 聚合')), JSON.stringify(dsHits))
check('"ds" 命中 DeepSeek V4.1 Flash', dsHits.some((t) => t.includes('DeepSeek V4.1 Flash')), JSON.stringify(dsHits))
check('"ds" 不命中 MiniMax-M3.1-Flash · MiniMax Code', !dsHits.some((t) => t.includes('MiniMax-M3.1-Flash')), JSON.stringify(dsHits))
check('"ds" 不命中 Model Two / Model Three', !dsHits.some((t) => t.includes('Model Two') || t.includes('Model Three')), JSON.stringify(dsHits))

const prefixHits = await names('ds flash')
check('多词查询要求每个词都匹配', prefixHits.every((t) => t.includes('flash') || t.includes('Flash')), JSON.stringify(prefixHits))
check('多词查询命中 DS Flash 聚合', prefixHits.some((t) => t.includes('DS Flash 聚合')), JSON.stringify(prefixHits))
check('多词查询排除 MiniMax（"ds" 不匹配）', !prefixHits.some((t) => t.includes('MiniMax')), JSON.stringify(prefixHits))

const miniHits = await names('mini')
check('"mini" 命中 MiniMax（词首子序列）', miniHits.some((t) => t.includes('MiniMax-M3.1-Flash')), JSON.stringify(miniHits))

const codeHits = await names('code')
check('"code" 命中 MiniMax（Code 在词首）', codeHits.some((t) => t.includes('MiniMax-M3.1-Flash')), JSON.stringify(codeHits))
const odxHits = await names('odex')
check('"odex" 不命中（o 不在词首，且非连续子串）', !odxHits.some((t) => t.includes('MiniMax')), JSON.stringify(odxHits))
const lashHits = await names('lash')
check('"lash" 命中（连续子串属于 substring 档）', lashHits.some((t) => t.includes('MiniMax')), JSON.stringify(lashHits))

const descHit = await names('Model Three')
check('精确词命中 Model Three', descHit.some((t) => t.includes('Model Three')), JSON.stringify(descHit))

console.log('')
if (failures.length === 0) { console.log('全部通过'); process.exit(0) }
console.log(`${failures.length} 项失败:`)
for (const f of failures) console.log('  - ' + f)
process.exit(1)
