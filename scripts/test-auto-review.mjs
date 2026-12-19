import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { dictionaries as configDictionaries } from '../packages/settings-silicon-based/src/locale.js'
import {
  AUTO_REVIEW_PRESET, FULL_ACCESS_PRESET, advanceAutoReviewConfirmation, needsPermissionConfirmation,
} from '../packages/settings-silicon-based/src/permission-logic.js'

const PREFERENCE_KEY = 'dsh.silicon-based.settings.skip-auto-review-confirmation'

const CATALOG = {
  options: [
    { value: 'read-only', name: 'read-only' },
    { value: 'workspace-write', name: 'workspace-write' },
    { value: FULL_ACCESS_PRESET, name: FULL_ACCESS_PRESET },
    { value: AUTO_REVIEW_PRESET, name: AUTO_REVIEW_PRESET },
  ],
  defaultOptions: [],
  defaultPreset: 'read-only',
}

const ACCESS_DICTIONARY = {
  'mode': 'Access mode, current: {name}',
  'close': 'Close',
  'preset.readOnly': 'Read Only',
  'preset.workspaceWrite': 'Workspace Write',
  'preset.fullAccess': 'Full access',
  'confirm.title': 'Enable Full access?',
  'confirm.description': 'Full access risk.',
  'confirm.acknowledge': 'I understand the risks',
  'confirm.cancel': 'Cancel',
  'confirm.enable': 'Enable Full access',
  'auto.label': 'Auto review',
  'auto.badge': 'EXP',
  'auto.description': 'Auto review description.',
  'auto.confirm.title': 'Confirm enabling Auto review (experimental)?',
  'auto.confirm.description': 'Auto review risk.',
  'auto.confirm.acknowledge': 'I understand these risks and want to continue',
  'auto.confirm.enable': 'Enable Auto review',
}

function interpolate(text, params) {
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (match, key) => (
    Object.hasOwn(params, key) ? String(params[key]) : match))
}

function createDocument() {
  const listeners = new Map()
  const document = {
    activeElement: null,
    listeners,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(listener)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    emit(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event)
    },
  }
  return document
}

function createReactRuntime(document) {
  const hooks = []
  let cursor = 0
  let pending = []

  function currentCell(init) {
    const index = cursor++
    if (!(index in hooks)) hooks[index] = init()
    return hooks[index]
  }

  function textOf(node) {
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node === 'object') return textOf(node.children)
    return ''
  }

  function walk(node, visit) {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child, visit)
      return
    }
    visit(node)
    walk(node.children, visit)
  }

  const fakeNodes = new WeakMap()
  function fakeFor(node) {
    let fake = fakeNodes.get(node)
    if (fake !== undefined) return fake
    const label = textOf(node)
    fake = {
      label,
      isConnected: true,
      focus() {
        document.activeElement = fake
      },
      contains(target) {
        return target === fake
      },
      getAttribute() {
        return null
      },
    }
    fakeNodes.set(node, fake)
    return fake
  }

  function attachRefs(node) {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) attachRefs(child)
      return
    }
    const ref = node.props?.ref
    if (typeof ref === 'function') ref(fakeFor(node))
    else if (ref !== null && typeof ref === 'object') ref.current = fakeFor(node)
    attachRefs(node.children)
  }

  const Fragment = Symbol('Fragment')
  const React = {
    Fragment,
    createElement(type, props, ...children) {
      return {
        type,
        props: props ?? {},
        children: children.length === 0 ? undefined
          : children.length === 1 ? children[0] : children,
      }
    },
    useId() {
      cursor++
      return 'sbc-perm-test'
    },
    useRef(initial) {
      return currentCell(() => ({ current: initial }))
    },
    useState(initial) {
      const cell = currentCell(() => ({
        value: typeof initial === 'function' ? initial() : initial,
      }))
      return [cell.value, (next) => {
        cell.value = typeof next === 'function' ? next(cell.value) : next
      }]
    },
    useCallback(fn) {
      cursor++
      return fn
    },
    useEffect(fn, deps) {
      const index = cursor++
      let cell = hooks[index]
      if (cell === undefined) {
        cell = { deps: undefined, cleanup: undefined, initialized: false }
        hooks[index] = cell
      }
      const changed = !cell.initialized || deps === undefined || deps.some((dep, at) => !Object.is(dep, cell.deps?.[at]))
      if (!changed) return
      pending.push(() => {
        if (typeof cell.cleanup === 'function') cell.cleanup()
        cell.cleanup = fn()
        cell.deps = deps
        cell.initialized = true
      })
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      cursor++
      return getSnapshot()
    },
  }

  function render(component, props) {
    cursor = 0
    pending = []
    const tree = component(props)
    attachRefs(tree)
    for (const effect of pending) effect()
    return tree
  }

  return { React, render, textOf, walk }
}

