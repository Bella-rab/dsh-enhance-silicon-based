import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'
import { applyBody, createFlow, fileImpact, finish, MODES, NS, unavailable, validPreview } from '../packages/rewind-silicon-based/src/flow.js'
import { dictionaries, impactLabel, successLabel } from '../packages/rewind-silicon-based/src/locale.js'

const settings = { enabled: true, showButton: true, refill: true, defaultMode: 'conversation', trackFiles: true }
const file = { path: 'a.js', kind: 'modify', added: 3, removed: 1, conflict: false, diff: '+hello' }
const preview = { text: 'hello', role: 'user', turns: 2, files: [file], token: 'exact',
  hasAttachments: false, incomplete: false, canRewind: true }
const message = { role: 'user', sessionId: 'old', messageId: 'msg' }
const request = { ...message, preview, draft: { text: '' } }

function fixture(t, { text = '', otherText = '', attachmentIds = [], respond } = {}) {
  const calls = [], opened = [], channels = [], sent = []
  let current = 'old', refreshed = 0, persisted = 0, focused = 0
  const state = value => ({ draft: value, draftRev: 0, attachmentIds: [], occurrences: [], phase: 'plain' })
  const drafts = { old: { ...state(text), attachmentIds }, target: state(otherText) }
  const session = { getSnapshot: () => ({ removed: false }) }
  const bindings = Object.fromEntries(Object.keys(drafts).map(id => [id, { session, sessionId: id, ctx: id }]))
  const ctx = {
    sessions: {
      binding: id => bindings[id],
      refresh: async () => { refreshed++ },
      list: { getSnapshot: () => ({ ids: ['target'] }) },
      retainInfo: id => ({ getSnapshot: () => ({ retainedBy: { mainView: Number(id === current) } }) }),
    },
    uiWorkspace: { openSession(id) { opened.push(id); current = id } },
    conversation: { input: {
      for: id => ({ state: { getSnapshot: () => drafts[id] }, setDraft: value => { drafts[id].draft = value }, focus() { focused++ } }),
      requestDraftInitialization(binding, { prompt, whenDraftExists }) {
        const target = drafts[binding.sessionId]
        assert.equal(whenDraftExists, 'replace')
        target.draft = prompt ?? ''
        return 'applied'
      },
    } },
  }
  const original = { fetch: globalThis.fetch, channel: globalThis.BroadcastChannel, raf: globalThis.requestAnimationFrame }
  globalThis.BroadcastChannel = class {
    constructor(name) { assert.equal(name, NS); channels.push(this) }
    postMessage(value) { sent.push(value) }
    close() { this.closed = true }
  }
  globalThis.requestAnimationFrame = callback => callback()
  globalThis.fetch = async (route, options) => {
    const body = JSON.parse(options.body)
    calls.push({ route, options, body })
    const payload = respond ? await respond(body) : body.action === 'preview'
      ? { ok: true, preview } : { ok: true, sessionId: 'target', draft: 'original message' }
    return { ok: payload.ok, json: async () => payload }
  }
  const flow = createFlow(ctx, { getSnapshot: () => settings })
  const dispose = flow.start()
  t.after(() => {
    dispose()
    globalThis.fetch = original.fetch
    globalThis.BroadcastChannel = original.channel
    if (original.raf === undefined) delete globalThis.requestAnimationFrame
    else globalThis.requestAnimationFrame = original.raf
  })
  const open = () => flow.open({ ...message, inputActions: { persistDraft() { persisted++ } } })
  return { ctx, flow, open, calls, drafts, opened, channels, sent, dispose,
    counts: () => ({ refreshed, persisted, focused }) }
}

