import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import * as state from '../packages/swarm-silicon-based/host/state.js'
import { route } from '../packages/swarm-silicon-based/host/route.js'
import { createSwarmHost } from '../packages/swarm-silicon-based/host/swarm.js'

function initGitRepo(dir) {
  mkdirSync(dir, { recursive: true })
  const run = args => execFileSync('git', args, { cwd: dir, stdio: 'pipe' })
  run(['init', '-q'])
  run(['config', 'user.email', 'swarm-test@example.com'])
  run(['config', 'user.name', 'Swarm Test'])
  writeFileSync(join(dir, 'README.md'), '# test\n')
  run(['add', 'README.md'])
  run(['commit', '-q', '-m', 'init'])
}

function createFixture({ dir = mkdtempSync(join(tmpdir(), 'dsh-swarm-test-')), withGit = false, cleanupDir = true } = {}) {
  const root = join(dir, 'profile')
  const workspace = join(dir, 'workspace')
  mkdirSync(root, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  if (withGit) initGitRepo(workspace)

  let clock = 1_000_000
  const listeners = new Map()
  const agents = new Map()
  const sessions = new Map()
  const cleanups = []
  const registrations = { tools: null, guard: null, section: null }
  const emitted = []

  function emit(event, ...args) {
    emitted.push([event, ...args])
    for (const fn of listeners.get(event) ?? []) fn(...args)
  }

  function makeAgent(id, agentCwd, agentOptions = {}, header = {}) {
    const agent = {
      id,
      options: agentOptions ?? {},
      selected: null,
      status: 'idle',
      followups: [],
      restrictions: [],
      cancelled: [],
      session: { id, header: { id, cwd: agentCwd, ...header } },
      followup(message) {
        this.followups.push(message)
        if (this.status !== 'running') {
          this.status = 'running'
          emit('agent/status', { agent: this, status: 'running' })
        }
      },
      steer(message) { this.followups.push(message) },
      cancel(cause) {
        this.cancelled.push(cause)
        if (this.status === 'running') {
          this.status = 'idle'
          emit('agent/status', { agent: this, status: 'idle' })
        }
      },
      async whenIdle() {},
      model: {
        current: () => agent.selected ?? (agent.options.provider && agent.options.model
          ? { provider: agent.options.provider, model: agent.options.model }
          : undefined),
        select(selection) { agent.selected = selection },
      },
      ctx: {
        tools: {
          restrict(filter) { agent.restrictions.push(filter); return () => {} },
        },
      },
    }
    return agent
  }

  const ctx = {
    logger: { warn() {} },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return dispose
    },
    on(event, fn) {
      const list = listeners.get(event) ?? []
      list.push(fn)
      listeners.set(event, list)
      return () => {}
    },
    tools: {
      include(registry) { registrations.tools = registry; return () => { registrations.tools = null } },
      guard(guard) { registrations.guard = guard; return () => { registrations.guard = null } },
    },
    systemPrompt: {
      section(definition) { registrations.section = definition; return () => { registrations.section = null } },
    },
    agents: {
      get: id => agents.get(id),
      list: () => [...agents.values()],
      async create(options) {
        const agent = makeAgent(options.sessionId, options.meta?.cwd, options.agentOptions, options.meta ?? {})
        if (typeof options.setup === 'function') {
          options.setup({ tools: { restrict(filter) { agent.restrictions.push(filter); return () => {} } } }, agent)
        }
        agents.set(agent.id, agent)
        sessions.set(agent.id, { meta: options.meta ?? {}, agentOptions: options.agentOptions })
        emit('agent/created', { agent })
        return {
          agent,
          async dispose() {
            if (agents.get(agent.id) === agent) agents.delete(agent.id)
            emit('agent/disposed', { agent })
          },
        }
      },
      async resume({ resumeSessionId, agentOptions }) {
        const saved = sessions.get(resumeSessionId)
        if (!saved) throw new Error(`missing persisted session ${resumeSessionId}`)
        const agent = makeAgent(resumeSessionId, saved.meta.cwd, agentOptions ?? saved.agentOptions, saved.meta)
        agents.set(agent.id, agent)
        emit('agent/created', { agent })
        return {
          agent,
          async dispose() {
            if (agents.get(agent.id) === agent) agents.delete(agent.id)
            emit('agent/disposed', { agent })
          },
        }
      },
    },
  }

  function finishTurn(agent, reason = { kind: 'completed' }) {
    emit('session/event', { id: agent.id }, { type: 'turn/end', data: { turn: 1, reason } })
    if (agent.status === 'running') {
      agent.status = 'idle'
      emit('agent/status', { agent, status: 'idle' })
    }
  }

  function createRoot(id = 'root-1', header = {}) {
    const agent = makeAgent(id, workspace, { provider: 'deepseek', model: 'deepseek-chat' }, header)
    agents.set(id, agent)
    sessions.set(id, { meta: { cwd: workspace, ...header }, agentOptions: { provider: 'deepseek', model: 'deepseek-chat' } })
    emit('agent/created', { agent })
    return agent
  }

  function startHost(options = {}) {
    return createSwarmHost(ctx, { root, now: () => clock, monitor: false, ...options })
  }

  function callTool(name, agent, args = {}) {
    const definition = registrations.tools?.get(name, agent)
    assert.ok(definition, `tool ${name} should be visible for ${agent.id}`)
    return definition.execute(args, { agent, signal: new AbortController().signal })
  }

  async function toolJson(name, agent, args = {}) {
    return JSON.parse(await callTool(name, agent, args))
  }

  function cleanup() {
    for (const dispose of cleanups.reverse()) {
      try { dispose() } catch { /* already disposed */ }
    }
    cleanups.length = 0
    if (cleanupDir) rmSync(dir, { recursive: true, force: true })
  }

  return {
    ctx, dir, root, workspace, agents, sessions, registrations, emitted, cleanups,
    emit, finishTurn, createRoot, startHost, callTool, toolJson, cleanup,
    advance: ms => { clock += ms }, now: () => clock,
  }
}

