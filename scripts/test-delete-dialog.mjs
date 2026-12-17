/** Exercise the registered delete menu and overlay callbacks with an isolated controller and fetch. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../packages/delete-session-silicon-based/client.js', import.meta.url), 'utf8')

function fixture({ current = false, other = {}, payload = { ok: true }, ok = true, offline = false, locale = 'zh' } = {}) {
  const target = { id: 'a', retainedBy: { mainView: Number(current) } }
  const byId = { a: target, ...other, external: { updatedAt: 999 } }
  for (const [id, row] of Object.entries(byId)) row.id = id
  const home = { workspaceId: 'home', sessionIds: ['a', ...Object.keys(other)] }
  const calls = [], opened = [], effects = []
  let client, menu, overlay, dictionary, refreshes = 0
  const ctx = {
    get: key => ctx[key],
    effect: run => run(),
    slots: {
      inject: (_, run) => run(),
      register({ name }, component) { if (name === 'shell.overlay') overlay = component },
    },
    contextMenus: { register(value) { menu = value }, notify(text) { ctx.notice = text } },
    locale: {
      register(_, dictionaries) { dictionary = dictionaries[locale] },
      bind: () => key => dictionary[key],
    },
    sessions: {
      list: { getSnapshot: () => ({ ids: Object.keys(byId), byId, phase: 'ready' }) },
      refresh() { refreshes++ },
    },
    workspaces: { list: { getSnapshot: () => ({
      items: [home, { workspaceId: 'away', sessionIds: ['external'] }], archivedSessionIds: ['archived'], phase: 'ready',
    }) } },
    uiWorkspace: { openSession(id) { opened.push(id); target.retainedBy = {} } },
  }
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(value) { client = value } } },
    fetch: async (route, options) => {
      calls.push({ route, ...options })
      if (offline) throw Error('connection lost /private')
      return { ok, json: async () => typeof payload === 'function' ? payload() : payload }
    },
  })
  client.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props, children }),
    useSyncExternalStore: (_, get) => get(),
    useState: initial => [initial, () => {}],
    useRef: current => ({ current }),
    useLayoutEffect: fn => effects.push(fn),
  })).apply(ctx)
  const action = (sessionId = 'a') => menu.resolve({ sessionId, displayTitle: `Session ${sessionId}` })[0]
  const read = () => {
    const node = overlay()
    if (!node) return null
    effects.length = 0
    const [mask, card] = node.type(node.props).children
    const [content, footer] = card.children
    const [header, body] = content.children
    const [cancel, confirm] = footer.children
    return { card, mask, cancel, confirm, title: header.children[0].children[0],
      subject: body.children[0].children[0], text: body.children[1].children[0], error: body.children[2]?.children[0] }
  }
  action().run()
  return { ctx, target, calls, opened, effects, action, read, submit: () => read().confirm.props.onClick(), refreshes: () => refreshes }
}

test('确认目标、不可恢复提示、默认取消、Tab 循环和 Escape', async () => {
  const f = fixture()
  const { card, cancel, confirm, subject, text } = f.read()
  assert.equal(subject, 'Session a')
  assert.match(text, /不留备份.*无法恢复/)
  const focused = []
  const button = id => ({ focus: () => focused.push(id) })
  const opener = { ...button('opener'), isConnected: true }
  const controls = [button('close'), button('cancel'), button('delete')]
  card.props.ref.current = { ownerDocument: { activeElement: opener }, contains: () => true }
  cancel.props.ref.current = controls[1]
  const [restore] = f.effects.map(run => run())
  const key = (key, target, shiftKey = false, isComposing = false) => card.props.onKeyDown({
    key, shiftKey, target, currentTarget: { querySelectorAll: () => controls }, nativeEvent: { isComposing },
    preventDefault() {}, stopPropagation() {},
  })
  key('Tab', controls[2])
  key('Tab', controls[0], true)
  key('Escape', controls[2], false, true)
  assert.ok(f.read())
  key('Escape', controls[2])
  restore()
  assert.deepEqual(focused, ['cancel', 'close', 'delete', 'opener'])
  assert.equal(f.read(), null)
  await confirm.props.onClick()
  assert.equal(f.calls.length, 0)
})

test('重复点击、再次打开菜单和忙时取消均不改变请求', async () => {
  const f = fixture()
  const { confirm, mask } = f.read()
  f.action('external').run()
  const first = confirm.props.onClick()
  const busy = f.read()
  assert.ok(busy.cancel.props.disabled && busy.confirm.props.disabled)
  mask.props.onClick()
  busy.cancel.props.onClick()
  f.action('external').run()
  assert.equal(f.read().subject, 'Session a')
  await Promise.all([first, confirm.props.onClick(), busy.confirm.props.onClick()])
  assert.equal(f.calls.length, 1)
  const [request] = f.calls
  assert.equal(request.route, 'api/delete-session-silicon-based')
  assert.equal(request.method, 'POST')
  assert.equal(request.headers['content-type'], 'application/json')
  assert.equal(request.headers['x-dsh-delete-session'], '1')
  assert.deepEqual(JSON.parse(request.body), { sessionId: 'a' })
  assert.deepEqual(f.opened, [])
  assert.equal(f.refreshes(), 1)
  assert.equal(f.read(), null)
})

test('优先切换到同工作区最近的普通会话，跳过归档、侧聊、子代理和空白草稿', async () => {
  const f = fixture({ current: true, other: {
    old: { updatedAt: 1 }, recent: { updatedAt: 2 }, blank: { blank: true, updatedAt: 10 },
    archived: { updatedAt: 20 }, side: { origin: 'side', updatedAt: 30 }, child: { origin: 'subagent', updatedAt: 40 },
  } })
  await f.submit()
  assert.deepEqual(f.opened, ['recent'])
  assert.equal(f.calls.length, 1)
})

test('同工作区没有其他会话时等待切换完成，空白目标不能被复用', async () => {
  const f = fixture({ current: true })
  let resolve
  const promise = new Promise(done => { resolve = done })
  f.ctx.uiWorkspace.openWorkspace = async id => {
    assert.equal(id, 'home')
    await promise
    f.target.retainedBy = {}
  }
  const done = f.submit()
  assert.equal(f.calls.length, 0)
  resolve()
  await done
  assert.equal(f.calls.length, 1)
  const blank = fixture({ current: true })
  blank.target.blank = true
  blank.ctx.sessions.create = async options => options.workspaceId === 'home' ? 'new' : 'a'
  await blank.submit()
  assert.deepEqual(blank.opened, ['new'])
  assert.equal(blank.calls.length, 1)
})

test('切换报错、未生效、会话开始运行时均不发送删除请求', async () => {
  for (const open of [() => { throw Error('private') }, async () => { throw Error('private') }, () => {}]) {
    const f = fixture({ current: true, other: { b: {} } })
    f.ctx.uiWorkspace.openSession = open
    await f.submit()
    assert.match(f.read().error, /切换失败/)
    assert.equal(f.calls.length, 0)
  }
  const f = fixture({ current: true })
  f.target.running = true
  await f.submit()
  assert.match(f.read().error, /运行/)
  f.target.running = false
  f.ctx.uiWorkspace.openWorkspace = async () => { f.target.retainedBy = {}; f.target.running = true }
  await f.submit()
  assert.match(f.read().error, /运行/)
  assert.equal(f.calls.length, 0)
})

test('明确拒绝时保留确认，已知错误本地化，未知错误不泄露细节', async () => {
  const refusals = {
    'session-running': /运行/, 'session-locked': /占用/, 'activity-unavailable': /活动/, 'unsafe-path': /安全/,
    'not-found': /未找到/, 'no-storage': /存储/, 'delete-in-progress': /正在删除/, internal: /无法删除/,
  }
  for (const [code, expected] of Object.entries(refusals)) {
    const f = fixture({ ok: false, payload: { ok: false, code, error: '/private/path' } })
    await f.submit()
    assert.match(f.read().error, expected)
    assert.doesNotMatch(f.read().error, /private/)
    assert.ok(f.read().confirm)
  }
})

test('断连、非法响应或 HTTP 与返回值矛盾时只能关闭并核对，不重发', async () => {
  for (const options of [{ offline: true }, { ok: false }, { payload: { ok: false } }, { payload: { ok: 1 } }, { payload: null },
    { payload: () => { throw Error('/private') } }]) {
    const f = fixture({ ...options, locale: 'en' })
    const original = f.read().confirm
    await original.props.onClick()
    const result = f.read()
    assert.equal(result.title, 'Deletion not confirmed')
    assert.match(result.text, /Refresh the session list/)
    assert.doesNotMatch(result.text, /private/)
    assert.equal(result.confirm, null)
    await original.props.onClick()
    result.cancel.props.onClick()
    assert.equal(f.read(), null)
    assert.equal(f.calls.length, 1)
    assert.equal(f.refreshes(), 0)
  }
})

test('删除后列表未同步或部分文件未清理只显示结果，旧回调和菜单无法重发', async () => {
  for (const flags of [{ open: true, archived: false }, { cleanupPending: true }]) {
    const f = fixture({ payload: { ok: true, ...flags } })
    f.ctx.sessions.refresh = () => new Promise(() => {})
    const original = f.read().confirm
    await original.props.onClick()
    const result = f.read()
    assert.equal(result.title, '消息已删除')
    assert.match(result.text, flags.cleanupPending ? /清理/ : /未同步/)
    assert.equal(result.confirm, null)
    result.cancel.props.onClick()
    assert.equal(f.action(), undefined)
    await original.props.onClick()
    assert.equal(f.calls.length, 1)
  }
})

test('刷新失败独立提示，不影响已确认的删除', async () => {
  const f = fixture()
  f.ctx.sessions.refresh = () => { throw Error('/private') }
  await f.submit()
  assert.equal(f.read(), null)
  assert.match(f.ctx.notice, /已删除.*刷新失败/)
  assert.equal(f.calls.length, 1)
})