test('仅注册两种消息操作和弹窗，不注册历史选择器、命令或快捷键', async () => {
  const bundle = await build({ write: false, bundle: true, external: ['react'], format: 'iife', globalName: 'client',
    loader: { '.css': 'text' }, entryPoints: ['packages/rewind-silicon-based/src/main.js'] })
  const plugin = vm.runInNewContext(`${bundle.outputFiles[0].text}\nclient.default`, { clearTimeout, require: id => { assert.equal(id, 'react'); return {} } })
  const names = [], cleanup = []
  plugin.apply({
    effect: fn => cleanup.push(fn()), inject() {}, configForms: { get: () => ({}) },
    locale: { register(ns) { assert.equal(ns, NS) } },
    slots: { inject: (_, install) => install(), register: options => names.push(options.name) },
  })
  assert.deepEqual(names, ['conversation.chat.user-actions', 'conversation.chat.assistant-actions', 'shell.overlay'])
  for (const dispose of cleanup) dispose?.()
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  for (const lang of Object.values(dictionaries)) for (const key of MODES) assert.ok(lang[key])
  assert.match(dictionaries.zh.permanent, /永久删除.*无法撤销/)
  assert.match(dictionaries.zh.attachments, /另存/)
})

test('弹窗仅保留两种回溯，按操作显示风险和文件差异', async () => {
  const bundle = await build({ write: false, bundle: true, external: ['react'], format: 'iife', globalName: 'dialog',
    entryPoints: ['packages/rewind-silicon-based/src/dialog.js'] })
  const react = {
    useId: () => 'test', useRef: () => ({}), useLayoutEffect() {}, useMemo: fn => fn(),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    createElement(type, props, ...children) {
      if (typeof type === 'function') return type(props)
      const text = children.flat(Infinity).filter(value => typeof value === 'string').join(' ')
      return type === 'small' ? `[${text}]` : text
    },
  }
  const render = vm.runInNewContext(`${bundle.outputFiles[0].text}\ndialog.RewindDialog`, { require: () => react })
  const show = (defaultMode, overrides, draft = '') => render({
    settings: { ...settings, defaultMode }, flow: {},
    state: { ...request, phase: 'ready', preview: { ...preview, untracked: true, ...overrides }, draft: { text: draft } },
    t: (key, args) => dictionaries.zh[key].replace('{count}', args?.count),
  })
  const first = show('conversation', { files: [] })
  for (const mode of MODES) assert.ok(first.includes(dictionaries.zh[mode]))
  assert.deepEqual(MODES, ['both', 'conversation'])
  assert.doesNotMatch(first, /仅回溯代码|回到发送前|回填原文|压缩|摘要|总结|收费/)
  assert.match(show('both', { files: [] }), /回溯对话和代码\s+\[没有可恢复的文件。\]\s+仅回溯对话/)
  assert.match(first, /永久删除 2 轮对话，无法撤销/)
  assert.doesNotMatch(first, /没有可恢复|命令行|检查点/)
  assert.doesNotMatch(show('conversation'), /文件变化/)
  assert.match(show('both', { hasAttachments: true }), /文件变化.*命令行.*还原修改.*另存.*永久删除/)
  const conflict = show('both', { files: [file, { ...file, path: 'b', conflict: true }] })
  assert.equal(conflict.match(/跳过/g).length, 1)
  assert.doesNotMatch(show('conversation', {}, 'existing'), /回到发送前|保留草稿/)
  const overwrite = show('conversation', {}, 'existing')
  assert.match(overwrite, /将用原消息覆盖当前草稿/)
  assert.match(overwrite, /复制草稿/)
  assert.doesNotMatch(show('conversation', {}, ''), /将用原消息覆盖当前草稿/)
  assert.doesNotMatch(show('conversation', { role: 'assistant' }, 'existing'), /将用原消息覆盖当前草稿/)
  assert.match(show('conversation', { role: 'assistant' }), /保留这条回复/)
})

test('拒绝角色不匹配、缺少权限字段或令牌的预览', () => {
  assert.ok(validPreview(preview, 'user'))
  assert.ok(!validPreview(preview, 'assistant'))
  for (const value of [{ canRewind: undefined }, { token: '' }, { turns: -1 }, { files: [{ ...file, conflict: null }] }]) {
    assert.ok(!validPreview({ ...preview, ...value }, 'user'))
  }
})

