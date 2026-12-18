import { isUtf8 } from 'node:buffer'
import { closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { digest, fileError } from './files-store.js'

const maxFileBytes = 4 * 1024 ** 2
const unsafe = () => { throw fileError('files-unavailable') }
const inside = path => path && !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`)

export function directory(ctx, session) {
  const working = ctx.get('workingDirectory')
  if (!session?.header?.cwd || working?.host?.(session)) unsafe()
  const cwd = working?.get(session) ?? session.header.cwd
  if (!isAbsolute(cwd) || realpathSync(cwd) !== resolve(cwd)) unsafe()
  return cwd
}

// Revalidate both the displayed path and the provider's canonical target.
// Missing ancestors are allowed when an AI write creates a nested directory.
export function localPath(ctx, root, cwd, target) {
  const absolute = ctx.fs.processPath(target)
  const path = relative(cwd, absolute)
  if (!isAbsolute(absolute) || !inside(path) || resolve(cwd, target.displayPath) !== absolute ||
    path.split(sep).some(part => part.toLowerCase() === '.git') ||
    absolute === root || inside(relative(root, absolute))) unsafe()
  return path
}

function inspect(cwd, path) {
  if (!inside(path) || relative(cwd, resolve(cwd, path)) !== path) unsafe()
  const parts = path.split(sep)
  let current = cwd
  for (const [index, part] of parts.entries()) {
    current = resolve(current, part)
    const st = lstatSync(current, { throwIfNoEntry: false })
    if (!st) return undefined
    if (index === parts.length - 1) {
      if (!st.isFile() || st.nlink !== 1 || st.size > maxFileBytes || (st.mode & 0o7000)) unsafe()
      return st
    }
    if (!st.isDirectory()) unsafe()
  }
}

export async function snapshot(ctx, root, cwd, path) {
  if (resolve(cwd) !== realpathSync(cwd)) unsafe()
  const st = inspect(cwd, path)
  const target = await ctx.fs.resolve(resolve(cwd, path))
  if (localPath(ctx, root, cwd, target) !== path) unsafe()
  const info = await ctx.fs.stat(target)
  if (!st && !info) return { key: null, target }
  if (!st || info?.type !== 'file' || !info.version) unsafe()
  const bytes = await ctx.fs.readBytes(target, undefined, maxFileBytes)
  const version = (await ctx.fs.stat(target))?.version
  const check = inspect(cwd, path)
  if (version !== info.version || st.ino !== check?.ino || st.dev !== check.dev || st.mode !== check.mode ||
    !isUtf8(bytes) || bytes.includes(0)) unsafe()
  return { key: `${digest(bytes)}:${st.mode & 0o777}`, bytes, target, version }
}

// DSH's provider owns atomic publication and compares the version under its write lock.
// Restrict even an unrestricted profile to this Session's current workspace during restore.
export async function replace(ctx, root, session, store, row, undo = false) {
  const { cwd, path } = row
  const expected = undo ? row.src : row.dst
  const desired = undo ? row.dst : row.src
  if (directory(ctx, session) !== cwd) unsafe()
  const current = await snapshot(ctx, root, cwd, path)
  if (undo && current.key === desired) return
  if (current.key !== expected) throw fileError('files-stale')
  const policy = ctx.get('sandboxPolicy')?.resolve({ session })
  if (policy?.mode === 'read-only' || directory(ctx, session) !== cwd) unsafe()
  const scope = { mode: 'workspace-write', workspaceRoot: cwd, sessionId: session.id }
  if (desired === null) {
    await ctx.fs.deleteFile(current.target, { version: current.version }, undefined, scope)
  } else {
    const intent = current.key === null ? { kind: 'createIfAbsent' } : { kind: 'replaceIfVersion', version: current.version }
    const data = store.read(desired)
    const written = await ctx.fs.writeBytes(current.target, data, intent, undefined, scope)
    const mode = Number(desired.slice(65))
    if (process.platform !== 'win32' && (inspect(cwd, path)?.mode & 0o777) !== mode) {
      if ((await ctx.fs.stat(current.target))?.version !== written.version) throw fileError('files-stale')
      const st = inspect(cwd, path)
      const fd = openSync(resolve(cwd, path), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const opened = fstatSync(fd)
        if (opened.ino !== st?.ino || opened.dev !== st.dev || opened.nlink !== 1 || (mode & 0o777) !== mode) unsafe()
        fchmodSync(fd, mode)
      } finally { closeSync(fd) }
    }
  }
  if ((await snapshot(ctx, root, cwd, path)).key !== desired) throw fileError('files-stale')
}