test('消息板状态：只追加、@ 解析、分组与保留名规则', () => {
  const swarm = state.createSwarm({
    id: 's1', title: 'T', coordinatorSessionId: 'root', cwd: '/w',
    config: { maxWorkers: 3, stallTimeoutMs: 30000 }, now: 1,
  })
  state.addMember(swarm, { name: 'fix-1', role: 'worker', brief: 'a', sessionId: 'm1', group: 'fix', now: 2 })
  state.addMember(swarm, { name: 'fix-2', role: 'worker', brief: 'b', sessionId: 'm2', group: 'fix', now: 2 })
  state.addMember(swarm, { name: 'verifier', role: 'verifier', brief: 'v', sessionId: 'm3', now: 2 })

  const post = state.appendPost(swarm, { from: 'coordinator', to: ['fix'], text: '请修复 @verifier 复核', ts: 5 })
  assert.equal(post.seq, 1)
  assert.deepEqual(post.to, ['fix', 'verifier'])
  assert.equal(swarm.nextSeq, 2)

  const routed = state.resolveMentions(swarm, post.to, post.from)
  assert.equal(routed.coordinator, false)
  assert.deepEqual(routed.members.map(member => member.name), ['fix-1', 'fix-2', 'verifier'])

  const all = state.resolveMentions(swarm, ['all'], 'fix-1')
  assert.equal(all.coordinator, true)
  assert.deepEqual(all.members.map(member => member.name).sort(), ['fix-2', 'verifier'])

  const prefs = state.normalizePrefs({ maxWorkers: 99, stallTimeoutMs: 1, isolateWorktrees: false })
  assert.equal(prefs.maxWorkers, state.DEFAULT_PREFS.maxWorkers)
  assert.equal(prefs.stallTimeoutMs, 15000)
  assert.equal(prefs.isolateWorktrees, false)
  assert.equal(state.titleFromTask('# 修 复\n细节'), '修 复')
  assert.notEqual(state.validateMemberName('Monitor'), null)
  assert.notEqual(state.validateMemberName('monitor'), null)
  assert.equal(state.validateMemberName('parser'), null)
})