test('仅允许对话和联合回溯，拒绝其它模式', () => {
  for (const mode of ['files', 'before', 'after']) assert.equal(applyBody(request, { mode }, settings), null)
  for (const mode of MODES) {
    const result = applyBody(request, { mode, skipConflicts: true }, settings)
    const expected = { action: 'apply', sessionId: 'old', messageId: 'msg', mode, token: 'exact' }
    assert.deepEqual(result, expected)
  }
  const allow = (diff, prefs = {}, draft = {}) => MODES.filter(mode => !unavailable(mode, { ...preview, ...diff }, { ...settings, ...prefs }, draft))
  assert.deepEqual(allow({ incomplete: true }), ['conversation'])
  assert.deepEqual(allow({ files: [] }), ['conversation'])
  assert.deepEqual(allow({ canRewind: false }), [])
  assert.deepEqual(allow({}, { trackFiles: false }), ['conversation'])
  assert.deepEqual(allow({}, {}, { blocked: true }), [])
  assert.deepEqual(allow({}, { enabled: false }), [])
})

test('部分冲突必须主动跳过，全部冲突禁止恢复，不能误动会话', () => {
  const conflict = { ...file, path: 'b.js', conflict: true }
  const data = { ...request, preview: { ...preview, files: [file, conflict] } }
  assert.equal(applyBody(data, { mode: 'both' }, settings), null)
  assert.equal(applyBody(data, { mode: 'both', skipConflicts: true }, settings).skipConflicts, true)
  assert.equal(unavailable('both', { ...preview, files: [conflict] }, settings, {}), 'allConflicts')
})

test('确认区从正向差异计算逆向操作，完成时仅统计实际恢复和跳过的文件', () => {
  const t = (key, args) => dictionaries.zh[key].replace('{count}', args?.count)
  const impact = fileImpact([file, file, { ...file, kind: 'delete' }, { ...file, kind: 'add' }, { ...file, kind: 'add', conflict: true }])
  assert.equal(impactLabel(t, impact), '删除新增文件 1 个，还原修改 2 个，找回已删文件 1 个')
  assert.equal(successLabel(t, { impact }), '已回溯对话，已恢复 4 个文件，跳过 1 个冲突文件')
  assert.equal(successLabel(t, {}), '已回溯对话')
  assert.equal(impactLabel(t, fileImpact([file])), '还原修改 1 个')
})

test('重复确认仅提交一次，刷新目录，切换会话，回填后聚焦，同步消息仅含 ID', async t => {
  const f = fixture(t)
  await f.open()
  const ready = f.flow.get()
  assert.equal(ready.phase, 'ready')
  const first = f.flow.apply(ready, { mode: 'conversation' })
  f.flow.dismiss()
  assert.equal(f.flow.get().phase, 'applying')
  await Promise.all([first, f.flow.apply(ready, { mode: 'conversation' }), f.open()])
  assert.deepEqual(f.calls.map(item => item.body.action), ['preview', 'apply'])
  for (const { route, options } of f.calls) {
    assert.equal(route, `api/${NS}`)
    assert.equal(options.method, 'POST')
    assert.deepEqual(options.headers, { 'content-type': 'application/json', 'x-dsh-rewind': '1' })
  }
  assert.deepEqual(f.opened, ['target'])
  assert.equal(f.drafts.target.draft, 'original message')
  assert.deepEqual(f.counts(), { refreshed: 1, focused: 1, persisted: 0 })
  assert.deepEqual(f.sent, [{ from: 'old', to: 'target' }])
  assert.equal(f.flow.get().phase, 'toast')
})

test('有草稿时用原消息覆盖，成功后清空原草稿', async t => {
  const f = fixture(t, { text: 'unsent' })
  await f.open()
  await f.flow.apply(f.flow.get(), { mode: 'both' })
  assert.equal(f.drafts.target.draft, 'original message')
  assert.equal(f.drafts.old.draft, '')
  assert.equal(f.counts().persisted, 1)
})

test('目标已有草稿时也用原消息覆盖', async t => {
  const f = fixture(t, { text: 'unsent', otherText: 'protected' })
  await f.open()
  await f.flow.apply(f.flow.get(), { mode: 'conversation' })
  assert.equal(f.drafts.target.draft, 'original message')
  assert.equal(f.drafts.old.draft, '')
  assert.equal(f.flow.get().phase, 'toast')
})

