/**
 * Swarm orchestrator: the coordinator's tools, member agents, message board
 * routing, deterministic stall monitor, and the owner API route used by the
 * web client. All mutations serialize through one queue so concurrent tool
 * calls cannot interleave member or worktree state.
 */
import { randomUUID } from 'node:crypto'
import {
  NS, ROLES, READONLY_ROLES, WRITE_TOOL_NAMES,
  normalizeModel, normalizePrefs, titleFromTask, resolveMentions,
  createSwarm, addMember, getMember, updateMember, appendPost, publicSwarm, publicMember,
  activeWorkers, validateMemberName, normalizeGroup,
} from './state.js'
import { createSwarmStore } from './store.js'
import { createWorktreeManager } from './worktree.js'
import { COORDINATOR_TOOLS, MEMBER_TOOLS, createSwarmTools } from './tools.js'
import {
  coordinatorPolicy, memberPolicy, taskMessage, mentionMessageForMember, mentionMessageForCoordinator, USAGE,
} from './policy.js'

function messageOf(error) {
  return error?.message ? String(error.message) : String(error)
}

function userMessage(text, source) {
  return { id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source }
}

function modelOptions(model) {
  if (!model) return undefined
  return {
    provider: model.provider,
    model: model.model,
    ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}),
  }
}

/** Owns the per-agent tool sets and plugs into ctx.tools.include(). */
class AgentScopedTools {
  constructor() {
    this.tools = new Map()
    this.byAgent = new WeakMap()
  }
  add(tool) {
    this.tools.set(tool.name, tool)
  }
  set(agent, names) {
    const unknown = names.filter(name => !this.tools.has(name))
    if (unknown.length > 0) throw new Error(`unknown swarm tool(s): ${unknown.join(', ')}`)
    this.byAgent.set(agent, new Set(names))
  }
  get(name, scope) {
    if (scope !== undefined && !this.byAgent.get(scope)?.has(name)) return undefined
    return this.tools.get(name)
  }
  getAll(scope) {
    const all = [...this.tools.values()]
    if (scope === undefined) return all
    const names = this.byAgent.get(scope)
    return names === undefined ? [] : all.filter(tool => names.has(tool.name))
  }
}