test('/swarm 命令：启动、状态、停止，协调者获得工具与策略', async () => {
  const f = createFixture()
  const host = f.startHost()
  const root = f.createRoot()
  try {
    const started = await host.command({ agent: root, rawInput: '为三个 API 处理函数补上输入校验并运行测试' })
    assert.equal(started.kind, 'success')
    assert.match(started.text, /蜂群已启动/)

    const view = host.view(root.id)
    assert.equal(view.viewer.role, 'coordinator')
    assert.equal(view.swarm.status, 'active')
    assert.equal(view.swarm.members.length, 1)
    assert.equal(view.swarm.members[0].role, 'monitor')
    assert.equal(view.swarm.posts.length, 1)

    assert.equal(root.followups.length, 1)
    assert.equal(root.followups[0].content[0].text, '为三个 API 处理函数补上输入校验并运行测试')
    assert.equal(root.followups[0].source.kind, 'user')

    assert.deepEqual(
      f.registrations.tools.getAll(root).map(tool => tool.name).sort(),
      ['swarm_finish', 'swarm_post', 'swarm_read', 'swarm_retire', 'swarm_set_model', 'swarm_spawn'].sort(),
    )
    assert.match(f.registrations.section.text({ agent: root }), /协调者（coordinator）/)
    assert.equal(f.registrations.section.text({ agent: { id: 'unrelated' } }), '')

    const again = await host.command({ agent: root, rawInput: '另一个任务' })
    assert.equal(again.kind, 'error')
    assert.match(again.text, /已有进行中的蜂群/)

    const status = await host.command({ agent: root, rawInput: 'status' })
    assert.equal(status.kind, 'success')
    assert.match(status.text, /状态：active/)

    const subagent = f.createRoot('child', { origin: 'subagent', delegationDepth: 1 })
    const refused = await host.command({ agent: subagent, rawInput: '子代理里启动' })
    assert.equal(refused.kind, 'error')
    assert.match(refused.text, /顶层会话/)

    const stopped = await host.command({ agent: root, rawInput: 'stop' })
    assert.equal(stopped.kind, 'success')
    assert.equal(host.view(root.id).swarm.status, 'stopped')
    await assert.rejects(() => f.callTool('swarm_spawn', root, { name: 'parser', brief: 'x' }), /不在进行中/)

    const restarted = await host.command({ agent: root, rawInput: '重新开始' })
    assert.equal(restarted.kind, 'success')
    assert.equal(host.view(root.id).swarm.status, 'active')
  } finally {
    f.cleanup()
  }
})

