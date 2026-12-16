/**
 * Renders the Client half's delete dialog with a minimal hook runtime and
 * asserts the visible strings. Catches the "t used as an object" class of bug.
 * Run: node scripts/test-client-dialog.mjs
 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(join(here, '..', 'client.js'), 'utf8')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- fake locale service: real register + translate + fallback semantics ----
function createLocale(active) {
  const dicts = new Map()
  const listeners = new Set()
  return {
    active,
    getSnapshot() { return { active: this.active, revision: 1 } },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    setActive(next) { this.active = next; for (const fn of [...listeners]) fn() },
    register(ns, localeOrDicts, maybeDict) {
      const pairs = typeof localeOrDicts === 'string'
        ? [[localeOrDicts, maybeDict]]
        : Object.entries(localeOrDicts)
      if (!dicts.has(ns)) dicts.set(ns, new Map())
      for (const [locale, dict] of pairs) dicts.get(ns).set(locale.toLowerCase(), dict)
      return () => { for (const [locale] of pairs) dicts.get(ns).delete(locale.toLowerCase()) }
    },
    bind(ns) {
      return (key) => {
        for (const locale of [String(this.active).toLowerCase(), 'en']) {
          const value = dicts.get(ns)?.get(locale)?.[key]
          if (value !== undefined) return value
        }
        return key
      }
    },
  }
}

// ---- minimal hook runtime: real per-component hook frames, rerender on setState ----
function createRuntime() {
  const frames = new Map()
  let root = null
  let current = null
  let scheduled = false
  let snapshot = null

  const draw = () => {
    current = null
    snapshot = renderNode(root)
    // Flush effects queued during this pass (mount only for each frame).
    for (const frame of frames.values()) {
      if (frame.effects.length > 0) {
        const pending = frame.effects
        frame.effects = []
        for (const fn of pending) fn()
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
        frame = { hooks: [], index: 0, effects: [], mounted: false }
        frames.set(node.type, frame)
      }
      frame.index = 0
      const previous = current
      current = frame
      let output
      try { output = node.type(node.props) } finally { current = previous }
      if (!frame.mounted) frame.mounted = true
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
  }

  return {
    React,
    mount(component, props) {
      root = { type: component, props, children: [] }
      draw()
      return () => snapshot
    },
    flush: () => new Promise((resolve) => setTimeout(resolve, 5)),
  }
}

function textOf(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { node.forEach((n) => textOf(n, out)); return out }
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (node && typeof node === 'object' && 'children' in node) textOf(node.children, out)
  return out
}


function findByRole(node, role, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((n) => findByRole(n, role, out)); return out }
  if (node.props && node.props.role === role) out.push(node)
  if (node.children) findByRole(node.children, role, out)
  return out
}

function findButtons(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((n) => findButtons(n, out)); return out }
  if (node.type === 'button') out.push(node)
  if (node.children) findButtons(node.children, out)
  return out
}

const failures = []
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  (${detail})`}`)
}

// ---- load the client bundle ----
const runtime = createRuntime()
let definition = null
const fetchCalls = []
global.window = {
  __ModuleLoader__: { load: (d) => { definition = d } },
  addEventListener() {},
  removeEventListener() {},
}
global.fetch = async (url, init) => {
  fetchCalls.push({ url, init })
  timeline.push('fetch')
  return { ok: true, status: 200, json: async () => ({ ok: true }) }
}

// eslint-disable-next-line no-eval
eval(source)

check('模块 id', definition !== null && definition.id === 'dsh-enhance-silicon-based')

const mod = definition.factory((id) => {
  if (id === 'react') return runtime.React
  throw new Error('unexpected require: ' + id)
})
check('inject 含 contextMenus', mod.inject.includes('contextMenus'))
check('inject 含 locale', mod.inject.includes('locale'))

const locale = createLocale('zh')
const menuRegistrations = []
const slotRegistrations = []
let overlayComponent = null
let refreshCount = 0
// The delete flow reads both registries and the workspace navigator.
let sessionList = { ids: [], byId: {} }
let workspaceList = { items: [], archivedSessionIds: [], pinnedSessionIds: [] }
const opened = []
const timeline = []
let startedSessions = 0

const sessionsService = {
  list: { getSnapshot: () => sessionList },
  refresh: async () => { refreshCount += 1 },
}
const workspacesService = { list: { getSnapshot: () => workspaceList } }
const uiWorkspace = {
  openSession: (sessionId) => { timeline.push(`open:${sessionId}`); opened.push(sessionId) },
  startSession: () => { timeline.push('start'); startedSessions += 1 },
}
const services = { sessions: sessionsService, workspaces: workspacesService, uiWorkspace }

const ctx = {
  locale,
  // Child plugin mounting (the model picker); the mock runs its apply eagerly.
  plugin: (definition) => { definition.apply(ctx) },
  effect: (fn) => { fn(); return () => {} },
  get: (name) => services[name],
  contextMenus: { register: (c) => { menuRegistrations.push(c); return () => {} } },
  slots: {
    inject: (slot, fn) => { fn(); return () => {} },
    register: (options, component) => {
      slotRegistrations.push({ options, component })
      if (options.name === 'shell.overlay') overlayComponent = component
      return () => {}
    },
  },
}

mod.apply(ctx)

check('注册了会话菜单项', menuRegistrations.length === 1 && menuRegistrations[0].target === 'session')
check('注册了 shell.overlay 对话框', overlayComponent !== null)

// Mount the overlay once; its effect subscribes to the pending store, the same
// way React keeps the component mounted across the menu gesture.
const overlay = runtime.mount(overlayComponent, {})
await runtime.flush()
check('未请求时不渲染对话框', overlay() === null)

// ---- trigger the menu action ----
const actions = menuRegistrations[0].resolve({ sessionId: 'sess-1', displayTitle: '嘎嘎嘎嘎' })
check('菜单项只有一个动作', actions.length === 1, String(actions.length))
check('菜单项 label 已本地化', actions[0].label === '删除会话', actions[0].label)
check('菜单项 danger=true（红色）', actions[0].danger === true)
check('菜单项 order 在归档之后', menuRegistrations[0].order > 600, String(menuRegistrations[0].order))
actions[0].run()
await runtime.flush()

// ---- render the dialog ----
const tree = overlay()
const texts = textOf(tree)
console.log('  渲染文字:', JSON.stringify(texts))

check('标题已渲染', texts.includes('删除这个会话？'))
check('正文已渲染', texts.includes('它的消息记录会从磁盘移除，界面上无法撤销。'))
check('显示会话标题', texts.includes('嘎嘎嘎嘎'))
check('取消按钮有文字', texts.includes('取消'))
check('删除按钮有文字', texts.includes('删除'))
check('没有 undefined 文本', !texts.some((t) => t.includes('undefined')), JSON.stringify(texts))

const allButtons = findButtons(tree)
const closeButton = allButtons.find((b) => b.props['aria-label'] === '关闭')
const footerButtons = allButtons.filter((b) => !b.props['aria-label'])
check('对话框有 3 个按钮（关闭 + 取消 + 删除）', allButtons.length === 3, String(allButtons.length))
check('关闭按钮存在且有可访问名称', closeButton !== undefined)
check('关闭按钮渲染了图标', closeButton !== undefined && findButtons(closeButton.children?.[0] ?? {}).length === 0 && Boolean(closeButton.children?.[0]),
  JSON.stringify(closeButton?.children?.[0]?.type))
check('底部只有 2 个按钮', footerButtons.length === 2, String(footerButtons.length))
const buttons = footerButtons
check('取消按钮文字', textOf(buttons[0]).join('') === '取消', JSON.stringify(textOf(buttons[0])))
check('删除按钮文字', textOf(buttons[1]).join('') === '删除', JSON.stringify(textOf(buttons[1])))
check('删除按钮是红色实心', String(buttons[1].props.style.background).includes('--dsw-alias-state-error-primary'), buttons[1].props.style.background)
check('删除按钮文字用前景色', String(buttons[1].props.style.color).includes('--dsw-alias-label-primary-foreground'), buttons[1].props.style.color)
check('删除按钮无描边盒阴影', buttons[1].props.style.boxShadow === undefined, String(buttons[1].props.style.boxShadow))
check('取消按钮仍是描边', String(buttons[0].props.style.boxShadow).includes('inset'), buttons[0].props.style.boxShadow)

const dialogs = findByRole(tree, 'dialog')
const hoverBtn = buttons[1]
hoverBtn.props.onMouseEnter?.()
await runtime.flush()
const hoveredTree = overlay()
const hoveredDelete = findButtons(hoveredTree).find((b) => textOf(b).join('') === '删除')
check('悬停时仍是红色实心', String(hoveredDelete?.props.style.background).includes('--dsw-alias-state-error-primary'), String(hoveredDelete?.props.style.background))
check('悬停时加暗色滤镜', String(hoveredDelete?.props.style.filter).includes('brightness'), String(hoveredDelete?.props.style.filter))
hoveredDelete?.props.onMouseLeave?.()
await runtime.flush()

check('存在 role=dialog 的元素', dialogs.length === 1, String(dialogs.length))
const dialogStyle = dialogs[0].props.style
check('对话框底色是 bg-layer-2（白底）', String(dialogStyle.background).includes('--dsw-alias-bg-layer-2'), dialogStyle.background)
check('对话框没有用 bg-overlay（灰底）', !String(dialogStyle.background).includes('--dsw-alias-bg-overlay'), dialogStyle.background)
check('对话框用面板圆角 token', String(dialogStyle.borderRadius).includes('--dsw-radius-panel'), dialogStyle.borderRadius)
check('对话框用宿主阴影 token', String(dialogStyle.boxShadow).includes('--dsw-elevation-prominent'), dialogStyle.boxShadow)
check('对话框宽度 min(380px,100%)', String(dialogStyle.width) === 'min(380px, 100%)', dialogStyle.width)

const masks = tree.children.filter((n) => n && n.props && String(n.props.style?.background || '').includes('--dsw-alias-bg-mask-1'))
check('遮罩用宿主 mask token', masks.length === 1, String(masks.length))

// ---- confirm: fetch called, dialog closes, list refreshed ----
buttons[1].props.onClick()
await sleep(30)
check('确认时调用了删除接口', fetchCalls.length === 1, String(fetchCalls.length))
check('请求方法为 POST', fetchCalls[0]?.init?.method === 'POST')
check('请求体带 sessionId', fetchCalls[0]?.init?.body === JSON.stringify({ sessionId: 'sess-1' }), fetchCalls[0]?.init?.body)
check('确认后关闭对话框', overlay() === null)
check('确认后刷新会话列表', refreshCount === 1, String(refreshCount))

// ---- english locale ----
locale.setActive('en')
const actionsEn = menuRegistrations[0].resolve({ sessionId: 'sess-2', displayTitle: 'quack' })
check('英文菜单项', actionsEn[0].label === 'Delete session', actionsEn[0].label)
actionsEn[0].run()
await runtime.flush()
const enTexts = textOf(overlay())
console.log('  英文渲染文字:', JSON.stringify(enTexts))
check('英文标题', enTexts.includes('Delete this session?'))
check('英文按钮', enTexts.includes('Cancel') && enTexts.includes('Delete'))

// ---- failure path keeps the dialog open with a message ----
global.fetch = async () => ({ ok: false, status: 409, json: async () => ({ ok: false, error: '会话正在使用中' }) })
locale.setActive('zh')
menuRegistrations[0].resolve({ sessionId: 'sess-3', displayTitle: 'live' })[0].run()
await runtime.flush()
findButtons(overlay()).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
const errorTexts = textOf(overlay())
console.log('  失败渲染文字:', JSON.stringify(errorTexts))
check('失败时显示错误信息', errorTexts.some((t) => t.includes('无法删除该会话') && t.includes('会话正在使用中')), JSON.stringify(errorTexts))
check('失败后对话框仍开着', overlay() !== null)

// ---- deleting the Session this window shows: switch away first, then remove ----
const cancelDialog = async () => {
  const cancel = findButtons(overlay()).find((b) => ['取消', 'Cancel'].includes(textOf(b).join('')))
  cancel?.props.onClick()
  await runtime.flush()
}
await cancelDialog()

global.fetch = async (url, init) => {
  fetchCalls.push({ url, init })
  timeline.push('fetch')
  return { ok: true, status: 200, json: async () => ({ ok: true }) }
}

sessionList = {
  ids: ['sess-open', 'sess-other'],
  byId: {
    'sess-open': { sessionId: 'sess-open', retainedBy: { mainView: 1 }, updatedAt: 100, blank: false },
    'sess-other': { sessionId: 'sess-other', retainedBy: { recentViews: 1 }, updatedAt: 200, blank: false },
  },
}
workspaceList = {
  items: [{ workspaceId: 'w1', sessionIds: ['sess-open', 'sess-other'] }],
  archivedSessionIds: [],
  pinnedSessionIds: [],
}
timeline.length = 0
opened.length = 0
const beforeOpenCase = fetchCalls.length

menuRegistrations[0].resolve({ sessionId: 'sess-open', displayTitle: 'Open me' })[0].run()
await runtime.flush()
const openTree = overlay()
findButtons(openTree).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
check('先切换到最近的另一个会话', opened.length === 1 && opened[0] === 'sess-other', JSON.stringify(opened))
check('切换发生在删除请求之前', timeline.join('|') === 'open:sess-other|fetch', timeline.join('|'))
check('切换后仍然删除原会话', JSON.parse(fetchCalls.at(-1).init.body).sessionId === 'sess-open', fetchCalls.at(-1).init.body)
check('删除请求只发一次', fetchCalls.length === beforeOpenCase + 1, String(fetchCalls.length - beforeOpenCase))
check('成功删除后关闭对话框', overlay() === null)

// ---- the only Session: the view needs a fresh one ----
sessionList = { ids: ['solo'], byId: { solo: { sessionId: 'solo', retainedBy: { mainView: 1 }, updatedAt: 1 } } }
workspaceList = { items: [], archivedSessionIds: [], pinnedSessionIds: [] }
opened.length = 0
startedSessions = 0
menuRegistrations[0].resolve({ sessionId: 'solo' })[0].run()
await runtime.flush()
findButtons(overlay()).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
check('唯一会话时开一个新会话接管视图', startedSessions === 1 && opened.length === 0, `open=${opened.length} start=${startedSessions}`)

// ---- a Session this window does not show: no navigation ----
sessionList = {
  ids: ['parked', 'shown'],
  byId: {
    parked: { sessionId: 'parked', retainedBy: {}, updatedAt: 10 },
    shown: { sessionId: 'shown', retainedBy: { mainView: 1 }, updatedAt: 20 },
  },
}
opened.length = 0
menuRegistrations[0].resolve({ sessionId: 'parked' })[0].run()
await runtime.flush()
findButtons(overlay()).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
check('未显示的会话不切换视图', opened.length === 0, JSON.stringify(opened))

// ---- work in flight is refused before any navigation ----
sessionList = {
  ids: ['busy'],
  byId: { busy: { sessionId: 'busy', retainedBy: { mainView: 1 }, running: true, updatedAt: 5 } },
}
opened.length = 0
const beforeBusy = fetchCalls.length
menuRegistrations[0].resolve({ sessionId: 'busy' })[0].run()
await runtime.flush()
findButtons(overlay()).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
check('运行中的会话不切换也不请求', opened.length === 0 && fetchCalls.length === beforeBusy, `open=${opened.length} fetch=${fetchCalls.length - beforeBusy}`)
check('运行中的会话给出本地化说明', textOf(overlay()).some((t) => t.includes('这个会话还在运行')), JSON.stringify(textOf(overlay())))
await cancelDialog()

// ---- a Host refusal code the Client could not predict ----
global.fetch = async () => ({ ok: false, status: 409, json: async () => ({ ok: false, code: 'session-running', error: 'This session is still running.' }) })
sessionList = { ids: [], byId: {} }
menuRegistrations[0].resolve({ sessionId: 'ghost' })[0].run()
await runtime.flush()
findButtons(overlay()).find((b) => textOf(b).join('') === '删除').props.onClick()
await sleep(30)
const hostRefusal = textOf(overlay())
check('宿主拒绝代码换成中文文案', hostRefusal.some((t) => t.includes('这个会话还在运行')) && !hostRefusal.some((t) => t.includes('This session')), JSON.stringify(hostRefusal))

console.log('')
if (failures.length === 0) {
  console.log('全部通过')
  process.exit(0)
}
console.log(`${failures.length} 项失败:`)
for (const f of failures) console.log('  - ' + f)
process.exit(1)
