export const NS = 'swarm-silicon-based'
export const API_PATH = 'api/swarm-silicon-based'
export const SWARM_HEADER = 'x-dsh-swarm'
export const POLL_MS = 2000

export async function postSwarm(body, signal) {
  const response = await fetch(API_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [SWARM_HEADER]: '1' },
    body: JSON.stringify(body),
    signal,
  })
  let data
  try { data = await response.json() } catch { throw Object.assign(new Error('invalid response'), { code: 'invalid' }) }
  if (data && typeof data.ok === 'boolean' && data.ok === false) {
    throw Object.assign(new Error(data.message || 'failed'), { code: data.code || 'failed' })
  }
  if (!data || data.ok !== true) throw Object.assign(new Error('invalid response'), { code: 'invalid' })
  return data
}

export function createBoardStore(options = {}) {
  const pollMs = options.pollMs ?? POLL_MS
  const setTimer = options.setInterval ?? ((fn, ms) => globalThis.setInterval(fn, ms))
  const clearTimer = options.clearInterval ?? (id => globalThis.clearInterval(id))
  const entries = new Map()

  function createEntry(sessionId) {
    const entry = {
      sessionId,
      snapshot: { phase: 'loading', swarm: null, viewer: { role: 'none' }, error: null, fetchedAt: 0 },
      listeners: new Set(),
      timer: null,
      inFlight: null,
      requestId: 0,
    }
    const emit = () => { for (const notify of [...entry.listeners]) notify() }
    const setSnapshot = next => { entry.snapshot = next; emit() }

    async function load({ force = false } = {}) {
      if (!force && entry.inFlight) return entry.inFlight
      const id = ++entry.requestId
      const request = (async () => {
        try {
          const data = await postSwarm({ action: 'get', sessionId })
          if (entry.requestId !== id) return entry.snapshot
          setSnapshot({
            phase: 'ready',
            swarm: data.swarm ?? null,
            viewer: data.viewer ?? { role: 'none' },
            error: null,
            fetchedAt: Date.now(),
          })
        } catch (error) {
          if (entry.requestId !== id) return entry.snapshot
          setSnapshot({
            ...entry.snapshot,
            phase: entry.snapshot.swarm ? 'ready' : 'error',
            error: error?.message || 'failed',
          })
        } finally {
          if (entry.inFlight === request) entry.inFlight = null
        }
        return entry.snapshot
      })()
      entry.inFlight = request
      return request
    }

    function start() {
      if (entry.timer !== null) return
      void load()
      entry.timer = setTimer(() => {
        if (typeof document !== 'undefined' && document.hidden) return
        void load()
      }, pollMs)
      entry.timer?.unref?.()
    }

    function stop() {
      if (entry.timer !== null) clearTimer(entry.timer)
      entry.timer = null
      entry.requestId++
      entry.inFlight = null
    }

    entry.face = {
      sessionId,
      getSnapshot: () => entry.snapshot,
      subscribe: notify => {
        entry.listeners.add(notify)
        if (entry.listeners.size === 1) start()
        return () => {
          entry.listeners.delete(notify)
          if (entry.listeners.size === 0) stop()
        }
      },
      refresh: () => load({ force: true }),
      act: async body => {
        const result = await postSwarm({ ...body, sessionId })
        await load({ force: true })
        return result
      },
    }
    return entry
  }

  return {
    for(sessionId) {
      let entry = entries.get(sessionId)
      if (!entry) {
        entry = createEntry(sessionId)
        entries.set(sessionId, entry)
      }
      return entry.face
    },
    get size() { return entries.size },
  }
}

export function splitMentions(text) {
  const source = String(text ?? '')
  const parts = []
  const regex = /(?<![a-zA-Z0-9_-])@[a-z][a-z0-9-]{0,31}/g
  let last = 0
  for (const match of source.matchAll(regex)) {
    if (match.index > last) parts.push({ text: source.slice(last, match.index), mention: false })
    parts.push({ text: match[0], mention: true })
    last = match.index + match[0].length
  }
  if (last < source.length) parts.push({ text: source.slice(last), mention: false })
  return parts
}

export function filterPosts(posts, filter) {
  if (!filter || filter === 'all') return posts
  return posts.filter(post => post.from === filter || post.to.includes(filter) || post.to.includes('all'))
}

export function groupMembers(swarm) {
  const groups = { active: [], waiting: [], paused: [], retired: [] }
  for (const member of swarm.members) {
    if (member.role === 'monitor') continue
    if (groups[member.state]) groups[member.state].push(member)
  }
  return groups
}

export function lastPostOf(swarm, name) {
  for (let index = swarm.posts.length - 1; index >= 0; index--) {
    const post = swarm.posts[index]
    if (post.from === name) return post
  }
  return null
}

export function graphMaxSeq(swarm) {
  const last = swarm.posts[swarm.posts.length - 1]
  return last ? last.seq : 0
}

export function buildGraph(swarm, upto = Infinity) {
  const nodes = [{ name: 'coordinator', role: 'coordinator', state: 'active', group: null }]
  for (const member of swarm.members) {
    nodes.push({ name: member.name, role: member.role, state: member.state, group: member.group ?? null })
  }
  const byName = new Map(nodes.map(node => [node.name, node]))
  const edges = new Map()
  let postCount = 0
  let maxSeq = 0
  for (const post of swarm.posts) {
    if (post.seq > upto) break
    if (post.seq > maxSeq) maxSeq = post.seq
    if (post.from === 'system' || !byName.has(post.from)) continue
    postCount++
    const from = post.from
    const targets = new Set()
    for (const token of post.to ?? []) {
      if (token === 'all') {
        for (const node of nodes) if (node.name !== from) targets.add(node.name)
      } else if (token === 'coordinator' || token === 'lead') {
        if (from !== 'coordinator') targets.add('coordinator')
      } else if (byName.has(token)) {
        if (token !== from) targets.add(token)
      } else {
        for (const node of nodes) {
          if (node.name === from) continue
          if (node.group === token || node.name.startsWith(`${token}-`)) targets.add(node.name)
        }
      }
    }
    for (const to of targets) {
      const key = `${from}\u0000${to}`
      const edge = edges.get(key) ?? { from, to, count: 0 }
      edge.count++
      edges.set(key, edge)
    }
  }
  return {
    nodes,
    edges: [...edges.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
    postCount,
    maxSeq,
  }
}

export function modelChoices(snapshot) {
  const out = []
  for (const group of snapshot?.groups ?? []) {
    const provider = group?.id
    const providerName = group?.displayName ?? group?.name ?? provider
    for (const model of group?.models ?? []) {
      if (!provider || !model?.id) continue
      out.push({ provider, providerName, model: model.id, name: model.name ?? model.id })
    }
  }
  return out
}

export function readLastSeen(sessionId) {
  try { return Number(globalThis.localStorage?.getItem(`dsh.silicon-based.swarm.seen.${sessionId}`)) || 0 } catch { return 0 }
}

export function writeLastSeen(sessionId, seq) {
  try { globalThis.localStorage?.setItem(`dsh.silicon-based.swarm.seen.${sessionId}`, String(seq)) } catch { /* storage unavailable */ }
}
