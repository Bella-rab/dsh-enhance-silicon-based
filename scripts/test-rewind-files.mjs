import assert from 'node:assert/strict'
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createFileHistory } from '../packages/rewind-silicon-based/host/files.js'

// Under DSH's Electron runtime, exercise its real local provider and Cordis dispatch.
// CI uses an equivalent small version-guarded filesystem over real temp files.
const actual = process.versions.electron && process.env.DSH_INSTALL_DIR
const require = actual && createRequire(join(actual, 'package.json'))
function provider(cwd) {
  if (actual) {
    const { Context } = require('@deepseek-ai/cordis')
    const { LocalFileSystem } = require('@deepseek-ai/dsh-fs-local')
    const bus = new Context()
    return { bus, fs: new LocalFileSystem(bus, { cwd, diffBasisMaxBytes: 65536 }) }
  }
  const hooks = new Map()
  const bus = {
    on: (key, listener) => hooks.set(key, listener),
    emit: (key, ...args) => hooks.get(key)?.(...args),
    waterfall: (key, ...args) => hooks.get(key)(...args),
  }
  const stat = ({ targetKey }) => {
    const info = statSync(targetKey, { throwIfNoEntry: false, bigint: true })
    if (info) return { type: 'file', version: `${info.ino}:${info.ctimeNs}:${info.size}` }
  }
  const fs = {
    resolve: path => ({ displayPath: path, targetKey: existsSync(path) ? realpathSync(path) : path }),
    processPath: target => target.targetKey,
    stat,
    readBytes: target => readFileSync(target.targetKey),
    writeBytes(target, data, expected) {
      assert.equal(expected.version, stat(target)?.version)
      writeFileSync(target.targetKey, data, { flag: expected.kind === 'createIfAbsent' ? 'wx' : 'w' })
      return stat(target)
    },
    deleteFile(target, expected) {
      assert.equal(expected.version, stat(target).version)
      unlinkSync(target.targetKey)
    },
  }
  return { bus, fs }
}

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'rewind-files-')))
  const root = join(base, 'private')
  const cwd = join(base, 'work')
  mkdirSync(cwd)
  const options = { trackFiles: true, maxBytes: 1 << 20, maxCheckpoints: 20 }
  const session = { id: 'main', header: { cwd }, seq: 1 }
  const sessions = new Map([[session.id, session]])
  const state = { session, sessions, options, root, cwd }
  let close
  state.start = async () => {
    await close?.()
    const { fs, bus } = provider(cwd)
    const ctx = {
      fs, sessions,
      get: key => state[key],
      on: bus.on.bind(bus),
      effect: effect => { close = effect() },
    }
    state.ctx = ctx
    state.bus = bus
    state.history = createFileHistory(ctx, { root, settings: () => options })
  }
  t.after(async () => {
    await close?.()
    assert.equal(dirname(base), realpathSync(tmpdir()))
    assert.match(basename(base), /^rewind-files-[A-Za-z0-9]{6}$/)
    rmSync(base, { recursive: true, force: true })
  })
  state.preview = (seq = -1, id = 'main') => state.history.preview(id, seq)
  state.restore = (view, seq = -1, skip = false) => state.history.restore('main', seq, view.token, skip)
  state.path = name => resolve(cwd, name)
  state.text = name => readFileSync(state.path(name), 'utf8')
  state.user = seq => {
    session.seq = seq + 1
    state.bus.emit('session/event', session, { type: 'user/message', seq, data: { source: { kind: 'user' } } })
  }
  state.tool = (s = session) => ({ agent: { session: s }, name: 'apply_patch' })
  state.mutate = async (name, text, actor = state.tool(), action) => {
    const { fs } = state.ctx
    const target = await fs.resolve(state.path(name))
    const info = await fs.stat(target)
    const verb = action ?? (text === null ? 'delete' : info ? 'edit' : 'write')
    const guard = info ? { version: info.version } : { kind: 'createIfAbsent' }
    assert.equal(await state.bus.waterfall(`fs/${verb}-intent`, target, actor, () => guard), guard)
    if (text === undefined) return
    let observation = { kind: 'absent' }
    if (text === null) await fs.deleteFile(target, guard)
    else {
      const result = await fs.writeBytes(target, Buffer.from(text), info ? { kind: 'replaceIfVersion', ...guard } : guard)
      observation = { kind: 'present', version: result.version }
    }
    state.bus.emit('fs/observed', target, observation, actor)
    session.seq++
    await state.bus.waterfall('tools/post-execute', actor, {}, () => undefined)
  }
  return state
}

