/**
 * Host half of Better DSH.
 *
 * This package is one Loader row (`dsh-enhance-silicon-based`) and carries the
 * host half of the delete-session feature plus the package's single client
 * module (./client.js). A later feature becomes a subpath plugin under
 * plugins/<name>/ with its own row, while its UI still ships in client.js:
 * a subpath row never yields a client module, so the bare-name row above is
 * what loads the UI.
 *
 * DSH ships no delete-session API, so this bundle removes the on-disk session
 * artifacts itself. It resolves the session through `sessionPersistence.stat`
 * to obtain the backend-owned location and then removes that session's own
 * directory (the log plus its lock).
 *
 * DSH has no close-session API either, and a Session the user has opened stays
 * live in this process until the app quits, so "open another session first"
 * never frees it. This route therefore allows removing a live but idle
 * Session: the Client half moves the main view off it first, its files are
 * gone for good, and archiving hides the fileless row the Host would otherwise
 * keep listing from memory until the next launch. Only work in flight is
 * refused — a running turn or queued input would write into the removed path.
 *
 * This is not an officially supported operation: another window holding the
 * Session, or an already-built search index, can disagree with the removal
 * until the profile recomposes.
 *
 * @module dsh-enhance-silicon-based
 */

import { rm } from 'node:fs/promises'
import { basename, dirname } from 'node:path'

/** Absolute path of the route the Client posts one deletion to. */
export const DELETE_SESSION_PATH = '/api/silicon-based.delete-session'

/**
 * Services this Host half needs. `connection` carries the exact Fetch route the
 * browser posts to; without it the bundle stays inactive instead of throwing.
 */
export const inject = ['connection']

/** Errors a locked file reports; every platform spells "in use" differently. */
const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'])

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

/** Whether one filesystem failure means "still in use"; Node reports several codes. */
const isLocked = (error) => LOCKED.has(error?.code)

/**
 * Resolve the directory holding one stored session.
 * @param {object} persistence - session persistence service.
 * @param {string} sessionId - session to locate.
 * @returns {Promise<string>} the directory that owns the session's log.
 */
async function sessionDirectory(persistence, sessionId) {
  const snapshot = await persistence.stat(sessionId)
  const artifact = snapshot?.location?.path
  if (artifact === undefined) throw new DeleteError('No stored log was found for this session.', 404, 'not-found')
  const directory = dirname(artifact)
  // The artifact is a file inside the session's own directory, which also
  // holds the lock; that directory is the unit of removal. Refuse anything
  // that does not look like one session directory.
  const name = basename(directory)
  if (name === '' || name === '.' || name === '..' || name === 'sessions') {
    throw new DeleteError('Refusing to delete an unexpected storage path.', 500, 'unsafe-path')
  }
  return directory
}

/**
 * Report whether the Session still owns work in flight: a running turn, input
 * queued for the next turn or step, or any activity DSH itself counts (jobs,
 * schedules, subagents) through the same waterfall its archive dialog asks.
 * Only then do later writes matter, because a removed path fails every append.
 * @param {object} ctx - Host context carrying the Agent registry.
 * @param {string} sessionId - the session to inspect.
 * @returns {Promise<boolean>} whether the Session is mid-work.
 */
async function busy(ctx, sessionId) {
  const agent = ctx.get('agents')?.get(sessionId)
  if (agent?.status === 'running') return true
  if ((agent?.inbox?.nextTurn?.length ?? 0) > 0 || (agent?.inbox?.nextStep?.length ?? 0) > 0) return true
  try {
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
    return activity.length > 0
  } catch {
    // An unavailable activity provider cannot block a removal the user asked for.
    return false
  }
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
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return false
  try {
    await registry.archiveSession(sessionId)
    return true
  } catch {
    return false
  }
}

/**
 * Remove one stored session's artifacts.
 * @param {object} ctx - Host context carrying persistence and live-session lookup.
 * @param {string} sessionId - the session to delete.
 * @returns {Promise<object>} what happened to the artifacts.
 */
async function deleteSession(ctx, sessionId) {
  const live = ctx.get('sessions')?.get(sessionId) !== undefined
  if (live && await busy(ctx, sessionId)) {
    throw new DeleteError(
      'This session is still running. Stop it, then delete it again.',
      409,
      'session-running',
    )
  }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined) {
    throw new DeleteError('Session storage is unavailable in this profile.', 503, 'no-storage')
  }
  const directory = await sessionDirectory(persistence, sessionId)
  try {
    await rm(directory, { recursive: true, force: true })
  } catch (error) {
    if (!isLocked(error)) throw error
    throw new DeleteError(
      'The session files are still in use, so the system refused to remove them.',
      409,
      'session-locked',
    )
  }
  // Satisfy the "gone" expectation now: a live Session would otherwise stay
  // listed until the process restarts.
  const archived = live ? await archiveRemoved(ctx, sessionId) : false
  return {
    ok: true,
    removed: directory,
    open: live,
    archived,
  }
}

/**
 * Register the deletion route.
 * @param {object} ctx - Host context carrying the connection carrier.
 */
export function apply(ctx) {
  const connection = ctx.get('connection')
  if (connection === undefined) return
  ctx.effect(() => connection.fetch.register({
    path: DELETE_SESSION_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let body
      try {
        body = await request.json()
      } catch {
        return json(400, { ok: false, code: 'bad-body', error: 'Expected a JSON body.' })
      }
      const sessionId = body?.sessionId
      if (typeof sessionId !== 'string' || sessionId === '') {
        return json(400, { ok: false, code: 'bad-request', error: 'A session id is required.' })
      }
      try {
        return json(200, await deleteSession(ctx, sessionId))
      } catch (error) {
        const status = error instanceof DeleteError ? error.status : 500
        const code = error instanceof DeleteError ? error.code : 'internal'
        const message = error instanceof Error ? error.message : String(error)
        return json(status, { ok: false, code, error: message })
      }
    },
  }), 'silicon-based: delete-session route')
}
