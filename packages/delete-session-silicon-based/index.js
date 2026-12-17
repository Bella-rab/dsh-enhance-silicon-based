/**
 * Host half of [硅基]删除会话 (delete-session-silicon-based).
 *
 * This package is one Loader row (`delete-session-silicon-based`) and owns
 * both its Host route (./index.js) and its browser UI (./client.js). The
 * Loader row's enablement controls the whole feature: disabling it unloads
 * both halves.
 *
 * DSH has no delete-session API. Validate the JSONL layout before removing
 * individual log generations and the lock. Only remove an empty directory.
 * A live session keeps its writer even after the main view moves away, so
 * flush it and archive its in-memory row after removing its logs.
 *
 * This is not an officially supported operation: another window holding the
 * Session, or an already-built search index, can disagree with the removal
 * until the profile recomposes.
 *
 * @module delete-session-silicon-based
 */

import { lstatSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'

/** Absolute path of the route the Client posts one deletion to. */
export const DELETE_SESSION_PATH = '/api/delete-session-silicon-based'

/**
 * Services this Host half needs. `connection` carries the exact Fetch route the
 * browser posts to; without it the bundle stays inactive instead of throwing.
 */
export const inject = ['connection']

const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'EAGAIN'])
const LOG_NAME = /^session(?:\.v[1-9]\d*)?\.jsonl(?:\.zstd)?$/
const LOCK_NAME = 'session.lock'

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })

/** One failure that carries the HTTP status and stable code its caller reports. */
class DeleteError extends Error {
  /**
   * @param {string} message - user-facing reason.
   * @param {number} status - HTTP status to answer with.
   * @param {string} code - stable machine code the Client localizes.
   */
  constructor(message, status, code) {
    super(message)
    this.name = 'DeleteError'
    this.status = status
    this.code = code
  }
}

const unsafePath = () => new DeleteError('Unexpected session storage layout.', 409, 'unsafe-path')
const unavailable = () => new DeleteError('Cannot verify session activity.', 503, 'activity-unavailable')