test('swarm_spawn：命名成员、公开简报、工具集、只读限制与成员上限', async () => {
  const f = createFixture()
  const host = f.startHost({
    prefs: { maxWorkers: 2, verifierModel: { provider: 'verify-co', model: 'checker' } },
  })
  const root = f.createRoot()
  try {
    await host.command({ agent: root, rawInput: '实现并验证' })
    const parser = await f.toolJson('swarm_spawn', root, {
      name: 'parser', brief: '负责解析器；不要改测试；完成后提交',
    })
    assert.equal(parser.ok, true)
    assert.equal(parser.workspace.kind, 'shared')

    const worker = f.agents.get(parser.member.sessionId)
    assert.ok(worker)
    assert.equal(worker.session.header.parentSession, root.id)
    assert.equal(worker.session.header.origin, 'subagent')
    assert.equal(worker.session.header.cwd, f.workspace)
    assert.equal(worker.status, 'running')
    assert.equal(worker.followups.length, 1)
    assert.deepEqual(worker.model.current(), { provider: 'deepseek', model: 'deepseek-chat' })

    assert.deepEqual(f.registrations.tools.getAll(worker).map(tool => tool.name).sort(), ['swarm_post', 'swarm_read'])
    assert.equal(f.registrations.tools.get('swarm_spawn', worker), undefined)
    assert.match(f.registrations.section.text({ agent: worker }), /成员 @parser（角色：worker）/)
    assert.match(f.registrations.section.text({ agent: worker }), /负责解析器/)

    const swarm = host.view(root.id).swarm
    assert.ok(swarm.posts.some(post => post.kind === 'brief' && post.from === 'coordinator' && post.to.includes('parser')))
    assert.ok(swarm.posts.some(post => post.kind === 'notice' && /不是 Git 仓库/.test(post.text)))

    const verifier = await f.toolJson('swarm_spawn', root, {
      name: 'verifier', role: 'verifier', brief: '只读验证实现',
    })
    const verifierAgent = f.agents.get(verifier.member.sessionId)
    assert.deepEqual(verifier.member.model, { provider: 'verify-co', model: 'checker' })
    assert.deepEqual(verifierAgent.model.current(), { provider: 'verify-co', model: 'checker' })
    assert.deepEqual(verifierAgent.restrictions, [{ deny: state.WRITE_TOOL_NAMES }])
    assert.match(f.registrations.guard({ agent: verifierAgent, name: 'write' })?.reason ?? '', /只读成员/)
    assert.equal(f.registrations.guard({ agent: verifierAgent, name: 'swarm_post' }), undefined)
    assert.equal(f.registrations.guard({ agent: worker, name: 'write' }), undefined)
    assert.match(f.registrations.section.text({ agent: verifierAgent }), /对抗验证者/)

    await assert.rejects(() => f.callTool('swarm_spawn', root, { name: 'docs', brief: '写文档' }), /成员上限/)
    assert.equal(f.registrations.tools.get('swarm_spawn', worker), undefined)
    await assert.rejects(() => f.callTool('swarm_spawn', root, { name: 'Bad Name', brief: 'x' }), /小写字母/)

    f.finishTurn(worker, { kind: 'completed' })
    f.finishTurn(verifierAgent, { kind: 'completed' })
    const retired = await f.toolJson('swarm_retire', root, { name: 'verifier' })
    assert.equal(retired.member.state, 'retired')
    const research = await f.toolJson('swarm_spawn', root, { name: 'scout', role: 'researcher', brief: '只读调查' })
    const scout = f.agents.get(research.member.sessionId)
    assert.deepEqual(scout.restrictions, [{ deny: state.WRITE_TOOL_NAMES }])
    assert.match(f.registrations.section.text({ agent: scout }), /只读调查员/)
  } finally {
    f.cleanup()
  }
})