function createClient({ skip = false } = {}) {
  const localStorage = new Map()
  if (skip) localStorage.set(PREFERENCE_KEY, 'true')
  const document = createDocument()
  const runtime = createReactRuntime(document)
  let definition

  const window = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
    localStorage: {
      getItem(key) { return localStorage.get(key) ?? null },
      setItem(key, value) { localStorage.set(key, String(value)) },
    },
    addEventListener() {},
    removeEventListener() {},
  }

  const context = vm.createContext({ window, document, console, setTimeout, clearTimeout })
  new vm.Script(readFileSync(new URL('../packages/settings-silicon-based/client.js', import.meta.url), 'utf8'), {
    filename: 'settings-silicon-based/client.js',
  }).runInContext(context)

  const dictionaries = new Map([
    ['settings-silicon-based', configDictionaries],
    ['permission.access', { zh: ACCESS_DICTIONARY }],
  ])
  const locale = {
    register(namespace, dictionary) {
      dictionaries.set(namespace, dictionary)
      return () => { dictionaries.delete(namespace) }
    },
    bind(namespace) {
      return (key, params) => {
        const entry = dictionaries.get(namespace)
        const table = entry?.zh ?? entry?.en ?? entry ?? {}
        return interpolate(table[key] ?? key, params)
      }
    },
  }

  const slots = new Map()
  const commands = []
  const generation = { id: 1 }

  const session = {
    async command(line) {
      commands.push(line)
      return { ok: true, value: { matched: true } }
    },
  }
  const sessions = {
    binding(id) { return id === 's1' ? { session } : undefined },
    scope(id) { return id === 's1' ? {} : undefined },
  }
  const generationStore = {
    getSnapshot: () => generation,
    subscribe() { return () => {} },
  }
  const connection = { generation: generationStore }
  const remote = {
    permissionPresets: {
      catalog() { return Promise.resolve({ ok: true, value: CATALOG }) },
    },
    $on() { return () => {} },
  }
  const popupState = {
    open: false,
    command: null,
    status: 'ready',
    options: [],
    search: '',
    searchLabels: null,
    active: 0,
    submitting: false,
    confirming: null,
    acknowledged: false,
    error: null,
  }
  const popupCalls = []
  const popup = {
    state: {
      getSnapshot: () => popupState,
      subscribe() { return () => {} },
    },
    acknowledge(value) {
      popupCalls.push(['acknowledge', value])
      popupState.acknowledged = value
    },
    confirm() {
      popupCalls.push(['confirm', popupState.confirming?.id])
      popupState.confirming = null
      popupState.submitting = true
    },
  }
  const commandUi = { popupFor() { return popup } }

  const slotsService = {
    inject(_name, fn) { return fn() },
    register(options, component) {
      if (!slots.has(options.name)) slots.set(options.name, [])
      slots.get(options.name).push({ options, component })
      return () => {}
    },
  }

  const ctx = {
    locale,
    effect: fn => fn(),
    slots: slotsService,
    provide() {},
    get() { return undefined },
    inject(deps, run) {
      const names = Array.isArray(deps) ? deps : [deps]
      if (names.includes('theme')) return
      if (!names.includes('commandUi')) return
      const child = Object.assign(Object.create(ctx), {
        commandUi, sessions, connection, remote,
      })
      run(child)
    },
  }

  const mod = definition.factory(id => {
    if (id !== 'react') throw new Error(`Unexpected runtime dependency ${id}`)
    return runtime.React
  })
  mod.apply(ctx)

  const settingsSlot = slots.get('settings.section')?.[0]
  const page = settingsSlot?.component({ t: locale.bind('settings-silicon-based') })
  const sections = page?.props?.sections

  return {
    runtime, document, localStorage, slots, commands, popup, popupCalls, sections, locale,
    async flush() {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

function all(runtime, tree, predicate) {
  const found = []
  runtime.walk(tree, node => { if (predicate(node)) found.push(node) })
  return found
}

function one(runtime, tree, predicate, label = 'node') {
  const found = all(runtime, tree, predicate)
  assert.equal(found.length, 1, `expected one ${label}, got ${found.length}`)
  return found[0]
}

function permissionUi(client, { selection = { currentValue: 'workspace-write' }, locked = false } = {}) {
  const registration = client.slots.get('conversation.input.permission')?.[0]
  assert.ok(registration, 'permission slot was shadowed')
  const injected = registration.options.inject('s1')
  const props = {
    locked,
    select: injected.select,
    t: client.locale.bind('permission.access'),
    usePermissionCatalog: selector => selector(injected.hooks.permissionCatalog.getSnapshot()),
    useProjection: key => key === 'permissions' ? selection : undefined,
    useDocumentPortal: () => 'portal',
  }
  function render() {
    return client.runtime.render(registration.component, props)
  }
  return { render }
}

test('needsPermissionConfirmation preserves Full access and only skips opted-in Auto review', () => {
  assert.equal(needsPermissionConfirmation(AUTO_REVIEW_PRESET, false), true)
  assert.equal(needsPermissionConfirmation(AUTO_REVIEW_PRESET, true), false)
  assert.equal(needsPermissionConfirmation(FULL_ACCESS_PRESET, true), true)
  assert.equal(needsPermissionConfirmation('workspace-write', true), false)
})

test('advanceAutoReviewConfirmation acknowledges and confirms only the Auto review slash gate', () => {
  function popup(confirming, acknowledged = false) {
    let state = {
      open: true, command: 'permission', status: 'ready', options: [], search: '', searchLabels: null,
      active: 0, submitting: false, confirming: confirming === null ? null : { id: confirming },
      acknowledged, error: null,
    }
    const calls = []
    return {
      calls,
      state: { getSnapshot: () => state },
      acknowledge(value) { calls.push(['acknowledge', value]); state = { ...state, acknowledged: value } },
      confirm() {
        calls.push(['confirm', state.confirming?.id])
        state = { ...state, confirming: null, submitting: true }
      },
    }
  }

  const auto = popup(AUTO_REVIEW_PRESET)
  assert.equal(advanceAutoReviewConfirmation(auto), true)
  assert.deepEqual(auto.calls, [['acknowledge', true], ['confirm', AUTO_REVIEW_PRESET]])

  const already = popup(AUTO_REVIEW_PRESET, true)
  assert.equal(advanceAutoReviewConfirmation(already), true)
  assert.deepEqual(already.calls, [['confirm', AUTO_REVIEW_PRESET]])

  const full = popup(FULL_ACCESS_PRESET)
  assert.equal(advanceAutoReviewConfirmation(full), false)
  assert.deepEqual(full.calls, [])

  const idle = popup(null)
  assert.equal(advanceAutoReviewConfirmation(idle), false)
  assert.deepEqual(idle.calls, [])
})

test('自动审查偏好默认关闭，设置行可写入并反映到共享偏好', async () => {
  const client = createClient()
  await client.flush()
  const panels = client.sections.getSnapshot()
  const panel = panels.find(item => item.id === 'settings-silicon-based-auto-review')
  assert.ok(panel, 'auto-review setting panel is registered')
  assert.equal(panel.order, 40)
  assert.equal(panel.title(), '自动审查')
  assert.equal(panel.rows.length, 1)
  const row = panel.rows[0]
  assert.equal(row.field, 'skipAutoReviewConfirmation')
  assert.equal(row.label(), '关闭[自动审查]确认弹窗')
  assert.equal(row.hint(), '我已知晓风险，干掉烦人的弹窗。')
  assert.equal(panel.store.getSnapshot().skipAutoReviewConfirmation, false)

  row.onChange(true)
  assert.equal(panel.store.getSnapshot().skipAutoReviewConfirmation, true)
  assert.equal(client.localStorage.get(PREFERENCE_KEY), 'true')

  row.onChange(false)
  assert.equal(panel.store.getSnapshot().skipAutoReviewConfirmation, false)
})

test('「关闭[自动审查]确认弹窗」关闭时，composer 选择自动审查仍显示风险确认', async () => {
  const client = createClient()
  await client.flush()
  const ui = permissionUi(client)
  let tree = ui.render()
  const trigger = one(client.runtime, tree, node => node.props?.['aria-haspopup'] === 'menu', 'trigger')
  assert.equal(trigger.props['aria-expanded'], false)
  trigger.props.onClick()
  tree = ui.render()
  const items = all(client.runtime, tree, node => node.props?.role === 'menuitemradio')
  assert.equal(items.length, 4)
  assert.equal(client.runtime.textOf(items[3]).replace(/\s/g, ''), 'AutoreviewEXP')
  items[3].props.onClick()
  tree = ui.render()

  const confirmation = all(client.runtime, tree, node => typeof node.type === 'function'
    && node.props?.title === ACCESS_DICTIONARY['auto.confirm.title'])
  assert.equal(confirmation.length, 1)
  assert.equal(confirmation[0].props.acknowledged, false)
  assert.equal(confirmation[0].props.confirmLabel, ACCESS_DICTIONARY['auto.confirm.enable'])
  assert.deepEqual(client.commands, [])

  confirmation[0].props.onAcknowledgedChange(true)
  tree = ui.render()
  const next = all(client.runtime, tree, node => typeof node.type === 'function'
    && node.props?.title === ACCESS_DICTIONARY['auto.confirm.title'])[0]
  next.props.onConfirm()
  tree = ui.render()
  assert.deepEqual(client.commands, ['/permission auto'])
})

test('风险确认的启用按钮必须在勾选后才可用，取消按钮始终可用', async () => {
  const client = createClient()
  await client.flush()
  const ui = permissionUi(client)
  let tree = ui.render()
  one(client.runtime, tree, node => node.props?.['aria-haspopup'] === 'menu', 'trigger').props.onClick()
  tree = ui.render()
  all(client.runtime, tree, node => node.props?.role === 'menuitemradio')[3].props.onClick()
  tree = ui.render()
  const confirmation = all(client.runtime, tree, node => typeof node.type === 'function'
    && node.props?.title === ACCESS_DICTIONARY['auto.confirm.title'])[0]
  assert.ok(confirmation)

  const dialogRuntime = createReactRuntime(createDocument())
  let acknowledged = false
  const props = {
    ...confirmation.props,
    acknowledged,
    disabled: false,
    onAcknowledgedChange: value => { acknowledged = value },
    onCancel() {},
    onConfirm() {},
  }
  let dialogTree = dialogRuntime.render(confirmation.type, props)
  const buttonWithText = text => all(dialogRuntime, dialogTree, node => node.type === 'button'
    && dialogRuntime.textOf(node).trim() === text)
  assert.equal(buttonWithText(ACCESS_DICTIONARY['auto.confirm.enable'])[0].props.disabled, true)
  assert.equal(buttonWithText(ACCESS_DICTIONARY['confirm.cancel'])[0].props.disabled, undefined)

  const checkbox = all(dialogRuntime, dialogTree, node => node.type === 'input'
    && node.props?.type === 'checkbox')[0]
  checkbox.props.onChange({ currentTarget: { checked: true } })
  assert.equal(acknowledged, true)

  dialogTree = dialogRuntime.render(confirmation.type, { ...props, acknowledged: true })
  assert.equal(buttonWithText(ACCESS_DICTIONARY['auto.confirm.enable'])[0].props.disabled, false)
})

test('「关闭[自动审查]确认弹窗」开启后，composer 直接提交自动审查且完全权限仍需确认', async () => {
  const client = createClient({ skip: true })
  await client.flush()
  const ui = permissionUi(client)
  let tree = ui.render()
  one(client.runtime, tree, node => node.props?.['aria-haspopup'] === 'menu', 'trigger').props.onClick()
  tree = ui.render()
  let items = all(client.runtime, tree, node => node.props?.role === 'menuitemradio')
  items[3].props.onClick()
  tree = ui.render()
  assert.equal(all(client.runtime, tree, node => typeof node.type === 'function'
    && String(node.props?.title).includes('Auto review')).length, 0)
  assert.deepEqual(client.commands, ['/permission auto'])

  // Wait for the optimistic pick to settle before reopening the menu.
  await client.flush()
  tree = ui.render()
  one(client.runtime, tree, node => node.props?.['aria-haspopup'] === 'menu', 'trigger').props.onClick()
  tree = ui.render()
  items = all(client.runtime, tree, node => node.props?.role === 'menuitemradio')
  items[2].props.onClick()
  tree = ui.render()
  const full = all(client.runtime, tree, node => typeof node.type === 'function'
    && node.props?.title === ACCESS_DICTIONARY['confirm.title'])
  assert.equal(full.length, 1)
  assert.equal(full[0].props.acknowledged, false)
  assert.deepEqual(client.commands, ['/permission auto'])
  full[0].props.onAcknowledgedChange(true)
  tree = ui.render()
  const confirm = all(client.runtime, tree, node => typeof node.type === 'function'
    && node.props?.title === ACCESS_DICTIONARY['confirm.title'])[0]
  confirm.props.onConfirm()
  await client.flush()
  assert.deepEqual(client.commands, ['/permission auto', `/permission ${FULL_ACCESS_PRESET}`])
})

test('菜单支持方向键、Home、End 和 Esc，打开时聚焦当前权限', async () => {
  const client = createClient({ skip: true })
  await client.flush()
  const ui = permissionUi(client)
  let tree = ui.render()
  const trigger = one(client.runtime, tree, node => node.props?.['aria-haspopup'] === 'menu', 'trigger')
  trigger.props.onClick()
  tree = ui.render()
  assert.equal(client.document.activeElement?.label.startsWith('Workspace Write'), true)

  const menu = one(client.runtime, tree, node => node.props?.role === 'menu', 'menu')
  const event = key => ({ key, target: client.document.activeElement, preventDefault() {}, stopPropagation() {} })
  menu.props.onKeyDown(event('ArrowDown'))
  assert.equal(client.document.activeElement?.label.startsWith('Full access'), true)
  menu.props.onKeyDown(event('End'))
  assert.equal(client.document.activeElement?.label.includes('Auto review'), true)
  menu.props.onKeyDown(event('Home'))
  assert.equal(client.document.activeElement?.label.startsWith('Read Only'), true)
  menu.props.onKeyDown(event('ArrowUp'))
  assert.equal(client.document.activeElement?.label.includes('Auto review'), true)

  client.document.emit('keydown', {
    key: 'Escape', preventDefault() {}, stopPropagation() {},
  })
  tree = ui.render()
  assert.equal(all(client.runtime, tree, node => node.props?.role === 'menuitemradio').length, 0)
  assert.equal(client.document.activeElement?.label.startsWith('Workspace Write'), true)
})

test('「关闭[自动审查]确认弹窗」开启后，/permission 自动确认自动审查，完全权限仍需确认', async () => {
  const client = createClient({ skip: true })
  await client.flush()
  const overlay = client.slots.get('conversation.input.overlay')
    ?.find(entry => entry.options.id === 'settings-silicon-based-auto-review-confirmation')
  assert.ok(overlay, 'slash confirmation watcher is registered')
  const injected = overlay.options.inject('s1')
  assert.equal(injected.popup, client.popup)

  Object.assign(client.popup.state.getSnapshot(), {
    open: true, command: 'permission', confirming: { id: AUTO_REVIEW_PRESET }, acknowledged: false, submitting: false,
  })
  client.runtime.render(overlay.component, { popup: injected.popup })
  assert.deepEqual(client.popupCalls, [['acknowledge', true], ['confirm', AUTO_REVIEW_PRESET]])
  assert.equal(client.popup.state.getSnapshot().confirming, null)

  const full = createClient({ skip: true })
  await full.flush()
  const fullOverlay = full.slots.get('conversation.input.overlay')
    .find(entry => entry.options.id === 'settings-silicon-based-auto-review-confirmation')
  Object.assign(full.popup.state.getSnapshot(), {
    open: true, command: 'permission', confirming: { id: FULL_ACCESS_PRESET }, acknowledged: false, submitting: false,
  })
  full.runtime.render(fullOverlay.component, { popup: fullOverlay.options.inject('s1').popup })
  assert.deepEqual(full.popupCalls, [])
  assert.deepEqual(full.popup.state.getSnapshot().confirming, { id: FULL_ACCESS_PRESET })

  const off = createClient()
  await off.flush()
  const offOverlay = off.slots.get('conversation.input.overlay')
    .find(entry => entry.options.id === 'settings-silicon-based-auto-review-confirmation')
  Object.assign(off.popup.state.getSnapshot(), {
    open: true, command: 'permission', confirming: { id: AUTO_REVIEW_PRESET }, acknowledged: false, submitting: false,
  })
  off.runtime.render(offOverlay.component, { popup: offOverlay.options.inject('s1').popup })
  assert.deepEqual(off.popupCalls, [])
  assert.equal(off.popup.state.getSnapshot().acknowledged, false)
})