test('无法填入原消息时给出可复制的恢复文本', async t => {
  const f = fixture(t)
  await f.open()
  f.ctx.conversation.input.requestDraftInitialization = () => 'blocked'
  await f.flow.apply(f.flow.get(), { mode: 'conversation' })
  assert.equal(f.flow.get().recovery, 'original message')
  assert.ok(f.flow.get().notices.includes('fillBlocked'))
})

test('覆盖草稿后回填失败时恢复文本同时包含原消息和草稿', async t => {
  const f = fixture(t, { text: 'unsent' })
  await f.open()
  f.ctx.conversation.input.requestDraftInitialization = () => 'blocked'
  await f.flow.apply(f.flow.get(), { mode: 'conversation' })
  assert.equal(f.flow.get().recovery, 'original message\n\nunsent')
  assert.ok(f.flow.get().notices.includes('fillBlocked'))
})

test('从助手消息回溯时迁移草稿，不丢失未发送文字', async t => {
  const f = fixture(t, { text: 'unsent' })
  await f.open()
  await finish(f.ctx, { ...f.flow.get(), preview: { ...preview, role: 'assistant' } }, { sessionId: 'target', draft: 'ignore' }, settings)
  assert.equal(f.drafts.target.draft, 'unsent')
})

test('预览后修改草稿或添加附件时停止写入', async t => {
  const f = fixture(t)
  await f.open()
  f.drafts.old.attachmentIds.push('attachment')
  await f.flow.apply(f.flow.get(), { mode: 'conversation' })
  assert.equal(f.flow.get().code, 'draft')
  assert.equal(f.calls.length, 1)
})

test('过期预览和丢失的写入响应均不得重试写入', async t => {
  const f = fixture(t, { respond: async body => {
    if (body.action === 'preview') return { ok: true, preview }
    throw Error('/private')
  } })
  const opening = f.open()
  f.flow.dismiss()
  await opening
  assert.equal(f.flow.get(), null)
  await f.open()
  const ready = f.flow.get()
  await f.flow.apply(ready, { mode: 'both' })
  assert.equal(f.flow.get().code, 'unconfirmed')
  await f.flow.apply(ready, { mode: 'both' })
  assert.equal(f.calls.length, 3)
  assert.deepEqual(f.opened, [])
})

test('写入无响应时解除等待，状态为待核实，不重复发送', async t => {
  const f = fixture(t, { respond: body => body.action === 'preview' ? { ok: true, preview } : new Promise(() => {}) })
  await f.open()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const applying = f.flow.apply(f.flow.get(), { mode: 'conversation' })
  t.mock.timers.tick(120_000)
  await applying
  assert.equal(f.flow.get().code, 'unconfirmed')
  assert.equal(f.calls.length, 2)
  assert.ok(f.calls[1].options.signal.aborted)
})

test('成功写入后刷新超时只能显示完成提示，不可误报写入失败', async t => {
  const f = fixture(t)
  await f.open()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  f.ctx.sessions.refresh = () => new Promise(() => {})
  const done = finish(f.ctx, f.flow.get(), { sessionId: 'target', draft: 'text' }, settings)
  t.mock.timers.tick(8000)
  assert.deepEqual((await done).notices, ['refreshFailed'])
  assert.equal(f.drafts.target.draft, 'text')
  assert.deepEqual(f.opened, ['target'])
})

test('从助手消息回溯后切换会话且不回填助手文本', async t => {
  const f = fixture(t)
  await f.open()
  await finish(f.ctx, { ...f.flow.get(), preview: { ...preview, role: 'assistant' } }, { sessionId: 'target', draft: 'ignore' }, settings)
  assert.deepEqual(f.opened, ['target'])
  assert.equal(f.counts().refreshed, 1)
  assert.equal(f.drafts.target.draft, '')
})

test('跨窗口更新先核对会话目录，切换后不再干扰其他窗口，卸载时关闭通道', async t => {
  const f = fixture(t)
  const [channel] = f.channels
  const update = to => channel.onmessage({ data: { from: 'old', to } })
  await update('unlisted')
  assert.deepEqual(f.opened, [])
  await f.open()
  await update('target')
  assert.equal(f.flow.get().code, 'stale')
  await update('target')
  assert.deepEqual(f.opened, ['target'])
  f.dispose()
  assert.ok(channel.closed)
})