test('消息板 @ 唤醒、私信不进消息板、错误暂停不自动恢复', async () => {
  const f = createFixture()
  const host = f.startHost({ prefs: { maxWorkers: 3, isolateWorktrees: false } })
  const root = f.createRoot()
  try {
    await host.command({ agent: root, rawInput: '任务' })
    const p = await f.toolJson('swarm_spawn', root, { name: 'fix-1', group: 'fix', brief: '修一' })
    const q = await f.toolJson('swarm_spawn', root, { name: 'fix-2', group: 'fix', brief: '修二' })
    const v = await f.toolJson('swarm_spawn', root, { name: 'verifier', role: 'verifier', brief: '验证' })
    const a = f.agents.get(p.member.sessionId)
    const b = f.agents.get(q.member.sessionId)
    const verifier = f.agents.get(v.member.sessionId)
    root.followups.length = 0
    a.followups.length = 0
    b.followups.length = 0
    verifier.followups.length = 0

    f.finishTurn(a)
    f.finishTurn(b)
    f.finishTurn(verifier)
    let swarm = host.view(root.id).swarm
    assert.equal(swarm.members.find(member => member.name === 'fix-1').state, 'waiting')

    const posted = await f.toolJson('swarm_post', a, { text: '完成了 @verifier 请复核', kind: 'report' })
    assert.equal(posted.to.includes('verifier'), true)
    assert.deepEqual(posted.delivered.members, ['verifier'])
    assert.equal(verifier.followups.length, 1)
    assert.match(verifier.followups[0].content[0].text, /蜂群消息板 #/)
    assert.equal(b.followups.length, 0)

    f.finishTurn(verifier)
    verifier.followups.length = 0
    const groupPost = await f.toolJson('swarm_post', root, { text: '@fix 请同步进展' })
    assert.deepEqual(groupPost.delivered.members.sort(), ['fix-1', 'fix-2'])
    assert.equal(a.followups.length, 1)
    assert.equal(b.followups.length, 1)

    const read = JSON.parse(await f.callTool('swarm_read', root, { since: 2, limit: 2 }))
    assert.equal(read.posts[0].seq, 3)
    assert.equal(read.posts.length <= 2, true)
    assert.equal(read.members.some(member => member.name === 'fix-1'), true)

    f.finishTurn(a)
    f.finishTurn(b)
    a.followups.length = 0
    const postsBeforeDm = host.view(root.id).swarm.posts.length
    const dm = await host.api({ action: 'dm', sessionId: root.id, member: 'fix-1', text: '先跑单元测试' })
    assert.equal(dm.ok, true)
    assert.equal(host.view(root.id).swarm.posts.length, postsBeforeDm)
    assert.equal(a.followups.length, 1)
    assert.match(a.followups[0].content[0].text, /用户私信/)
    assert.equal(a.followups[0].source.kind, 'user')

    f.finishTurn(b, { kind: 'error', error: { code: 'QUOTA', message: 'quota exhausted' } })
    swarm = host.view(root.id).swarm
    const pausedMember = swarm.members.find(member => member.name === 'fix-2')
    assert.equal(pausedMember.state, 'paused')
    assert.match(pausedMember.pausedReason, /QUOTA/)

    b.followups.length = 0
    const wake = await f.toolJson('swarm_post', root, { text: '@fix-2 余额已恢复，请继续' })
    assert.equal(wake.delivered.members.includes('fix-2'), true)
    assert.equal(b.followups.length, 1)
    assert.equal(host.view(root.id).swarm.members.find(member => member.name === 'fix-2').state, 'active')

    assert.equal((await host.api({ action: 'dm', sessionId: v.member.sessionId, member: 'fix-1', text: 'x' })).ok, true)
    await assert.rejects(() => host.api({ action: 'retire', sessionId: v.member.sessionId, name: 'fix-1' }), /只有协调者会话/)
  } finally {
    f.cleanup()
  }
})

test('swarm_set_model 切换模型，暂停成员换模型后唤醒；swarm_finish 收尾', async () => {
  const f = createFixture()
  const host = f.startHost({ prefs: { maxWorkers: 2, isolateWorktrees: false } })
  const root = f.createRoot()
  try {
    await host.command({ agent: root, rawInput: '切换模型' })
    const spawned = await f.toolJson('swarm_spawn', root, { name: 'fixer', brief: '修复' })
    const agent = f.agents.get(spawned.member.sessionId)
    agent.followups.length = 0
    f.finishTurn(agent, { kind: 'error', error: { code: 'QUOTA', message: 'quota exhausted' } })
    agent.followups.length = 0
    assert.equal(host.view(root.id).swarm.members.find(member => member.name === 'fixer').state, 'paused')

    const changed = await f.toolJson('swarm_set_model', root, { name: 'fixer', model: { provider: 'p2', model: 'm2' } })
    assert.deepEqual(changed.member.model, { provider: 'p2', model: 'm2' })
    assert.deepEqual(agent.selected, { provider: 'p2', model: 'm2' })
    assert.equal(agent.followups.length, 1)
    assert.match(agent.followups[0].content[0].text, /模型切换/)
    assert.equal(host.view(root.id).swarm.members.find(member => member.name === 'fixer').state, 'active')

    const apiChanged = await host.api({ action: 'set-model', sessionId: root.id, name: 'fixer', model: { provider: 'p3', model: 'm3' } })
    assert.equal(apiChanged.ok, true)
    assert.deepEqual(agent.selected, { provider: 'p3', model: 'm3' })

    const finished = await f.toolJson('swarm_finish', root, { summary: '全部完成，分支待审阅' })
    assert.equal(finished.status, 'done')
    const swarm = host.view(root.id).swarm
    assert.equal(swarm.status, 'done')
    assert.equal(swarm.posts.at(-1).kind, 'done')
    assert.equal(swarm.posts.at(-1).text, '全部完成，分支待审阅')
    await assert.rejects(() => f.callTool('swarm_spawn', root, { name: 'late', brief: 'x' }), /不在进行中/)
    const posted = await f.toolJson('swarm_post', agent, { text: '完成后的补充说明' })
    assert.equal(posted.ok, true)
  } finally {
    f.cleanup()
  }
})

test('独立工作区（本地克隆）：脏工作区拒绝移除，提交后取回主仓库分支，不自动合并', async () => {
  const f = createFixture({ withGit: true })
  const host = f.startHost({ prefs: { maxWorkers: 2, isolateWorktrees: true } })
  const root = f.createRoot()
  try {
    await host.command({ agent: root, rawInput: '修改 README 并验证' })
    const spawned = await f.toolJson('swarm_spawn', root, { name: 'writer', brief: '修改 README.md' })
    assert.equal(spawned.workspace.kind, 'isolated')
    const worktreePath = spawned.workspace.path
    const branch = spawned.workspace.branch
    assert.equal(existsSync(worktreePath), true)
    assert.match(branch, /^swarm\/[a-z0-9]+\/writer$/)
    const worker = f.agents.get(spawned.member.sessionId)
    assert.equal(worker.session.header.cwd, worktreePath)

    writeFileSync(join(worktreePath, 'README.md'), '# changed\n')
    await assert.rejects(() => f.callTool('swarm_retire', root, { name: 'writer' }), /未提交改动/)
    assert.notEqual(host.view(root.id).swarm.members.find(member => member.name === 'writer').state, 'retired')

    execFileSync('git', ['add', 'README.md'], { cwd: worktreePath })
    execFileSync('git', ['commit', '-q', '-m', 'update readme'], { cwd: worktreePath })
    const retired = await f.toolJson('swarm_retire', root, { name: 'writer' })
    assert.equal(retired.member.state, 'retired')
    assert.equal(retired.branchKept, true)
    assert.equal(retired.commits, 1)
    assert.equal(existsSync(worktreePath), false)
    const branches = execFileSync('git', ['branch', '--list', branch], { cwd: f.workspace, encoding: 'utf8' })
    assert.match(branches, /writer/)
    const mainReadme = execFileSync('git', ['show', 'HEAD:README.md'], { cwd: f.workspace, encoding: 'utf8' })
    assert.equal(mainReadme, '# test\n')

    const second = await f.toolJson('swarm_spawn', root, { name: 'dirty', brief: '改文件' })
    writeFileSync(join(second.workspace.path, 'scratch.txt'), 'x')
    const forced = await f.toolJson('swarm_retire', root, { name: 'dirty', force: true })
    assert.equal(forced.commits, 0)
    assert.equal(forced.branchKept, false)
    assert.equal(existsSync(second.workspace.path), false)
  } finally {
    f.cleanup()
  }
})

test('@monitor 仅在全员停摆且任务未完成时提醒一次，有新进展后重新武装', async () => {
  const f = createFixture()
  const host = f.startHost({
    prefs: { maxWorkers: 2, isolateWorktrees: false, stallTimeoutMs: 60000 },
  })
  const root = f.createRoot()
  try {
    await host.command({ agent: root, rawInput: '长任务' })
    f.advance(120000)
    await host.tick()
    assert.equal(host.view(root.id).swarm.posts.some(post => post.from === 'monitor'), false)

    f.finishTurn(root)
    root.followups.length = 0
    f.advance(60000)
    await host.tick()
    const warned = host.view(root.id).swarm.posts.filter(post => post.from === 'monitor')
    assert.equal(warned.length, 1)
    assert.equal(warned[0].to.includes('coordinator'), true)
    assert.match(warned[0].text, /全员已停摆/)
    assert.equal(root.followups.length, 1)
    assert.match(root.followups[0].content[0].text, /全员已停摆/)

    f.finishTurn(root)
    root.followups.length = 0
    f.advance(120000)
    await host.tick()
    assert.equal(host.view(root.id).swarm.posts.filter(post => post.from === 'monitor').length, 1)
    assert.equal(root.followups.length, 0)

    await f.callTool('swarm_post', root, { text: '继续推进' })
    f.finishTurn(root)
    root.followups.length = 0
    f.advance(60000)
    await host.tick()
    assert.equal(host.view(root.id).swarm.posts.filter(post => post.from === 'monitor').length, 2)
    assert.equal(root.followups.length, 1)
  } finally {
    f.cleanup()
  }
})

test('重启后从 profile 目录恢复成员与消息板，并冷恢复成员会话', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-swarm-reload-'))
  const f1 = createFixture({ dir, cleanupDir: false })
  const host1 = f1.startHost({ prefs: { maxWorkers: 2, isolateWorktrees: false } })
  const root1 = f1.createRoot()
  await host1.command({ agent: root1, rawInput: '长期任务' })
  const spawned = await f1.toolJson('swarm_spawn', root1, { name: 'worker', brief: '干活' })
  const worker = f1.agents.get(spawned.member.sessionId)
  f1.finishTurn(worker)
  const savedSessions = new Map(f1.sessions)
  host1.dispose()
  for (const dispose of f1.cleanups.splice(0)) {
    try { dispose() } catch { /* already disposed */ }
  }

  const f2 = createFixture({ dir })
  try {
    for (const [id, saved] of savedSessions) f2.sessions.set(id, saved)
    const host2 = f2.startHost()
    const root2 = f2.createRoot('root-1')
    const view = host2.view(root2.id)
    assert.equal(view.swarm.title, '长期任务')
    assert.equal(view.swarm.members.some(member => member.name === 'worker'), true)
    assert.ok(view.swarm.posts.length >= 2)
    assert.ok(f2.registrations.tools.get('swarm_spawn', root2))

    root2.followups.length = 0
    const posted = await f2.toolJson('swarm_post', root2, { text: '@worker 请继续' })
    assert.deepEqual(posted.delivered.members, ['worker'])
    const resumed = f2.agents.get(spawned.member.sessionId)
    assert.ok(resumed)
    assert.equal(resumed.followups.length, 1)
    assert.match(resumed.followups[0].content[0].text, /蜂群消息板/)
    assert.deepEqual(f2.registrations.tools.getAll(resumed).map(tool => tool.name).sort(), ['swarm_post', 'swarm_read'])
  } finally {
    f2.cleanup()
  }
})