if (actual) test('installed DSH apply_patch commits move, add, edit and delete through real intent and observation hooks', async t => {
  const f = fixture(t)
  await f.start()
  const plugin = require('@deepseek-ai/dsh-tool-fs')
  let patch
  plugin.apply({
    fs: f.ctx.fs,
    emit: f.bus.emit.bind(f.bus),
    waterfall: f.bus.waterfall.bind(f.bus),
    workingDirectory: { ensure: () => f.cwd },
    tools: { register: tool => { patch = tool } },
    inject: () => {},
  }, plugin.Config({ read: false, readImage: false, write: false, edit: false, applyPatch: true }))
  writeFileSync(f.path('remove'), 'old\n')
  writeFileSync(f.path('change'), 'alpha\n')
  writeFileSync(f.path('move'), 'from\n')
  const actor = { ...f.tool(), signal: new AbortController().signal }
  const input = [
    '*** Begin Patch', '*** Add File: added', '+new',
    '*** Update File: move', '*** Move to: destination', '@@', '-from', '+to',
    '*** Update File: change', '@@', '-alpha', '+beta',
    '*** Delete File: remove', '*** End Patch',
  ].join('\n')
  await patch.execute({ input }, actor)
  await f.bus.waterfall('tools/post-execute', actor, {}, () => undefined)
  const preview = await f.preview()
  assert.equal(f.text('destination'), 'to\n')
  assert.deepEqual(preview.files.map(row => row.path).sort(), ['added', 'change', 'destination', 'move', 'remove'])
  await (await f.restore(preview)).commit()
  assert.equal(f.text('move'), 'from\n')
  assert.equal(f.text('change'), 'alpha\n')
  assert.equal(f.text('remove'), 'old\n')
  assert.equal(existsSync(f.path('destination')), false)
  assert.equal(existsSync(f.path('added')), false)
})

test('multi-target patch, subagent, partial failure, migration and net diff', async t => {
  const f = fixture(t)
  await f.start()
  const file = f.path('text')
  writeFileSync(file, 'a\nb\nc\nd\ne\n')
  f.user(4)
  await f.mutate('text', 'a\nintermediate\ne\n')
  f.user(18)
  const child = { id: 'child', header: { cwd: f.cwd, origin: 'subagent', parentSession: 'main' } }
  const actor = f.tool(child)
  await f.mutate('text', 'a\nB\nc\nD\ne\n', actor)
  await f.mutate('temp', 'ok', actor)
  await f.mutate('temp', null, actor)
  await f.mutate('failed', undefined, actor)
  f.bus.emit('tools/result', actor, { status: 'error' })
  const view = await f.preview()
  assert.equal(view.files.length, 1)
  const [edit] = view.files
  assert.deepEqual([edit.kind, edit.path, edit.added, edit.removed], ['modify', 'text', 2, 2])
  assert.match(edit.diff, /-b\n\+B\n c\n-d\n\+D/)
  const tx = await f.restore(await f.preview(12), 12)
  assert.equal(f.text('text'), 'a\nintermediate\ne\n')
  f.sessions.clear()
  await f.history.rewind('main', 'replaced', 12)
  await tx.commit()
  f.sessions.set('replaced', { ...f.session, id: 'replaced' })
  await f.start()
  assert.equal((await f.preview(-1, 'replaced')).files.length, 1)
  assert.equal((await f.preview()).files.length, 0)
  await f.history.rewind('replaced', 'replaced', -1)
  assert.equal((await f.preview(-1, 'replaced')).files.length, 0)
})

test('restore add/delete, raw bytes and permissions, rollback and repeat file-only', async t => {
  const f = fixture(t)
  await f.start()
  writeFileSync(f.path('from'), 'data\r\n')
  chmodSync(f.path('from'), 0o700)
  const patch = f.tool()
  await f.mutate('to', 'data\r\n', patch)
  await f.mutate('from', null, patch, 'edit')
  const view = await f.preview()
  assert.deepEqual(view.files.map(item => item.kind), ['add', 'delete'])
  const tx = await f.restore(view)
  assert.equal(f.text('from'), 'data\r\n')
  if (process.platform !== 'win32') assert.equal(statSync(f.path('from')).mode & 0o777, 0o700)
  assert.equal(existsSync(f.path('to')), false)
  await tx.rollback()
  assert.equal(f.text('to'), 'data\r\n')
  assert.equal(existsSync(f.path('from')), false)
  await (await f.restore(await f.preview())).commit()
  assert.equal((await f.preview()).files.length, 0)
  assert.equal((await f.preview(2)).files.length, 2)
})

test('reject stale preview, refuse conflicts and preserve external edits between changes', async t => {
  const f = fixture(t)
  await f.start()
  await f.mutate('untouched', 'value')
  await f.mutate('mixed', 'one')
  writeFileSync(f.path('mixed'), 'user')
  await f.mutate('mixed', 'two')
  await f.mutate('stale', 'three')
  const first = await f.preview()
  writeFileSync(f.path('stale'), 'user')
  await assert.rejects(f.restore(first, -1, true), { code: 'files-stale' })
  const view = await f.preview()
  assert.deepEqual(view.files.filter(file => file.conflict).map(file => file.path), ['mixed', 'stale'])
  await assert.rejects(f.restore(view), { code: 'files-conflict' })
  await (await f.restore(view, -1, true)).commit()
  assert.equal(f.text('mixed'), 'two')
  assert.equal(f.text('stale'), 'user')
  assert.equal(existsSync(f.path('untouched')), false)
})

