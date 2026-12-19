/**
 * Pure swarm state helpers: members, the append-only message board, mention
 * resolution, and preference normalization. No I/O or host services live here.
 */

export const NS = 'swarm-silicon-based'
export const NAME_PATTERN = /^[a-z][a-z0-9-]{0,23}$/
export const RESERVED_NAMES = new Set(['all', 'coordinator', 'lead', 'monitor', 'system'])
export const ROLES = new Set(['worker', 'verifier', 'researcher'])
export const READONLY_ROLES = new Set(['verifier', 'researcher'])
export const POST_KINDS = new Set(['brief', 'message', 'report', 'verdict', 'question', 'notice', 'done'])
export const WRITE_TOOL_NAMES = ['write', 'edit', 'apply_patch', 'str_replace_editor']

export const DEFAULT_PREFS = {
  maxWorkers: 4,
  isolateWorktrees: true,
  stallTimeoutMs: 120_000,
  verifierModel: null,
}

const MAX_WORKERS = { min: 1, max: 12 }
const STALL_MS = { min: 15_000, max: 3_600_000 }
const MENTION_RE = /(?<![a-zA-Z0-9_-])@([a-z][a-z0-9-]{0,31})/gi

export function normalizeModel(value) {
  if (value === null) return null
  if (!value || typeof value !== 'object') return undefined
  const { provider, model, reasoningEffort, reasoning_effort: snakeEffort } = value
  if (typeof provider !== 'string' || !provider || typeof model !== 'string' || !model) return undefined
  const effort = reasoningEffort ?? snakeEffort
  if (effort !== undefined && (typeof effort !== 'string' || !effort)) return undefined
  return { provider, model, ...(effort ? { reasoningEffort: effort } : {}) }
}

export function normalizePrefs(input = {}, base = DEFAULT_PREFS) {
  const next = { ...base }
  if (!input || typeof input !== 'object') return next
  if (Number.isInteger(input.maxWorkers) && input.maxWorkers >= MAX_WORKERS.min && input.maxWorkers <= MAX_WORKERS.max) {
    next.maxWorkers = input.maxWorkers
  }
  if (typeof input.isolateWorktrees === 'boolean') next.isolateWorktrees = input.isolateWorktrees
  if (Number.isFinite(input.stallTimeoutMs)) {
    next.stallTimeoutMs = Math.min(STALL_MS.max, Math.max(STALL_MS.min, Math.round(input.stallTimeoutMs)))
  }
  if (Object.hasOwn(input, 'verifierModel')) {
    const model = normalizeModel(input.verifierModel)
    if (model !== undefined) next.verifierModel = model
  }
  return next
}