export function createSwarmHost(ctx, options = {}) {
  const root = options.root
  if (typeof root !== 'string' || !root) throw new Error('swarm: root directory is required')
  const clock = options.now ?? (() => Date.now())
  const logger = options.logger ?? ctx.logger ?? console
  const store = createSwarmStore(root)
  const worktrees = createWorktreeManager({ rootDir: root, run: options.run })
  const tools = new AgentScopedTools()
  let prefs = normalizePrefs(options.prefs ?? {})
  let disposed = false

  const swarms = new Map()
  const byCoordinator = new Map()
  const byMember = new Map()
  const handles = new Map()
  const resuming = new Map()
  const restrictedAgents = new WeakSet()
  let queue = Promise.resolve()

  function enqueue(task) {
    const run = queue.then(task, task)
    queue = run.catch(() => undefined)
    return run
  }

  function save(swarm) {
    try { store.save(swarm) } catch (error) { logger.warn?.(`swarm: saving state failed: ${messageOf(error)}`) }
  }

  function indexSwarm(swarm) {
    swarms.set(swarm.id, swarm)
    byCoordinator.set(swarm.coordinatorSessionId, swarm.id)
    for (const member of swarm.members) {
      if (member.sessionId) byMember.set(member.sessionId, { swarmId: swarm.id, name: member.name })
    }
  }

  function entryOfAgent(agentId) {
    const coordinatorSwarm = byCoordinator.get(agentId)
    if (coordinatorSwarm !== undefined) {
      const swarm = swarms.get(coordinatorSwarm)
      if (swarm) return { swarm, isCoordinator: true, member: null }
    }
    const ref = byMember.get(agentId)
    if (ref) {
      const swarm = swarms.get(ref.swarmId)
      const member = swarm && getMember(swarm, ref.name)
      if (swarm && member) return { swarm, isCoordinator: false, member }
    }
    return null
  }

  function swarmBySession(sessionId) {
    const coordinatorSwarm = byCoordinator.get(sessionId)
    if (coordinatorSwarm !== undefined) return { swarm: swarms.get(coordinatorSwarm), isCoordinator: true }
    const ref = byMember.get(sessionId)
    if (ref) return { swarm: swarms.get(ref.swarmId), isCoordinator: false, member: ref.name }
    return null
  }

  function currentModelOf(agent) {
    try {
      const current = agent?.model?.current?.()
      if (current?.provider && current?.model) return normalizeModel(current) ?? null
    } catch { /* fall back to creation options */ }
    const options = agent?.options ?? {}
    if (options.provider && options.model) {
      return normalizeModel({ provider: options.provider, model: options.model, reasoningEffort: options.reasoningEffort }) ?? null
    }
    return null
  }

  function syncToolsFor(agent) {
    const entry = entryOfAgent(agent?.id)
    if (!entry) return
    const names = entry.isCoordinator ? COORDINATOR_TOOLS : entry.member.role === 'monitor' ? [] : MEMBER_TOOLS
    try { tools.set(agent, names) } catch (error) { logger.warn?.(`swarm: syncing tools failed: ${messageOf(error)}`) }
  }

  function presetOfCoordinator(coordinatorAgent) {
    const presets = coordinatorAgent.ctx?.get?.('agentPresets') ?? (typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined)
    if (!presets?.composedPreset) return undefined
    try { return presets.composedPreset(coordinatorAgent.ctx) } catch { return undefined }
  }

  function delegatedPolicyFor(coordinatorAgent) {
    let permissionPreset
    try {
      const current = ctx.get?.('permissionPresets')?.current?.(coordinatorAgent.session)
      if (current === 'auto' || current === 'danger-full-access') permissionPreset = current
    } catch { /* default preset */ }
    let sandboxMode
    try { sandboxMode = ctx.get?.('sandboxPolicy')?.overrideOf?.(coordinatorAgent.session) } catch { /* default mode */ }
    const pinApproval = typeof ctx.get === 'function' && ctx.get('approval') !== undefined
    return { permissionPreset, sandboxMode, approvalPolicy: pinApproval ? 'never' : undefined }
  }

  function restrictReadOnly(agentCtx, member, agent) {
    if (!READONLY_ROLES.has(member.role) || (agent && restrictedAgents.has(agent))) return
    try {
      agentCtx?.tools?.restrict?.({ deny: WRITE_TOOL_NAMES })
      if (agent) restrictedAgents.add(agent)
    } catch (error) {
      logger.warn?.(`swarm: restricting read-only tools failed: ${messageOf(error)}`)
    }
  }

  function policyFor(agent) {
    const entry = entryOfAgent(agent?.id)
    if (!entry) return ''
    return entry.isCoordinator ? coordinatorPolicy(entry.swarm) : memberPolicy(entry.swarm, entry.member)
  }

  function requireActiveSwarm(agent) {
    const id = byCoordinator.get(agent?.id)
    const swarm = id ? swarms.get(id) : undefined
    if (!swarm) throw new Error('当前会话没有蜂群。请先用 /swarm <任务> 启动蜂群。')
    if (swarm.status !== 'active') throw new Error(`蜂群当前不在进行中（${swarm.status}）。用 /swarm <任务> 启动新的蜂群。`)
    return swarm
  }

  function deliver(agent, text, source) {
    agent.followup(userMessage(text, source))
  }

  async function ensureMemberAgent(swarm, member) {
    const live = ctx.agents.get(member.sessionId)
    if (live) {
      syncToolsFor(live)
      return live
    }
    const pending = resuming.get(member.sessionId)
    if (pending) return pending
    const resume = (async () => {
      const handle = await ctx.agents.resume({
        resumeSessionId: member.sessionId,
        agentOptions: modelOptions(member.model ?? (member.role === 'verifier' ? swarm.config.verifierModel : null) ?? currentModelOf(ctx.agents.get(swarm.coordinatorSessionId))),
      })
      handles.set(member.sessionId, handle)
      syncToolsFor(handle.agent)
      restrictReadOnly(handle.agent.ctx, member, handle.agent)
      return handle.agent
    })().finally(() => resuming.delete(member.sessionId))
    resuming.set(member.sessionId, resume)
    return resume
  }

  async function wakeMember(swarm, member, text, source) {
    try {
      const agent = await ensureMemberAgent(swarm, member)
      deliver(agent, text, source)
      if (member.state !== 'active') {
        member.state = 'active'
        member.pausedReason = null
      }
      member.lastActiveAt = clock()
      swarm.updatedAt = clock()
      save(swarm)
      return true
    } catch (error) {
      member.state = 'paused'
      member.pausedReason = `唤醒失败：${messageOf(error)}`
      swarm.updatedAt = clock()
      appendPost(swarm, {
        from: 'system', kind: 'notice', ts: clock(),
        text: `成员 @${member.name} 无法唤醒：${messageOf(error)}`,
      })
      save(swarm)
      return false
    }
  }

  async function routePost(swarm, post) {
    const delivered = { coordinator: false, members: [] }
    if (post.from === 'system' || post.from === 'monitor' && post.to.length === 0) return delivered
    const resolved = resolveMentions(swarm, post.to, post.from)
    if (resolved.coordinator) {
      const coordinator = ctx.agents.get(swarm.coordinatorSessionId)
      if (coordinator) {
        try {
          deliver(coordinator, mentionMessageForCoordinator(swarm, post), {
            kind: 'swarm-board', form: 'relay', swarmId: swarm.id, sender: post.from, seq: post.seq,
          })
          delivered.coordinator = true
        } catch (error) {
          logger.warn?.(`swarm: waking coordinator failed: ${messageOf(error)}`)
        }
      }
    }
    for (const member of resolved.members) {
      const ok = await wakeMember(swarm, member, mentionMessageForMember(swarm, member, post), {
        kind: 'swarm-board', form: 'relay', swarmId: swarm.id, sender: post.from, seq: post.seq,
      })
      if (ok) delivered.members.push(member.name)
    }
    return delivered
  }

  async function startInSwarm(coordinatorAgent, task) {
    const header = coordinatorAgent.session?.header ?? {}
    if ((header.delegationDepth ?? 0) > 0 || header.origin === 'subagent' || header.origin === 'side') {
      throw new Error('只能在顶层会话中启动蜂群；子代理或侧聊会话不能作为协调者。')
    }
    const existingId = byCoordinator.get(coordinatorAgent.id)
    const existing = existingId ? swarms.get(existingId) : undefined
    if (existing?.status === 'active') {
      throw new Error('当前会话已有进行中的蜂群。直接向协调者发送新指令，或先用 /swarm stop 结束它。')
    }
    if (existing) await releaseSwarmAgents(existing)
    const cwd = header.cwd
    if (typeof cwd !== 'string' || !cwd) throw new Error('当前会话没有工作目录，无法启动蜂群。')
    const text = String(task ?? '').trim()
    if (!text) throw new Error('请在 /swarm 后输入任务。')
    const swarm = createSwarm({
      id: randomUUID(), title: titleFromTask(text), coordinatorSessionId: coordinatorAgent.id,
      cwd, config: prefs, now: clock(),
    })
    indexSwarm(swarm)
    appendPost(swarm, {
      from: 'system', kind: 'notice', ts: clock(),
      text: `蜂群已启动：${swarm.title}（协调者 @coordinator，成员上限 ${swarm.config.maxWorkers}）。`,
    })
    syncToolsFor(coordinatorAgent)
    save(swarm)
    try {
      deliver(coordinatorAgent, text, { kind: 'user' })
    } catch (error) {
      swarm.status = 'stopped'
      appendPost(swarm, { from: 'system', kind: 'notice', ts: clock(), text: `协调者不可用：${messageOf(error)}` })
      save(swarm)
      throw error
    }
    return swarm
  }

  async function releaseSwarmAgents(swarm) {
    for (const member of swarm.members) {
      if (!member.sessionId) continue
      const handle = handles.get(member.sessionId)
      if (handle) {
        handles.delete(member.sessionId)
        try { await handle.dispose() } catch { /* best effort */ }
      }
      byMember.delete(member.sessionId)
    }
    byCoordinator.delete(swarm.coordinatorSessionId)
    swarms.delete(swarm.id)
  }

  async function stopInSwarm(swarm) {
    if (swarm.status !== 'active') throw new Error(`蜂群当前不在进行中（${swarm.status}）。`)
    swarm.status = 'stopped'
    for (const member of swarm.members) {
      if (member.role === 'monitor' || member.state === 'retired') continue
      const agent = member.sessionId ? ctx.agents.get(member.sessionId) : undefined
      if (agent && agent.status === 'running') {
        try { agent.cancel({ kind: 'user' }) } catch { /* best effort */ }
      }
      if (member.state === 'active') member.state = 'waiting'
    }
    appendPost(swarm, {
      from: 'system', kind: 'notice', ts: clock(),
      text: '蜂群已停止。成员会话与分支保留，不再唤醒或监控。',
    })
    save(swarm)
    return publicSwarm(swarm)
  }

  async function spawn(coordinatorAgent, args) {
    return enqueue(async () => {
      const swarm = requireActiveSwarm(coordinatorAgent)
      const name = String(args.name ?? '').trim()
      const nameError = validateMemberName(name)
      if (nameError) throw new Error(nameError)
      if (getMember(swarm, name)) throw new Error(`成员 @${name} 已存在。`)
      const role = args.role ?? 'worker'
      if (!ROLES.has(role)) throw new Error(`未知成员角色：${role}`)
      const brief = String(args.brief ?? '').trim()
      if (!brief) throw new Error('brief 不能为空。')
      if (brief.length > 8000) throw new Error('brief 超过 8000 字符上限。')
      let group = null
      if (args.group !== undefined) {
        group = normalizeGroup(args.group)
        if (group === undefined) throw new Error('group 名称无效：使用小写字母开头的字母、数字或连字符。')
      }
      if (activeWorkers(swarm).length >= swarm.config.maxWorkers) {
        throw new Error(`已达到成员上限 ${swarm.config.maxWorkers}。先移除空闲成员，或在设置中调高上限。`)
      }
      let requestedModel = null
      if (args.model !== undefined) {
        requestedModel = normalizeModel(args.model)
        if (!requestedModel) throw new Error('model 需要完整的 provider 和 model。')
      }
      const model = requestedModel
        ?? (role === 'verifier' ? swarm.config.verifierModel : null)
        ?? currentModelOf(coordinatorAgent)
      if (!model) throw new Error('无法确定成员模型：请在调用中提供 model，或确保协调者会话已选择模型。')

      const isolate = typeof args.isolate === 'boolean' ? args.isolate : swarm.config.isolateWorktrees
      let worktree = null
      if (isolate) {
        worktree = await worktrees.create({ cwd: swarm.cwd, swarmId: swarm.id, name })
        if (!worktree && !swarm.notices.sharedWorkspace) {
          swarm.notices.sharedWorkspace = true
          appendPost(swarm, {
            from: 'system', kind: 'notice', ts: clock(),
            text: '当前工作区不是 Git 仓库，成员改用共享工作区并行；请注意不要同时修改同一文件。',
          })
        }
      }

      const sessionId = randomUUID()
      addMember(swarm, { name, role, brief, sessionId, model, worktree, group, now: clock() })
      byMember.set(sessionId, { swarmId: swarm.id, name })
      const presetId = presetOfCoordinator(coordinatorAgent)
      const delegatedPolicies = delegatedPolicyFor(coordinatorAgent)
      const memberCwd = worktree?.path ?? swarm.cwd
      const descriptorLabel = brief.replace(/\s+/g, ' ').trim().slice(0, 80) || name
      let handle
      try {
        handle = await ctx.agents.create({
          sessionId,
          meta: {
            cwd: memberCwd,
            parentSession: coordinatorAgent.id,
            origin: 'subagent',
            delegationDepth: 1,
            ...(presetId ? { agentPreset: presetId } : {}),
          },
          agentOptions: modelOptions(model),
          setup: async (agentCtx, agent) => {
            // Compose the coordinator's preset so workers get its file/shell tools
            // instead of only host-global tools such as programmatic runners.
            const childPresets = agentCtx.get?.('agentPresets') ?? (typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined)
            if (presetId) {
              if (!childPresets?.mount) throw new Error('当前环境缺少 agentPresets 服务，无法继承协调者的工具组合。')
              await childPresets.mount(agentCtx, presetId)
              try { agent.session.append('agent-preset/selected', { agentPreset: presetId }) } catch { /* optional log fact */ }
            } else if (childPresets?.composeFrom) {
              childPresets.composeFrom(agentCtx, coordinatorAgent.ctx)
            }
            // Register the child as a continuable subagent so DSH's subagent
            // navigation can open and inspect its conversation.
            try {
              agent.session.append('subagent/descriptor', {
                version: 3, mode: 'continuable', provider: 'spawn', label: descriptorLabel,
              })
              agent.session.append('model/selection', {
                provider: model.provider, model: model.model,
                ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}),
              })
            } catch (error) {
              logger.warn?.(`swarm: appending subagent descriptor failed: ${messageOf(error)}`)
            }
            // Delegated children act within the scope fixed at creation: pin
            // approvals and inherit the parent's explicit permission overrides.
            try { if (delegatedPolicies.sandboxMode !== undefined) agent.session.append('sandbox/mode', { mode: delegatedPolicies.sandboxMode, source: 'delegation' }) } catch { /* best effort */ }
            try { if (delegatedPolicies.approvalPolicy !== undefined) agent.session.append('approval/policy', { policy: delegatedPolicies.approvalPolicy, source: 'delegation' }) } catch { /* best effort */ }
            try { if (delegatedPolicies.permissionPreset !== undefined) agent.session.append('permission/preset', { preset: delegatedPolicies.permissionPreset }) } catch { /* best effort */ }
            tools.set(agent, MEMBER_TOOLS)
            restrictReadOnly(agentCtx, getMember(swarm, name), agent)
          },
        })
      } catch (error) {
        byMember.delete(sessionId)
        swarm.members = swarm.members.filter(member => member.name !== name)
        if (worktree) {
          try { await worktrees.remove({ cwd: swarm.cwd, info: worktree, force: true }) } catch { /* best effort */ }
        }
        throw new Error(`创建成员 @${name} 失败：${messageOf(error)}`)
      }
      handles.set(sessionId, handle)
      try {
        coordinatorAgent.session.append('subagent/catalog', {
          version: 3,
          childId: sessionId,
          childCreatedAt: handle.agent.session.header.createdAt ?? clock(),
          mode: 'continuable',
          label: descriptorLabel,
          name,
        })
      } catch (error) {
        logger.warn?.(`swarm: appending subagent catalog failed: ${messageOf(error)}`)
      }
      syncToolsFor(handle.agent)
      appendPost(swarm, {
        from: 'coordinator', kind: 'brief', to: [name], ts: clock(),
        text: `任务简报 @${name}（${role}）：\n${brief}`,
      })
      updateMember(swarm, name, { state: 'active', lastActiveAt: clock() }, clock())
      save(swarm)
      try {
        deliver(handle.agent, taskMessage(swarm, getMember(swarm, name)), {
          kind: 'swarm-task', form: 'relay', swarmId: swarm.id, sender: 'coordinator',
        })
      } catch (error) {
        updateMember(swarm, name, { state: 'paused', pausedReason: `启动失败：${messageOf(error)}` }, clock())
        appendPost(swarm, {
          from: 'system', kind: 'notice', ts: clock(),
          text: `成员 @${name} 启动失败：${messageOf(error)}`,
        })
        save(swarm)
        throw error
      }
      const current = getMember(swarm, name)
      return {
        ok: true,
        member: publicMember(current),
        workspace: worktree
          ? { kind: 'isolated', path: worktree.path, branch: worktree.branch, base: worktree.base }
          : { kind: 'shared', path: swarm.cwd },
      }
    })
  }

  async function post(agent, args) {
    return enqueue(async () => {
      const entry = entryOfAgent(agent?.id)
      if (!entry) throw new Error('当前会话不属于任何蜂群。')
      const { swarm, member } = entry
      if (member && (member.role === 'monitor' || member.state === 'retired')) {
        throw new Error('已移除的成员不能发帖。')
      }
      const from = entry.isCoordinator ? 'coordinator' : member.name
      const kind = args.kind ?? 'message'
      const created = appendPost(swarm, { from, kind, to: args.to ?? [], text: args.text, ts: clock() })
      const delivered = await routePost(swarm, created)
      save(swarm)
      return { ok: true, seq: created.seq, to: created.to, delivered }
    })
  }

  function read(agent, args = {}) {
    const entry = entryOfAgent(agent?.id)
    if (!entry) throw new Error('当前会话不属于任何蜂群。')
    const { swarm } = entry
    const since = Number.isInteger(args.since) && args.since > 0 ? args.since : 0
    const limit = Number.isInteger(args.limit) ? Math.min(100, Math.max(1, args.limit)) : 30
    let posts = swarm.posts.filter(item => item.seq > since)
    if (typeof args.member === 'string' && args.member.trim()) {
      const target = args.member.trim().replace(/^@/, '').toLowerCase()
      posts = posts.filter(item => item.from === target || item.to.includes(target))
    }
    const sliced = posts.slice(0, limit)
    return {
      swarm: { id: swarm.id, title: swarm.title, status: swarm.status },
      nextSeq: swarm.nextSeq,
      truncated: posts.length > sliced.length,
      posts: sliced,
      members: swarm.members.filter(item => item.role !== 'monitor').map(item => ({
        name: item.name, role: item.role, state: item.state, model: item.model,
        branch: item.worktree?.branch ?? null,
        workspace: item.worktree && !item.worktreeRemoved ? item.worktree.path : null,
        base: item.worktree?.base ?? null,
      })),
    }
  }

  async function setMemberModelInSwarm(swarm, name, model) {
    const member = getMember(swarm, name)
    if (!member || member.role === 'monitor') throw new Error(`没有名为 @${name} 的成员。`)
    if (member.state === 'retired') throw new Error(`成员 @${member.name} 已移除。`)
    let agent
    try { agent = await ensureMemberAgent(swarm, member) } catch (error) {
      throw new Error(`成员 @${member.name} 的会话不可用：${messageOf(error)}`)
    }
    if (typeof agent.model?.select !== 'function') throw new Error('当前 DSH 版本不支持切换成员模型。')
    agent.model.select({
      provider: model.provider, model: model.model,
      ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}),
    })
    member.model = model
    const wasPaused = member.state === 'paused'
    appendPost(swarm, {
      from: 'system', kind: 'notice', ts: clock(),
      text: `已将 @${member.name} 的模型切换为 ${model.provider}/${model.model}。`,
    })
    if (wasPaused) {
      member.state = 'active'
      member.pausedReason = null
      member.lastActiveAt = clock()
      try {
        deliver(agent, `协调者已将你的模型切换为 ${model.provider}/${model.model}，请继续未完成的工作。`, {
          kind: 'swarm-model', form: 'relay', swarmId: swarm.id, sender: 'coordinator',
        })
      } catch { /* the next status event reflects reality */ }
    }
    save(swarm)
    return { ok: true, member: publicMember(member) }
  }

  async function setModel(coordinatorAgent, args) {
    return enqueue(async () => {
      const swarm = requireActiveSwarm(coordinatorAgent)
      const model = normalizeModel(args.model)
      if (!model) throw new Error('model 需要完整的 provider 和 model。')
      return setMemberModelInSwarm(swarm, String(args.name ?? '').trim(), model)
    })
  }

  async function retireInSwarm(swarm, name, { force = false } = {}) {
    const member = getMember(swarm, name)
    if (!member) throw new Error(`没有名为 @${name} 的成员。`)
    if (member.role === 'monitor') throw new Error('@monitor 由蜂群托管，不能移除。')
    if (member.state === 'retired') throw new Error(`成员 @${member.name} 已经移除。`)
    if (member.worktree && !member.worktreeRemoved) {
      const state = await worktrees.status(member.worktree.path)
      if (state.dirty && !force) {
        throw new Error(`成员 @${member.name} 的独立工作区有 ${state.files.length} 个未提交改动。先让它提交改动，或传入 force: true 放弃改动。`)
      }
    }
    const handle = handles.get(member.sessionId)
    if (handle) {
      handles.delete(member.sessionId)
      try { await handle.dispose() } catch (error) { logger.warn?.(`swarm: disposing @${member.name} failed: ${messageOf(error)}`) }
    } else {
      const live = ctx.agents.get(member.sessionId)
      if (live) { try { live.cancel({ kind: 'user' }) } catch { /* best effort */ } }
    }
    let worktreeResult = null
    if (member.worktree && !member.worktreeRemoved) {
      try {
        worktreeResult = await worktrees.remove({ cwd: swarm.cwd, info: member.worktree, force })
      } catch (error) {
        throw new Error(`移除成员 @${member.name} 失败：${messageOf(error)}`)
      }
      member.worktreeRemoved = true
    }
    member.state = 'retired'
    member.retiredAt = clock()
    member.pausedReason = null
    const branchMessage = worktreeResult
      ? (worktreeResult.branchKept
        ? `分支 ${worktreeResult.branch} 已取回主仓库，保留 ${worktreeResult.commits} 个提交待审阅（未合并）`
        : `分支 ${worktreeResult.branch} 无新提交，已清理`)
      : '共享工作区，无独立工作区'
    appendPost(swarm, {
      from: 'system', kind: 'notice', ts: clock(),
      text: `成员 @${member.name} 已移除；${branchMessage}。`,
    })
    save(swarm)
    return {
      ok: true,
      member: publicMember(member),
      branch: worktreeResult?.branch ?? null,
      commits: worktreeResult?.commits ?? 0,
      branchKept: worktreeResult?.branchKept ?? false,
    }
  }

  async function retire(coordinatorAgent, args) {
    return enqueue(async () => {
      const swarm = requireActiveSwarm(coordinatorAgent)
      return retireInSwarm(swarm, String(args.name ?? '').trim(), { force: args.force === true })
    })
  }

  async function finish(coordinatorAgent, args) {
    return enqueue(async () => {
      const swarm = requireActiveSwarm(coordinatorAgent)
      const summary = String(args.summary ?? '').trim()
      if (!summary) throw new Error('summary 不能为空。')
      swarm.status = 'done'
      appendPost(swarm, { from: 'coordinator', kind: 'done', to: ['all'], text: summary, ts: clock() })
      save(swarm)
      return { ok: true, status: swarm.status }
    })
  }

  async function dm(sessionId, { member: memberName, text }) {
    return enqueue(async () => {
      const found = swarmBySession(sessionId)
      const swarm = found?.swarm
      if (!swarm) throw new Error('这个会话没有蜂群。')
      const name = String(memberName ?? '').trim().replace(/^@/, '').toLowerCase()
      const member = getMember(swarm, name)
      if (!member || member.role === 'monitor') throw new Error(`没有名为 @${name} 的成员。`)
      if (member.state === 'retired') throw new Error(`成员 @${member.name} 已移除。`)
      const body = String(text ?? '').trim()
      if (!body) throw new Error('私信内容不能为空。')
      if (body.length > 8000) throw new Error('私信内容超过 8000 字符上限。')
      const ok = await wakeMember(swarm, member, `【用户私信】\n${body}`, { kind: 'user' })
      if (!ok) throw new Error(`无法唤醒成员 @${member.name}。`)
      save(swarm)
      return { ok: true, member: member.name }
    })
  }

  async function apiRetire(sessionId, args) {
    return enqueue(async () => {
      const found = swarmBySession(sessionId)
      if (!found?.swarm) throw new Error('这个会话没有蜂群。')
      if (!found.isCoordinator) throw new Error('只有协调者会话可以管理成员。')
      if (found.swarm.status !== 'active') throw new Error(`蜂群当前不在进行中（${found.swarm.status}）。`)
      return retireInSwarm(found.swarm, String(args.name ?? '').trim(), { force: args.force === true })
    })
  }

  async function apiSetModel(sessionId, args) {
    return enqueue(async () => {
      const found = swarmBySession(sessionId)
      if (!found?.swarm) throw new Error('这个会话没有蜂群。')
      if (!found.isCoordinator) throw new Error('只有协调者会话可以管理成员。')
      if (found.swarm.status !== 'active') throw new Error(`蜂群当前不在进行中（${found.swarm.status}）。`)
      const model = normalizeModel(args.model)
      if (!model) throw new Error('model 需要完整的 provider 和 model。')
      return setMemberModelInSwarm(found.swarm, String(args.name ?? '').trim(), model)
    })
  }

  async function apiStop(sessionId) {
    return enqueue(async () => {
      const found = swarmBySession(sessionId)
      if (!found?.swarm) throw new Error('这个会话没有蜂群。')
      if (!found.isCoordinator) throw new Error('只有协调者会话可以停止蜂群。')
      await stopInSwarm(found.swarm)
      return { ok: true }
    })
  }

  function view(sessionId) {
    const found = swarmBySession(sessionId)
    if (!found?.swarm) return { swarm: null, viewer: { role: 'none' } }
    if (found.isCoordinator) return { swarm: publicSwarm(found.swarm), viewer: { role: 'coordinator' } }
    return { swarm: publicSwarm(found.swarm), viewer: { role: 'member', member: found.member } }
  }

  async function tick(nowTs = clock()) {
    for (const swarm of swarms.values()) {
      if (disposed || swarm.status !== 'active') continue
      if (swarm.members.some(member => member.role !== 'monitor' && member.state === 'active')) continue
      const coordinator = ctx.agents.get(swarm.coordinatorSessionId)
      if (coordinator && coordinator.status === 'running') continue
      const elapsed = nowTs - swarm.lastProgressAt
      if (elapsed < swarm.config.stallTimeoutMs) continue
      if (swarm.monitorWarnedAt !== null && swarm.monitorWarnedAt >= swarm.lastProgressAt) continue
      const waiting = swarm.members
        .filter(member => member.role !== 'monitor' && member.state !== 'retired')
        .map(member => `@${member.name}（${member.state === 'active' ? '运行中' : member.state === 'waiting' ? '待命' : '已暂停'}）`)
      const text = [
        `全员已停摆 ${Math.round(elapsed / 1000)} 秒，任务尚未完成。@coordinator 请检查成员状态并派发下一步。`,
        waiting.length > 0 ? `当前成员：${waiting.join('、')}` : '尚未创建成员。',
      ].join('')
      const created = appendPost(swarm, { from: 'monitor', kind: 'notice', to: ['coordinator'], text, ts: nowTs })
      swarm.monitorWarnedAt = created.ts
      save(swarm)
      await routePost(swarm, created)
    }
  }

  function onAgentStatus(agent, status) {
    const entry = entryOfAgent(agent?.id)
    if (!entry || entry.isCoordinator) return
    const { swarm, member } = entry
    if (member.role === 'monitor' || member.state === 'retired') return
    if (status === 'running') {
      if (member.state !== 'active') {
        member.state = 'active'
        member.pausedReason = null
      }
      member.lastActiveAt = clock()
      swarm.updatedAt = clock()
      save(swarm)
    } else if (status === 'idle' && member.state === 'active') {
      member.state = 'waiting'
      member.lastActiveAt = clock()
      swarm.updatedAt = clock()
      save(swarm)
    }
  }

  function onSessionEvent(session, event) {
    if (event?.type !== 'turn/end') return
    const ref = byMember.get(session?.id)
    if (!ref) return
    const swarm = swarms.get(ref.swarmId)
    const member = swarm && getMember(swarm, ref.name)
    if (!swarm || !member || member.role === 'monitor' || member.state === 'retired') return
    if (swarm.status !== 'active') return
    const reason = event.data?.reason ?? {}
    if (reason.kind === 'error' || reason.kind === 'aborted' || reason.kind === 'blocked' || reason.kind === 'interrupted') {
      const code = reason.error?.code ? `${reason.error.code}: ` : ''
      const detail = reason.kind === 'aborted'
        ? `回合被中止${reason.reason?.kind ? `（${reason.reason.kind}）` : ''}`
        : `${reason.kind}${reason.error ? `（${code}${reason.error.message ?? ''}）` : ''}`
      member.state = 'paused'
      member.pausedReason = detail
      member.lastActiveAt = clock()
      swarm.updatedAt = clock()
      appendPost(swarm, { from: 'system', kind: 'notice', ts: clock(), text: `成员 @${member.name} 已暂停：${detail}。需要新帖提及、切换模型或私信才会继续。` })
      save(swarm)
    } else if (reason.kind === 'completed' || reason.kind === 'max-tokens') {
      if (member.state === 'active') {
        member.state = 'waiting'
        member.lastActiveAt = clock()
        swarm.updatedAt = clock()
        save(swarm)
      }
    }
  }

  function onAgentCreated(agent) {
    const entry = entryOfAgent(agent?.id)
    if (!entry) return
    syncToolsFor(agent)
    if (entry.member) restrictReadOnly(agent.ctx, entry.member, agent)
  }

  function onAgentDisposed(agent) {
    if (agent?.id && handles.has(agent.id)) handles.delete(agent.id)
  }

  function handleApi(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('无效请求。')
    const action = body.action
    if (action === 'get') {
      if (typeof body.sessionId !== 'string' || !body.sessionId) throw new Error('缺少 sessionId。')
      return { ok: true, ...view(body.sessionId) }
    }
    if (action === 'prefs') {
      prefs = normalizePrefs(body.prefs, prefs)
      if (typeof body.sessionId === 'string' && body.sessionId) {
        const found = swarmBySession(body.sessionId)
        if (found?.swarm) {
          found.swarm.config = normalizePrefs(body.prefs, found.swarm.config)
          found.swarm.updatedAt = clock()
          save(found.swarm)
        }
      }
      return { ok: true, prefs }
    }
    if (action === 'dm') {
      if (typeof body.sessionId !== 'string' || !body.sessionId) throw new Error('缺少 sessionId。')
      return dm(body.sessionId, body)
    }
    if (action === 'retire') {
      if (typeof body.sessionId !== 'string' || !body.sessionId) throw new Error('缺少 sessionId。')
      return apiRetire(body.sessionId, body)
    }
    if (action === 'set-model') {
      if (typeof body.sessionId !== 'string' || !body.sessionId) throw new Error('缺少 sessionId。')
      return apiSetModel(body.sessionId, body)
    }
    if (action === 'stop') {
      if (typeof body.sessionId !== 'string' || !body.sessionId) throw new Error('缺少 sessionId。')
      return apiStop(body.sessionId)
    }
    throw new Error(`未知操作：${String(action)}`)
  }

  async function runCommand(invocation) {
    const agent = invocation?.agent
    if (!agent) return { kind: 'error', text: '当前没有可用的会话。' }
    const input = String(invocation.rawInput ?? '').trim()
    try {
      if (!input) return { kind: 'success', text: USAGE }
      const first = input.split(/\s+/)[0].toLowerCase()
      if (first === 'board') {
        return { kind: 'success', text: '打开右侧边栏的「蜂群」标签页查看消息板（也可点击会话头部的「蜂群」按钮）。' }
      }
      if (first === 'status') {
        const id = byCoordinator.get(agent.id)
        const swarm = id ? swarms.get(id) : undefined
        if (!swarm) return { kind: 'success', text: `当前会话还没有蜂群。\n${USAGE}` }
        const workers = swarm.members.filter(member => member.role !== 'monitor')
        const count = state => workers.filter(member => member.state === state).length
        const last = swarm.posts.at(-1)
        return {
          kind: 'success',
          text: [
            `蜂群「${swarm.title}」`,
            `状态：${swarm.status}`,
            `成员：${count('active')} 运行中 / ${count('waiting')} 待命 / ${count('paused')} 已暂停 / ${count('retired')} 已移除（上限 ${swarm.config.maxWorkers}）`,
            `帖子：${swarm.posts.length} 条${last ? `，最新 #${last.seq} @${last.from}` : ''}`,
          ].join('\n'),
        }
      }
      if (first === 'stop') {
        const id = byCoordinator.get(agent.id)
        const swarm = id ? swarms.get(id) : undefined
        if (!swarm) return { kind: 'error', text: '当前会话还没有蜂群。' }
        if (swarm.status !== 'active') return { kind: 'error', text: `蜂群当前不在进行中（${swarm.status}）。` }
        await enqueue(() => stopInSwarm(swarm))
        return { kind: 'success', text: `蜂群「${swarm.title}」已停止。成员会话与分支保留，不再唤醒或监控。` }
      }
      const swarm = await enqueue(() => startInSwarm(agent, input))
      return {
        kind: 'success',
        text: `蜂群已启动（${swarm.title}，上限 ${swarm.config.maxWorkers} 名成员）。协调者正在拆分任务；点击会话头部的「蜂群」按钮或打开右侧边栏「蜂群」查看消息板。`,
      }
    } catch (error) {
      return { kind: 'error', text: messageOf(error) }
    }
  }

  // Register the per-agent tool registry and read-only guard on the host context.
  const api = {
    spawn: (agent, args) => spawn(agent, args),
    post: (agent, args) => post(agent, args),
    read: (agent, args) => read(agent, args),
    setModel: (agent, args) => setModel(agent, args),
    retire: (agent, args) => retire(agent, args),
    finish: (agent, args) => finish(agent, args),
  }
  for (const definition of createSwarmTools(api)) tools.add(definition)

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => ctx.tools.include(tools), 'swarm: per-agent tools')
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'swarm:policy',
      order: 650,
      retirement: '蜂群角色说明已停用，蜂群消息板不再可用。',
      text: ({ agent }) => policyFor(agent),
    }), 'swarm: policy')
    ctx.effect(() => ctx.tools.guard((exec) => {
      const entry = entryOfAgent(exec?.agent?.id)
      if (!entry || entry.isCoordinator || !entry.member) return undefined
      if (!READONLY_ROLES.has(entry.member.role)) return undefined
      if (!WRITE_TOOL_NAMES.includes(exec.name)) return undefined
      return {
        reason: `@${entry.member.name} 是只读成员（${entry.member.role}），不能调用写入工具 ${exec.name}。请用 swarm_post 报告给负责修改的成员。`,
      }
    }), 'swarm: read-only guard')
    ctx.effect(() => () => { dispose() }, 'swarm: lifecycle')
  }
  if (typeof ctx.on === 'function') {
    ctx.on('agent/status', ({ agent, status }) => onAgentStatus(agent, status))
    ctx.on('session/event', (session, event) => onSessionEvent(session, event), { global: true })
    ctx.on('agent/created', ({ agent }) => onAgentCreated(agent))
    ctx.on('agent/disposed', ({ agent }) => onAgentDisposed(agent))
  }

  for (const persisted of store.loadAll()) {
    indexSwarm(persisted)
    const coordinator = ctx.agents?.get?.(persisted.coordinatorSessionId)
    if (coordinator) syncToolsFor(coordinator)
    for (const member of persisted.members) {
      if (!member.sessionId) continue
      const live = ctx.agents?.get?.(member.sessionId)
      if (live) onAgentCreated(live)
    }
  }

  let timer = null
  if (options.monitor !== false) {
    const interval = options.monitorTickMs ?? 5000
    if (interval > 0) {
      timer = setInterval(() => { void tick().catch(() => undefined) }, interval)
      timer.unref?.()
    }
  }

  function dispose() {
    disposed = true
    if (timer) { clearInterval(timer); timer = null }
    for (const [sessionId, handle] of handles) {
      handles.delete(sessionId)
      try { Promise.resolve(handle.dispose()).catch(() => undefined) } catch { /* best effort */ }
    }
  }

  async function flush() {
    await queue
  }

  return {
    api: handleApi,
    command: runCommand,
    tick,
    view,
    dispose,
    flush,
    get prefs() { return prefs },
    get swarms() { return swarms },
  }
}