test('reject links, outside paths, switched workspaces, sandbox denial and remote actors', async t => {
  const f = fixture(t)
  await f.start()
  await f.mutate('../external', 'private')
  await f.mutate('remote', 'work', { ...f.tool(), host: {} })
  assert.equal((await f.preview()).files.length, 0)
  await f.mutate('original', 'test')
  f.workingDirectory = { get: () => dirname(f.cwd) }
  assert.equal((await f.preview()).incomplete, true)
  delete f.workingDirectory
  f.sandboxPolicy = { resolve: () => ({ mode: 'read-only' }) }
  await assert.rejects(f.restore(await f.preview()))
  assert.equal(f.text('original'), 'test')
  delete f.sandboxPolicy
  linkSync(f.path('original'), f.path('hard'))
  assert.equal((await f.preview()).files[0].conflict, true)
  if (process.platform !== 'win32') {
    unlinkSync(f.path('original'))
    symlinkSync(f.path('../external'), f.path('original'))
    assert.equal((await f.preview()).files[0].conflict, true)
    assert.equal(f.text('../external'), 'private')
  }
})

test('shell and concurrent workspace changes are warnings, never restoration candidates', async t => {
  const f = fixture(t)
  await f.start()
  f.user(2)
  await f.mutate('tracked', 'tool')
  writeFileSync(f.path('shell'), 'command')
  writeFileSync(f.path('manual'), 'manual')
  const history = [
    { type: 'turn/start', seq: 1 },
    { type: 'tool/call', seq: 5, data: { name: 'bash' } },
    { type: 'workspace/changes', seq: 6 },
  ]
  f.session.readEvents = async () => history
  f.workspaceChanges = { summary: () => ({
    cwd: f.cwd, total: 4,
    files: ['tracked', 'shell', 'manual', '../external'].map(path => ({ path })),
  }) }
  const view = await f.history.preview('main', -1, f.session, history)
  assert.equal(view.untracked, true)
  assert.deepEqual(view.untrackedFiles, ['shell', 'manual'])
  assert.deepEqual(view.files.map(file => file.path), ['tracked'])
  await (await f.restore(view)).commit()
  assert.equal(f.text('manual'), 'manual')
  assert.equal(f.text('shell'), 'command')
  assert.equal((await f.preview(6)).untracked, false)
  delete f.workspaceChanges
  assert.equal((await f.preview()).untracked, true)
})

test('checkpoint limits, shared content storage, pruning and disabled recording', async t => {
  const f = fixture(t)
  await f.start()
  f.user(5)
  await f.mutate('one', 'hello')
  await f.mutate('two', 'hello')
  f.user(15)
  await f.mutate('three', 'hello')
  const bytes = () => {
    const db = new DatabaseSync(join(f.root, 'files.sqlite'), { readOnly: true })
    try { return db.prepare('SELECT total(length(content)) AS size FROM blobs').get().size } finally { db.close() }
  }
  assert.equal((await f.preview()).files.length, 3)
  assert.equal(bytes(), 5)
  f.options.maxCheckpoints = 1
  assert.equal((await f.preview()).incomplete, true)
  assert.equal((await f.preview(10)).files.length, 1)
  f.options.maxBytes = 4
  assert.equal((await f.preview(10)).incomplete, true)
  assert.equal(bytes(), 0)
  f.options.trackFiles = false
  await f.mutate('four', 'ignored')
  assert.equal((await f.preview()).files.length, 0)
  f.options.trackFiles = true
  assert.equal((await f.preview(16)).incomplete, true)
})

test('failure mid-restore rolls back, restart resolves a pending rollback', async t => {
  const f = fixture(t)
  await f.start()
  await f.mutate('a', 'first')
  await f.mutate('b', 'second')
  const remove = f.ctx.fs.deleteFile.bind(f.ctx.fs)
  f.ctx.fs.deleteFile = (target, ...args) => {
    if (target.displayPath === f.path('b')) throw new Error('simulated I/O failure')
    return remove(target, ...args)
  }
  await assert.rejects(f.restore(await f.preview()), { code: 'files-failed' })
  assert.equal(f.text('a'), 'first')
  assert.equal(f.text('b'), 'second')
  f.ctx.fs.deleteFile = remove
  await f.restore(await f.preview())
  assert.equal(existsSync(f.path('a')), false)
  await f.start()
  await f.preview()
  assert.equal(f.text('a'), 'first')
  assert.equal(f.text('b'), 'second')
})