export function titleFromTask(task) {
  const line = String(task ?? '').split(/\r?\n/).map(part => part.trim()).find(Boolean) ?? ''
  const clean = line.replace(/^[#>*\-\d.\s]+/, '').replace(/\s+/g, ' ').trim()
  if (!clean) return '未命名蜂群'
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean
}

export function parseMentionTokens(text) {
  if (typeof text !== 'string') return []
  const tokens = []
  for (const match of text.matchAll(MENTION_RE)) {
    const token = match[1].toLowerCase().replace(/-+$/, '')
    if (token) tokens.push(token)
  }
  return tokens
}

function explicitTokens(value) {
  const out = []
  const list = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  for (const item of list) {
    for (const part of String(item).split(/[\s,]+/)) {
      const token = part.trim().replace(/^@/, '').toLowerCase().replace(/-+$/, '')
      if (token) out.push(token)
    }
  }
  return out
}

export function collectMentions(to, text) {
  const tokens = [...explicitTokens(to), ...parseMentionTokens(text)]
  return [...new Set(tokens)]
}

export function createMonitorMember(now) {
  return {
    name: 'monitor', role: 'monitor', state: 'waiting', sessionId: null, brief: '',
    model: null, worktree: null, group: null, readOnly: true,
    createdAt: now, lastActiveAt: null, lastPostSeq: null, lastPostAt: null,
    pausedReason: null, retiredAt: null, worktreeRemoved: false,
  }
}

export function createSwarm({ id, title, coordinatorSessionId, cwd, config, now = Date.now() }) {
  return {
    version: 1,
    id,
    title,
    coordinatorSessionId,
    cwd,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    lastProgressAt: now,
    config: normalizePrefs(config),
    members: [createMonitorMember(now)],
    posts: [],
    nextSeq: 1,
    monitorWarnedAt: null,
    notices: {},
  }
}

export function publicMember(member) {
  return structuredClone(member)
}

export function publicSwarm(swarm) {
  return structuredClone({
    version: swarm.version,
    id: swarm.id,
    title: swarm.title,
    coordinatorSessionId: swarm.coordinatorSessionId,
    cwd: swarm.cwd,
    status: swarm.status,
    createdAt: swarm.createdAt,
    updatedAt: swarm.updatedAt,
    lastProgressAt: swarm.lastProgressAt,
    config: swarm.config,
    members: swarm.members,
    posts: swarm.posts,
    nextSeq: swarm.nextSeq,
    monitorWarnedAt: swarm.monitorWarnedAt,
  })
}

export function getMember(swarm, name) {
  return swarm.members.find(member => member.name === name)
}

export function activeWorkers(swarm) {
  return swarm.members.filter(member => member.role !== 'monitor' && member.state !== 'retired')
}

export function validateMemberName(name) {
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
    return '成员名必须是小写字母开头的 1–24 位小写字母、数字或连字符（例如 parser、api-tests、fix-1）。'
  }
  if (RESERVED_NAMES.has(name)) return `成员名 @${name} 是保留名，请换一个。`
  return null
}

export function normalizeGroup(group) {
  if (group === undefined || group === null || group === '') return null
  if (typeof group !== 'string') return undefined
  const token = group.trim().replace(/^@/, '').toLowerCase()
  if (!NAME_PATTERN.test(token) || RESERVED_NAMES.has(token)) return undefined
  return token
}

export function addMember(swarm, { name, role = 'worker', brief = '', sessionId, model = null, worktree = null, group = null, now = Date.now() }) {
  if (!ROLES.has(role)) throw new Error(`未知成员角色：${role}`)
  if (getMember(swarm, name)) throw new Error(`成员 @${name} 已存在。`)
  const member = {
    name, role, state: 'waiting', sessionId, brief, model, worktree, group,
    readOnly: READONLY_ROLES.has(role),
    createdAt: now, lastActiveAt: null, lastPostSeq: null, lastPostAt: null,
    pausedReason: null, retiredAt: null, worktreeRemoved: false,
  }
  swarm.members.push(member)
  swarm.updatedAt = now
  return member
}

export function updateMember(swarm, name, patch, now = Date.now()) {
  const member = getMember(swarm, name)
  if (!member) return null
  Object.assign(member, patch)
  swarm.updatedAt = now
  return member
}

export function resolveMentions(swarm, mentions, author) {
  const out = { coordinator: false, members: [] }
  const add = member => {
    if (member.role === 'monitor' || member.state === 'retired' || member.name === author) return
    if (!out.members.some(item => item.name === member.name)) out.members.push(member)
  }
  for (const raw of mentions) {
    const token = String(raw).replace(/^@/, '').toLowerCase().replace(/-+$/, '')
    if (!token) continue
    if (token === 'all') {
      if (author !== 'coordinator') out.coordinator = true
      for (const member of swarm.members) add(member)
      continue
    }
    if (token === 'coordinator' || token === 'lead') {
      if (author !== 'coordinator') out.coordinator = true
      continue
    }
    const direct = getMember(swarm, token)
    if (direct) { add(direct); continue }
    for (const member of swarm.members) {
      if (member.group === token || member.name.startsWith(`${token}-`)) add(member)
    }
  }
  return out
}

export function appendPost(swarm, { from, to = [], kind = 'message', text, ts = Date.now() }) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('帖子内容不能为空。')
  if (text.length > 16000) throw new Error('帖子内容超过 16000 字符上限。')
  const mentions = collectMentions(to, text)
  const seq = swarm.nextSeq++
  const post = {
    seq, ts, from,
    to: mentions,
    kind: POST_KINDS.has(kind) ? kind : 'message',
    text: text.trim(),
  }
  swarm.posts.push(post)
  swarm.updatedAt = ts
  swarm.lastProgressAt = ts
  if (from !== 'coordinator' && from !== 'system' && from !== 'monitor') {
    const member = getMember(swarm, from)
    if (member) { member.lastPostSeq = seq; member.lastPostAt = ts }
  }
  return post
}

export function validatePersistedSwarm(value) {
  if (!value || typeof value !== 'object') return false
  if (typeof value.id !== 'string' || !value.id) return false
  if (typeof value.coordinatorSessionId !== 'string' || !value.coordinatorSessionId) return false
  if (!Array.isArray(value.members) || !Array.isArray(value.posts)) return false
  if (typeof value.nextSeq !== 'number' || !Number.isSafeInteger(value.nextSeq) || value.nextSeq < 1) return false
  if (!value.members.every(member => member && typeof member.name === 'string' && typeof member.role === 'string')) return false
  if (!value.posts.every(post => post && typeof post.seq === 'number' && typeof post.text === 'string' && typeof post.from === 'string')) return false
  return true
}
