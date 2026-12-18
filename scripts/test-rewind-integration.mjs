import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { withRuntime } from './test-rewind-runtime.mjs'
import * as plugin from '../packages/rewind-silicon-based/index.js'
import { createRewind, route } from '../packages/rewind-silicon-based/host/rewind.js'
import { createFileHistory } from '../packages/rewind-silicon-based/host/files.js'
import { locate, retainedSeed } from '../packages/rewind-silicon-based/host/boundary.js'
import { findDisposer } from '../packages/rewind-silicon-based/host/lifecycle.js'
import { recover } from '../packages/rewind-silicon-based/host/session.js'

const skip = !process.versions.electron || !process.env.DSH_INSTALL_DIR
const text = text => [{ type: 'text', text }]
const human = id => ({ role: 'user', id, content: text(id), source: { kind: 'user' } })
const reply = id => ({ role: 'assistant', id, content: text(id), source: { kind: 'model', provider: 'test', model: 'local' } })

function addTurn(s, turn, queued = false) {
  const user = human(`input-${turn}`)
  const position = { turn, step: 1 }
  if (!queued) s.append('agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [user] })
  s.append('turn/start', { turn })
  s.append('agent/inbox/spliced', { target: 'next-turn', start: 0, removedCount: 1, inserted: [] })
  s.append('step/start', position)
  s.append('user/message', user, { surfaceOp: 'append' })
  if (turn === 1) s.append('agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [human('input-2')] })
  const message = reply(`reply-${turn}`)
  s.append('assistant/message', { ...position, message, stream: [] }, { surfaceOp: 'append' })
  s.append('step/end', position)
  s.append('turn/end', { turn, reason: { kind: 'completed' } })
}

test('queued input cannot leak backward across the retained reply', () => {
  const events = []
  const s = { append(type, data, options) { events.push({ type, seq: events.length, data, ...options }) } }
  addTurn(s, 1)
  addTurn(s, 2, true)
  for (const id of ['reply-1', 'input-2']) {
    const point = locate(events, id)
    const kept = retainedSeed(events, point)
    assert.equal(point.turns, 1)
    assert.doesNotMatch(JSON.stringify(kept), /input-2|reply-2/)
    assert.equal(kept.at(-1).type, 'turn/end')
    assert.match(JSON.stringify(kept), /reply-1/)
  }
  assert.equal(locate(events, 'reply-2').turns, 0)
  assert.throws(() => locate(events, 'unknown'), { code: 'not-found' })
})

test('exact owner route rejects invalid writes and sanitizes failure details', async () => {
  const endpoint = route(async () => { throw new Error('private detail') })
  const post = headers => endpoint.fetch(new Request('http://localhost' + endpoint.path, {
    method: 'POST', headers, body: '{}',
  }))
  assert.equal((await post({})).status, 400)
  const result = await post({ 'content-type': 'application/json', 'x-dsh-rewind': '1' })
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.json(), { ok: false, code: 'failed' })
})

async function setup({ ctx, mount, root, create, resume }) {
  await mount('session-projection-cache', { writeEveryEvents: 50, writeIntervalMs: 5000 })
  ctx.provide('sessionController')
  ctx.set('sessionController', { resolveAgent: resume })
  const { agent } = await create('source')
  const settings = () => ({ enabled: true, showButton: true, refill: true, trackFiles: true })
  const options = { root: join(root, 'rewind'), settings }
  const files = createFileHistory(ctx, options)
  const run = createRewind(ctx, { ...options, files })
  ctx.sessionTitle.rename(agent.session, 'Example')
  addTurn(agent.session, 1)
  addTurn(agent.session, 2, true)
  await ctx.sessions.flush(agent.session)
  await ctx.workspaceRegistry.pinSession(agent.id)
  return { run, agent, files }
}

for (const [messageId, compression] of [['input-2', 'zstd'], ['reply-1', 'none'], ['input-1', 'none']]) {
  test(`rewind ${messageId} permanently replaces the ${compression} log and reopens`, { skip }, () => withRuntime(async runtime => {
    const { ctx, workspace, resume } = runtime
    const { run, agent } = await setup(runtime)
    const path = (await ctx.sessionPersistence.stat(agent.id)).location.path
    const search = () => ctx.sessionQuery.searchSessions({ query: 'input-2' })
    assert.equal((await search()).items.length, 1)
    const input = { sessionId: agent.id, messageId }
    const { preview } = await run({ action: 'preview', ...input })
    assert.equal(preview.canRewind, true)
    const apply = { ...input, action: 'apply', mode: 'conversation', token: preview.token }
    const result = await run(apply)
    assert.equal(result.draft, messageId.startsWith('input') ? messageId : undefined)
    assert.equal(result.notice, undefined)
    assert.equal(existsSync(path), false)
    assert.equal(await ctx.sessionPersistence.stat(agent.id), undefined)
    assert.deepEqual(ctx.workspaceRegistry.archivedSessionIds, [])
    assert.deepEqual(ctx.workspaceRegistry.pinnedSessionIds, [result.sessionId])
    assert.deepEqual(workspace.sessionIds, [result.sessionId])
    assert.equal(ctx.sessionProjectionCache.table.get(agent.id), undefined)
    assert.deepEqual((await search()).items, [])
    await assert.rejects(run(apply), { code: 'stale' })
    await findDisposer(ctx, ctx.agents.get(result.sessionId))()
    const { agent: next } = await resume(result.sessionId)
    assert.equal(next.session.header.parentSession, undefined)
    assert.equal(next.inbox.hasPending, false)
    assert.equal(ctx.sessionTitle.get(next.session).title, 'Example')
    assert.doesNotMatch(JSON.stringify(await next.session.readEvents()), /input-2|reply-2/)
    assert.deepEqual(next.session.deriveMessages().map(m => m.id), messageId === 'input-1' ? [] : ['input-1', 'reply-1'])
  }, { compression }))
}

test('stale selection and cancellation during combined restore preserve the original log', { skip }, () => withRuntime(async runtime => {
  const { ctx, workspace } = runtime
  const { run, agent, files } = await setup(runtime)
  const input = { sessionId: agent.id, messageId: 'input-2' }
  const { preview } = await run({ ...input, action: 'preview' })
  ctx.sessionTitle.rename(agent.session, 'New')
  await assert.rejects(run({ ...input, token: preview.token, action: 'apply', mode: 'conversation' }), { code: 'stale' })
  const abort = new AbortController()
  let rolledBack = false
  files.preview = async () => ({ files: [{}], token: 'file' })
  files.restore = async () => {
    abort.abort()
    return { async rollback() { rolledBack = true } }
  }
  const { preview: fresh } = await run({ ...input, action: 'preview' })
  await assert.rejects(run({ ...input, action: 'apply', mode: 'both', token: fresh.token }, abort.signal), { name: 'AbortError' })
  assert.equal(rolledBack, true)
  assert.deepEqual(workspace.sessionIds, [agent.id])
  assert.equal(ctx.agents.get(agent.id), agent)
  assert.ok(await ctx.sessionPersistence.stat(agent.id))
}))

test('registered route rejects retired modes and restores files only with conversation rewind', { skip }, () => withRuntime(async ({ ctx, cwd, mount, requireDsh, workspace }) => {
  await mount('fs-local', { cwd, diffBasisMaxBytes: 65536 })
  const { Service } = requireDsh('@deepseek-ai/cordis')
  const owner = await ctx.plugin(class extends Service {
    static inject = ['agents']
    constructor(parent) { super(parent, 'sessionController') }
    resolveAgent(resumeSessionId) { return this.ctx.agents.resume({ resumeSessionId }) }
  })
  let endpoint
  ctx.provide('connection')
  ctx.set('connection', { fetch: { register(route) { endpoint = route; return () => { endpoint = undefined } } } })
  const mounted = await ctx.plugin(plugin)
  assert.equal(mounted.state, 2)
  assert.equal(endpoint.path, '/api/rewind-silicon-based')
  for (const mode of ['conversation', 'both']) {
    const { agent } = await owner.ctx.agents.create({ sessionId: mode, meta: { cwd } })
    await workspace.attachSession(agent.id)
    ctx.sessionTitle.rename(agent.session, 'Test')
    addTurn(agent.session, 1)
    addTurn(agent.session, 2, true)
    const actor = { agent, name: 'write' }
    const path = join(cwd, mode)
    const target = await ctx.fs.resolve(path)
    const guard = await ctx.waterfall('fs/write-intent', target, actor, () => ({ kind: 'createIfAbsent' }))
    const written = await ctx.fs.writeBytes(target, Buffer.from('from tool'), guard)
    ctx.emit('fs/observed', target, { kind: 'present', version: written.version }, actor)
    await ctx.sessions.flush(agent.session)
    const post = async fields => {
      const response = await endpoint.fetch(new Request('http://localhost' + endpoint.path, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-rewind': '1' },
        body: JSON.stringify({ ...fields, sessionId: mode, messageId: 'input-2' }),
      }))
      const result = await response.json()
      if (['files', 'before', 'after'].includes(fields.mode)) assert.deepEqual(result, { ok: false, code: 'invalid' })
      else assert.equal(result.ok, true, result.code)
      return result
    }
    const { preview } = await post({ action: 'preview' })
    assert.equal(preview.canRewind, true)
    assert.equal(preview.files[0]?.path, mode)
    assert.ok(!('canBefore' in preview) && !('canAfter' in preview))
    const originalSeq = agent.session.seq
    for (const retired of ['files', 'before', 'after']) {
      await post({ action: 'apply', mode: retired, token: preview.token })
      assert.equal(agent.session.seq, originalSeq)
    }
    assert.equal(existsSync(path), true)
    assert.equal(ctx.agents.get(mode), agent)
    const result = await post({ action: 'apply', mode, token: preview.token })
    assert.equal(existsSync(path), mode === 'conversation')
    assert.equal(result.draft, 'input-2')
    assert.equal(await ctx.sessionPersistence.stat(mode), undefined)
    assert.ok(ctx.agents.get(result.sessionId))
  }
  await mounted.dispose()
  assert.equal(endpoint, undefined)
}))