// JSONL encodes individual UTF-16 units. A slash in an id is never a separator.
function encodeSegment(raw) {
  if (raw === '.' || raw === '..') return '~002E'.repeat(raw.length)
  return raw.replace(/[^A-Za-z0-9._-]/g, ch => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
}

function projectName(cwd) {
  if (cwd === undefined) return '_no-cwd'
  if (typeof cwd !== 'string' || !cwd) throw unsafePath()
  const slug = cwd.replace(/[/\\:]+/g, '-').replace(/^-+/, '') || 'root'
  const key = slug === '.' || slug === '..' ? slug : encodeSegment(slug)
  return `--${key.slice(0, 251)}--`
}

// Only the JSONL backend owns a directory per session. Never infer ownership
// from dirname(location.path) alone, e.g. for a shared database file.
function sessionLog(persistence, snapshot, sessionId) {
  const path = snapshot?.location?.path
  if (!snapshot || !snapshot.location) throw new DeleteError('No stored log was found.', 404, 'not-found')
  const root = persistence.config?.root
  if (snapshot.location.kind !== 'jsonl' || typeof root !== 'string' || !isAbsolute(root)) {
    throw new DeleteError('A local JSONL store with an absolute root is required.', 503, 'no-storage')
  }
  if (snapshot.header?.id !== sessionId || typeof path !== 'string' || !isAbsolute(path)) throw unsafePath()
  const project = projectName(snapshot.header.cwd)
  if (!LOG_NAME.test(basename(path)) || path !== join(root, project, encodeSegment(sessionId), basename(path))) throw unsafePath()
  return path
}

// Validate before open('write') too, since DSH opens session.lock for writing.
function inspectFiles(log) {
  const dir = dirname(log)
  for (const path of [dirname(dirname(dir)), dirname(dir), dir]) {
    if (!lstatSync(path).isDirectory()) throw unsafePath()
  }
  const files = readdirSync(dir)
  if (!files.includes(basename(log))) throw unsafePath()
  for (const name of files) {
    if (name !== LOCK_NAME && !LOG_NAME.test(name)) throw unsafePath()
    const file = lstatSync(join(dir, name))
    if (!file.isFile() || file.nlink !== 1) throw unsafePath()
  }
  return files
}

async function requireIdle(ctx, sessionId) {
  let activity
  try {
    activity = await ctx.waterfall('workspace/session-activity', { sessionId }, async () => [])
  } catch {
    throw unavailable()
  }
  const agents = ctx.get('agents')
  if (!Array.isArray(activity) || !agents) throw unavailable()
  const agent = agents.get(sessionId)
  if (activity.length || agent?.status === 'running' || agent?.inbox?.hasPending ||
      agent?.inbox?.nextTurn?.length || agent?.inbox?.nextStep?.length) {
    throw new DeleteError('This session still has work in progress.', 409, 'session-running')
  }
  if (agent && (agent.status !== 'idle' || !agent.inbox)) throw unavailable()
  return agent
}

/**
 * Take a removed-but-live Session out of the list. The Host lists live
 * Sessions from memory, so the row survives a filesystem removal until the
 * process restarts; archiving hides it now and the next launch simply has
 * nothing left to list. Best effort: a registry that refuses only leaves the
 * row in place.
 * @param {object} ctx - Host context carrying the Workspace registry.
 * @param {string} sessionId - the removed Session.
 * @returns {Promise<boolean>} whether the Session is now archived.
 */
async function archiveRemoved(ctx, sessionId) {
  try {
    await ctx.get('workspaceRegistry').archiveSession(sessionId)
    return true
  } catch {
    return false
  }
}

async function deleteSession(ctx, sessionId) {
  const agent = await requireIdle(ctx, sessionId)
  if (!agent) return removeLogs(ctx, sessionId)
  // A maintenance job can own the driver even when public status is idle.
  // Only a synchronous refusal means we failed to reserve the idle phase.
  if (typeof agent.runMaintenance !== 'function') throw unavailable()
  try {
    return agent.runMaintenance(signal => removeLogs(ctx, sessionId, agent, signal))
  } catch {
    throw new DeleteError('The session is busy.', 409, 'session-running')
  }
}

async function removeLogs(ctx, sessionId, agent, signal) {
  const persistence = ctx.get('sessionPersistence')
  if (!persistence) throw new DeleteError('Session storage is unavailable.', 503, 'no-storage')
  const sessions = ctx.get('sessions')
  if (!sessions) throw unavailable()
  const live = sessions.get(sessionId)
  if (agent && agent.session !== live) throw unavailable()
  const seq = live?.seq
  const snapshot = await persistence.stat(sessionId)
  // A fresh blank session has a header but no path until its first flush.
  const pending = live && snapshot?.header?.id === sessionId && !snapshot.location
  const first = pending ? undefined : sessionLog(persistence, snapshot, sessionId)
  if (first) inspectFiles(first)

  // A live session already owns its writer. For a cold session, let DSH
  // acquire the process and OS locks and keep them until the logs are gone.
  let writer
  let cleanupPending = false
  try {
    if (live) {
      if (!await sessions.flush(live)) throw unavailable()
    } else {
      writer = await persistence.open(sessionId, 'write')
    }
    // A write open can publish a newer generation in this same directory.
    const latest = await persistence.stat(sessionId)
    const log = sessionLog(persistence, latest, sessionId)
    const dir = dirname(log)
    if (first && dir !== dirname(first)) throw unsafePath()
    const current = await requireIdle(ctx, sessionId)
    if (signal?.aborted || agent !== current || sessions.get(sessionId) !== live || live?.seq !== seq ||
        ctx.get('sessionPersistence')?.identity !== persistence.identity) throw unavailable()

    // No event-loop gap between the final check and unlinking the current
    // log. Remove older generations first so they cannot reappear on restart.
    const files = inspectFiles(log)
    for (const name of files) {
      if (name !== LOCK_NAME && name !== basename(log)) unlinkSync(join(dir, name))
    }
    unlinkSync(log)
    try {
      if (files.includes(LOCK_NAME)) unlinkSync(join(dir, LOCK_NAME))
      rmdirSync(dir)
    } catch {
      cleanupPending = true
    }
  } finally {
    if (writer) {
      try { await writer.close() } catch { cleanupPending = true }
    }
  }
  const archived = live ? await archiveRemoved(ctx, sessionId) : false
  return { ok: true, open: Boolean(live), archived, cleanupPending }
}

/**
 * Register the deletion route.
 * @param {object} ctx - Host context carrying the connection carrier.
 */
export function apply(ctx) {
  const connection = ctx.get('connection')
  if (connection === undefined) return
  const deleting = new Set()
  ctx.effect(() => connection.fetch.register({
    path: DELETE_SESSION_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      if (request.headers.get('x-dsh-delete-session') !== '1' ||
          request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return json(400, { ok: false, code: 'bad-request' })
      }
      let body
      try {
        body = await request.json()
      } catch {
        return json(400, { ok: false, code: 'bad-body', error: 'Expected a JSON body.' })
      }
      const sessionId = body?.sessionId
      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        return json(400, { ok: false, code: 'bad-request', error: 'A session id is required.' })
      }
      if (deleting.has(sessionId)) return json(409, { ok: false, code: 'delete-in-progress' })
      deleting.add(sessionId)
      try {
        return json(200, await deleteSession(ctx, sessionId))
      } catch (error) {
        if (error instanceof DeleteError) return json(error.status, { ok: false, code: error.code, error: error.message })
        if (error?.name === 'SessionAlreadyOwnedError' || LOCKED.has(error?.code)) {
          return json(409, { ok: false, code: 'session-locked' })
        }
        if (error?.name === 'SessionPersistenceNotFoundError' || error?.code === 'ENOENT') {
          return json(404, { ok: false, code: 'not-found' })
        }
        return json(500, { ok: false, code: 'internal' })
      } finally {
        deleting.delete(sessionId)
      }
    },
  }), 'delete-session-silicon-based: delete-session route')
}