test('owner API 路由：仅接受带头的 JSON POST，并支持 get/prefs/stop', async () => {
  const f = createFixture()
  const host = f.startHost()
  const root = f.createRoot()
  try {
    const handler = route(host.api)
    assert.equal(handler.path, '/api/swarm-silicon-based')
    const call = async (body, headers = { 'content-type': 'application/json', 'x-dsh-swarm': '1' }, method = 'POST') => {
      const request = {
        method,
        headers: new Headers(headers),
        text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
      }
      const response = await handler.fetch(request)
      return { status: response.status, body: await response.json() }
    }

    assert.equal((await call({ action: 'get', sessionId: root.id }, { 'content-type': 'application/json' })).status, 400)
    assert.equal((await call({ action: 'get', sessionId: root.id }, { 'content-type': 'application/json', 'x-dsh-swarm': '1' }, 'GET')).status, 400)
    assert.equal((await call('not json')).body.ok, false)

    await host.command({ agent: root, rawInput: '路由测试' })
    const got = await call({ action: 'get', sessionId: root.id })
    assert.equal(got.status, 200)
    assert.equal(got.body.ok, true)
    assert.equal(got.body.viewer.role, 'coordinator')
    assert.equal(got.body.swarm.status, 'active')

    const prefs = await call({ action: 'prefs', sessionId: root.id, prefs: { maxWorkers: 6, isolateWorktrees: false, stallTimeoutMs: 300000 } })
    assert.equal(prefs.body.ok, true)
    assert.equal(host.view(root.id).swarm.config.maxWorkers, 6)

    const unknown = await call({ action: 'nope' })
    assert.equal(unknown.body.ok, false)
    assert.match(unknown.body.message, /未知操作/)

    const stopped = await call({ action: 'stop', sessionId: root.id })
    assert.equal(stopped.body.ok, true)
    assert.equal(host.view(root.id).swarm.status, 'stopped')
  } finally {
    f.cleanup()
  }
})