test('restart before deletion removes only the unchanged provisional session', { skip }, () => withRuntime(async runtime => {
  const { ctx, root, workspace } = runtime
  const { run, files, agent } = await setup(runtime)
  const folder = join(root, 'rewind')
  const input = { sessionId: agent.id, messageId: 'input-2' }
  const { preview } = await run({ ...input, action: 'preview' })
  // Exercise startup reconciliation while the journal and both logs still exist.
  let recovered = false
  const stop = ctx.on('workspace/session-activity', async ({ sessionId }, next) => {
    if (sessionId !== agent.id && ctx.agents.get(sessionId)) {
      const candidate = ctx.agents.get(sessionId)
      const journal = readdirSync(folder).find(file => file.startsWith('swap-'))
      assert.ok(journal)
      assert.doesNotMatch(readFileSync(join(folder, journal), 'utf8'), /input-2|reply-1/)
      await findDisposer(ctx, candidate)()
      await recover(ctx, files, folder)
      recovered = !await ctx.sessionPersistence.stat(sessionId) && !existsSync(join(folder, journal))
    }
    return next()
  })
  await assert.rejects(run({ ...input, action: 'apply', token: preview.token, mode: 'conversation' }))
  await stop()
  assert.equal(recovered, true)
  assert.deepEqual(workspace.sessionIds, ['source'])
  assert.ok(await ctx.sessionPersistence.stat(agent.id))
  assert.equal(readdirSync(folder).some(name => name.startsWith('swap-')), false)
}))

test('restart after deletion finalizes checkpoint migration without replaying any writes', { skip }, () => withRuntime(async runtime => {
  const { ctx, root, workspace } = runtime
  const { run, files, agent } = await setup(runtime)
  const folder = join(root, 'rewind')
  const input = { sessionId: agent.id, messageId: 'input-2' }
  const { preview } = await run({ ...input, action: 'preview' })
  const rewind = files.rewind
  files.rewind = async () => { throw Error('injected failure after deletion') }
  const result = await run({ ...input, action: 'apply', token: preview.token, mode: 'conversation' })
  assert.equal(result.notice, 'cleanup')
  assert.equal(await ctx.sessionPersistence.stat(agent.id), undefined)
  assert.ok(readdirSync(folder).some(name => name.startsWith('swap-')))
  files.rewind = rewind
  await recover(ctx, files, folder)
  await recover(ctx, files, folder)
  assert.deepEqual(workspace.sessionIds, [result.sessionId])
  assert.deepEqual(ctx.workspaceRegistry.pinnedSessionIds, [result.sessionId])
  assert.equal(readdirSync(folder).some(name => name.startsWith('swap-')), false)
  assert.equal(ctx.agents.get(result.sessionId).inbox.hasPending, false)
}))
