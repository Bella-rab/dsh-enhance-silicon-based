// ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/test-swarm-runtime.mjs
// DSH_INSTALL_DIR must point at a @deepseek-ai/dsh@0.3.0-rc.4 installation.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { createSwarmHost } from '../packages/swarm-silicon-based/host/swarm.js'

class StubAdapter {
  providerInfo(provider) { return { id: provider, name: 'Stub' } }
  providerRetryPolicy() { return undefined }
  listModels() { return Promise.resolve([]) }
  resolveModel(provider, model) { return Promise.resolve({ provider, id: model, name: model }) }
  async prepareCall(provider, model, signal) {
    return { model: await this.resolveModel(provider, model, signal), stream: options => this.stream(options) }
  }
  async *stream() {
    const text = '收到，按简报执行。'
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'usage', usage: { inputTokens: 12, outputTokens: 6, totalTokens: 18 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

async function waitFor(predicate, timeout = 8000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 15))
  }
  throw new Error('waitFor timed out')
}

export async function withRuntime(run) {
  const requireDsh = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  assert.equal(requireDsh('@deepseek-ai/dsh/package.json').version, '0.3.0-rc.4')
  const { Context } = requireDsh('@deepseek-ai/cordis')
  const ctx = new Context()
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'dsh-swarm-run-'))
  const cwd = join(root, 'workspace')
  const profileDir = join(root, 'profile')
  const mount = async (name, config) => {
    const mod = requireDsh(`@deepseek-ai/dsh-${name}`)
    const fiber = await ctx.plugin(mod.default ?? mod, config)
    assert.equal(fiber.state, 2, `${name} must be active`)
  }
  try {
    await mkdir(cwd)
    await mkdir(profileDir)
    ctx.provide('profileContext')
    ctx.set('profileContext', { installAnchor: join(process.env.DSH_INSTALL_DIR, 'package.json'), dir: root, home: root })
    await mount('session-data-persisted')
    await mount('session-store')
    await mount('session-persistence-jsonl', { root: join(root, 'logs'), compression: 'zstd' })
    await mount('session-projection')
    await mount('agent')
    await mount('llm')
    await mount('system-prompt')
    await mount('tools')
    await mount('tool-registry-native')
    await mount('agent-loop')
    await mount('session-query-sqlite', { path: join(root, 'search.db') })
    await mount('storage')
    await mount('storage-json', { root: join(root, 'data') })
    await mount('storage-domain', { backend: 'json' })
    await mount('workspace')
    await mount('session-title', { fallbackMaxWords: 8, fallbackMaxBytes: 96, maxTitleBytes: 120 })
    const workspace = await ctx.workspaceRegistry.create(cwd)
    ctx.llm.registerAdapter(['stub'], new StubAdapter())
    return await run({ ctx, root, cwd, profileDir, workspace })
  } finally {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const skip = !process.env.DSH_INSTALL_DIR || !process.versions.electron
  test('真实 rc.4 运行时：/swarm 驱动真实 Agent、工具集、消息板唤醒与持久化', { skip }, () => withRuntime(async ({ ctx, cwd, profileDir, workspace }) => {
    const sessionId = 'root-swarm'
    const handle = await ctx.agents.create({
      sessionId,
      meta: { cwd },
      agentOptions: { provider: 'stub', model: 'stub-model' },
    })
    await workspace.attachSession(sessionId)
    const host = createSwarmHost(ctx, {
      root: join(profileDir, 'swarm-silicon-based'),
      monitor: false,
      monitorTickMs: 0,
      logger: console,
    })
    try {
      const rootAgent = handle.agent
      const started = await host.command({ agent: rootAgent, rawInput: '并行完成两个小改动并验证' })
      assert.equal(started.kind, 'success', started.text)
      await waitFor(() => rootAgent.status === 'idle' && rootAgent.session.seq > 2)

      const coordinatorTools = ctx.tools.getAll(rootAgent).map(tool => tool.name)
      assert.ok(coordinatorTools.includes('swarm_spawn'))
      assert.ok(coordinatorTools.includes('swarm_post'))
      assert.ok(coordinatorTools.includes('swarm_finish'))

      const spawnDef = ctx.tools.get('swarm_spawn', rootAgent)
      assert.ok(spawnDef)
      const spawned = JSON.parse(await spawnDef.execute(
        { name: 'worker', brief: '负责第一个小改动；完成后报告；不要碰第二个文件' },
        { agent: rootAgent, signal: new AbortController().signal },
      ))
      assert.equal(spawned.ok, true)
      assert.equal(spawned.workspace.kind, 'shared')
      const workerId = spawned.member.sessionId
      const workerAgent = ctx.agents.get(workerId)
      assert.ok(workerAgent)
      assert.equal(workerAgent.session.header.cwd, cwd)
      assert.equal(workerAgent.session.header.parentSession, sessionId)
      assert.equal(workerAgent.session.header.origin, 'subagent')
      await waitFor(() => host.view(sessionId).swarm.members.find(member => member.name === 'worker')?.state === 'waiting')

      const workerTools = ctx.tools.getAll(workerAgent).map(tool => tool.name)
      assert.ok(workerTools.includes('swarm_post'))
      assert.ok(workerTools.includes('swarm_read'))
      assert.ok(!workerTools.includes('swarm_spawn'))
      const workerEvents = await workerAgent.session.readEvents()
      assert.ok(JSON.stringify(workerEvents).includes('成员 @worker（角色：worker）'))
      assert.ok(JSON.stringify(workerEvents).includes('负责第一个小改动'))

      const postDef = ctx.tools.get('swarm_post', rootAgent)
      assert.ok(postDef)
      const posted = JSON.parse(await postDef.execute(
        { text: '@worker 请继续并汇报' },
        { agent: rootAgent, signal: new AbortController().signal },
      ))
      assert.deepEqual(posted.delivered.members, ['worker'])
      await waitFor(() => host.view(sessionId).swarm.members.find(member => member.name === 'worker')?.state === 'waiting'
        && rootAgent.status === 'idle')
      const afterPost = await workerAgent.session.readEvents()
      assert.ok(JSON.stringify(afterPost).includes('蜂群消息板 #'))

      const finishDef = ctx.tools.get('swarm_finish', rootAgent)
      assert.ok(finishDef)
      await finishDef.execute(
        { summary: '完成：worker 已报告，分支待审阅' },
        { agent: rootAgent, signal: new AbortController().signal },
      )
      assert.equal(host.view(sessionId).swarm.status, 'done')
      const persisted = JSON.parse(await readFile(join(profileDir, 'swarm-silicon-based', 'swarms', `${sessionId}.json`), 'utf8'))
      assert.equal(persisted.status, 'done')
      assert.equal(persisted.members.some(member => member.name === 'worker'), true)
      assert.ok(persisted.posts.some(post => post.kind === 'done'))
    } finally {
      host.dispose()
      await handle.dispose()
    }
  }))
}
