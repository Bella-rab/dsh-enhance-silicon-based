// ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/test-rewind-runtime.mjs
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { findDisposer } from '../packages/rewind-silicon-based/host/lifecycle.js'

/** Isolated real DSH services, no profile, provider, HTTP listener, or user storage. */
export async function withRuntime(run, { compression = 'zstd' } = {}) {
  const requireDsh = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  assert.equal(requireDsh('@deepseek-ai/dsh/package.json').version, '0.3.0-rc.4')
  const { Context } = requireDsh('@deepseek-ai/cordis')
  const ctx = new Context()
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'dsh-rewind-test-'))
  const cwd = join(root, 'workspace')
  const mount = async (name, config) => {
    const mod = requireDsh(`@deepseek-ai/dsh-${name}`)
    const fiber = await ctx.plugin(mod.default ?? mod, config)
    assert.equal(fiber.state, 2, `${name} must be active`)
  }
  try {
    await mkdir(cwd)
    ctx.provide('profileContext')
    ctx.set('profileContext', { installAnchor: join(process.env.DSH_INSTALL_DIR, 'package.json'), dir: root, home: root })
    await mount('session-data-persisted')
    await mount('session-store')
    await mount('session-persistence-jsonl', { root: join(root, 'logs'), compression })
    await mount('session-projection')
    await mount('agent')
    await mount('llm')
    await mount('system-prompt')
    await mount('tools')
    await mount('agent-loop')
    await mount('session-query-sqlite', { path: join(root, 'search.db') })
    await mount('storage')
    await mount('storage-json', { root: join(root, 'data') })
    await mount('storage-domain', { backend: 'json' })
    await mount('workspace')
    await mount('session-title', { fallbackMaxWords: 8, fallbackMaxBytes: 96, maxTitleBytes: 120 })
    const workspace = await ctx.workspaceRegistry.create(cwd)
    const create = async (sessionId, options) => {
      const handle = await ctx.agents.create({ sessionId, meta: { cwd }, ...options })
      await workspace.attachSession(sessionId)
      return handle
    }
    const resume = (resumeSessionId, options) => ctx.agents.resume({ resumeSessionId, ...options })
    return await run({ ctx, root, cwd, create, resume, requireDsh, workspace, mount })
  } finally {
    await ctx.fiber.dispose()
    assert.equal(await realpath(root), root)
    assert.equal(dirname(root), parent)
    assert.match(basename(root), /^dsh-rewind-test-[a-zA-Z0-9]{6}$/)
    await rm(root, { recursive: true })
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const skip = !process.env.DSH_INSTALL_DIR || !process.versions.electron
  test('rewind releases one loaded Agent and its JSONL writer', { skip }, () => withRuntime(async ({ ctx, create, resume }) => {
    const { agent } = await create('first')
    const other = await create('second')
    const disposed = []
    ctx.on('session/disposed', session => { disposed.push(session.id) })
    ctx.sessionTitle.rename(agent.session, 'Test session')
    await ctx.sessions.flush(agent.session)
    assert.equal(ctx.agents.get(agent.id), agent)
    const close = findDisposer(ctx, agent)
    assert.equal(typeof close, 'function')
    await close()
    assert.equal(ctx.agents.get(agent.id), undefined)
    assert.equal(ctx.sessions.get(agent.id), undefined)
    assert.equal(ctx.agents.get(other.agent.id), other.agent)
    assert.deepEqual(disposed, ['first'])
    assert.equal(ctx.fiber.getEffects().some(entry => entry.label === 'agentLoop.lifecycle(first)'), false)
    assert.equal(agent.loopCtx.fiber.getEffects().some(entry => entry.label === 'agentLoop.scope(first)'), false)
    const writer = await ctx.sessionPersistence.open(agent.id, 'write')
    await writer.close()
    const resumed = await resume(agent.id)
    assert.equal(findDisposer(ctx, agent), undefined)
    await assert.rejects(close(), /lifecycle changed/)
    assert.equal(ctx.agents.get(agent.id), resumed.agent)
    assert.equal(ctx.sessionTitle.get(resumed.agent.session).title, 'Test session')
    await findDisposer(ctx, resumed.agent)()
    await other.dispose()
  }))

  test('rewind closes an Agent from a separate owner fiber and waits for scoped effects', { skip }, () => withRuntime(async ({ ctx, requireDsh, cwd }) => {
    const { Service } = requireDsh('@deepseek-ai/cordis')
    // Reproduce the Controller's separate service-owned context, without a gateway.
    const owner = await ctx.plugin(class extends Service {
      static inject = ['agents']
      constructor(ownerCtx) { super(ownerCtx, 'sessionController') }
    })
    const consumer = await ctx.plugin(() => {})
    const { agent } = await owner.ctx.agents.create({ sessionId: 'owned', meta: { cwd } })
    const ready = Promise.withResolvers()
    const release = Promise.withResolvers()
    agent.ctx.effect(() => async () => {
      ready.resolve()
      await release.promise
    })
    const close = findDisposer(consumer.ctx, agent)
    assert.equal(typeof close, 'function')
    const finished = close()
    try {
      await Promise.race([ready.promise, finished])
      assert.equal(ctx.sessions.get(agent.id), agent.session)
      assert.equal(findDisposer(consumer.ctx, agent), undefined)
    } finally {
      release.resolve()
      await finished
    }
    assert.equal(ctx.sessions.get(agent.id), undefined)
    assert.equal(owner.state, 2)
    assert.equal(owner.getEffects().some(entry => entry.label === 'agentLoop.lifecycle(owned)'), false)
  }, { compression: 'none' }))

  test('rewind refuses ambiguous, unsupported and busy lifecycles', { skip }, () => withRuntime(async ({ ctx, create, root }) => {
    const { agent, dispose } = await create('ambiguous')
    const close = findDisposer(ctx, agent)
    const otherHost = ctx.isolate('profileContext')
    otherHost.provide('profileContext')
    otherHost.set('profileContext', { installAnchor: join(root, 'missing', 'package.json') })
    assert.equal(findDisposer(otherHost, agent), undefined)
    for (const [fiber, label] of [[ctx.fiber, 'agentLoop.lifecycle(ambiguous)'], [agent.loopCtx.fiber, 'agentLoop.scope(ambiguous)']]) {
      const remove = fiber.effect(() => {}, label)
      assert.equal(findDisposer(ctx, agent), undefined)
      await assert.rejects(close(), /lifecycle changed/)
      await remove()
    }
    await agent.runMaintenance(async () => {
      assert.equal(agent.status, 'idle')
      await assert.rejects(close(), /lifecycle changed/)
    })
    assert.equal(ctx.agents.get(agent.id), agent)
    await dispose()
  }))
}
