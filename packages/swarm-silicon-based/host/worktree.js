/**
 * Isolated workspaces for swarm members.
 *
 * Each member gets a self-contained local Git clone under the profile
 * directory. A linked `git worktree` would share the main repository's object
 * store, but DSH's default workspace-write sandbox denies a child agent writes
 * outside its own working directory, so `git commit` inside a linked worktree
 * fails. A self-contained clone keeps the whole Git database inside the member's
 * directory: editing, testing and committing all stay inside its sandbox.
 *
 * Removing a member never merges or pushes: committed branches are fetched into
 * the main repository as review branches, and the clone directory is deleted.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function defaultRun(args, cwd) {
  const { stdout } = await execFileAsync('git', args, {
    cwd, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  })
  return stdout
}

function messageOf(error) {
  const stderr = error?.stderr ? String(error.stderr).trim() : ''
  return stderr || error?.message || String(error)
}

async function removeDirectory(path) {
  if (!existsSync(path)) return
  try {
    rmSync(path, { recursive: true, force: true })
    if (!existsSync(path)) return
  } catch { /* fall through to the Windows command below */ }
  if (process.platform === 'win32') {
    await execFileAsync('cmd.exe', ['/c', 'rmdir', '/s', '/q', path], { windowsHide: true }).catch(() => {})
  }
  if (existsSync(path)) throw new Error(`目录仍然存在：${path}`)
}

export function createWorktreeManager({ rootDir, run = defaultRun }) {
  const baseDir = join(rootDir, 'worktrees')

  async function isGitRepo(cwd) {
    try {
      return (await run(['rev-parse', '--is-inside-work-tree'], cwd)).trim() === 'true'
    } catch {
      return false
    }
  }

  async function head(cwd) {
    return (await run(['rev-parse', 'HEAD'], cwd)).trim()
  }

  async function readConfig(key, cwd) {
    try { return (await run(['config', '--get', key], cwd)).trim() } catch { return '' }
  }

  // A clone does not inherit the source repository's local user identity;
  // without one, `git commit` fails inside the member workspace.
  async function ensureIdentity(path, source) {
    for (const [key, fallback] of [['user.name', 'Swarm Member'], ['user.email', 'swarm@local']]) {
      if (await readConfig(key, path)) continue
      const inherited = await readConfig(key, source)
      await run(['config', key, inherited || fallback], path)
    }
  }

  async function create({ cwd, swarmId, name }) {
    if (!await isGitRepo(cwd)) return null
    const short = String(swarmId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'swarm'
    const path = join(baseDir, short, name)
    const branch = `swarm/${short}/${name}`
    const base = await head(cwd)
    mkdirSync(join(baseDir, short), { recursive: true })
    try {
      await run(['clone', '--quiet', '--local', cwd, path], cwd)
      await run(['checkout', '--quiet', '-b', branch], path)
      await ensureIdentity(path, cwd)
    } catch (error) {
      try { await removeDirectory(path) } catch { /* best effort */ }
      throw new Error(`创建独立工作区（本地 Git 克隆）失败：${messageOf(error)}`)
    }
    return { path, branch, base, repo: cwd }
  }

  async function status(path) {
    try {
      const output = await run(['status', '--porcelain'], path)
      const files = output.split(/\r?\n/).filter(Boolean)
      return { dirty: files.length > 0, files }
    } catch {
      return { dirty: false, files: [] }
    }
  }

  async function ahead(path, base) {
    try {
      const output = await run(['rev-list', '--count', `${base}..HEAD`], path)
      return Number(output.trim()) || 0
    } catch {
      return 0
    }
  }

  async function remove({ cwd, info, force = false }) {
    const state = await status(info.path)
    if (state.dirty && !force) {
      const error = new Error(`工作区有 ${state.files.length} 个未提交改动`)
      error.code = 'SWARM_WORKTREE_DIRTY'
      error.files = state.files
      throw error
    }
    const commits = existsSync(info.path) ? await ahead(info.path, info.base) : 0
    let branchKept = false
    if (commits > 0) {
      try {
        await run(['fetch', '--quiet', info.path, `+${info.branch}:${info.branch}`], cwd)
        branchKept = true
      } catch (error) {
        throw new Error(`取回分支 ${info.branch} 失败：${messageOf(error)}`)
      }
    }
    if (existsSync(info.path)) {
      try {
        await removeDirectory(info.path)
      } catch (error) {
        throw new Error(`清理成员工作区失败：${messageOf(error)}`)
      }
    }
    return { commits, branchKept, branch: info.branch }
  }

  return { baseDir, isGitRepo, head, create, status, ahead, remove }
}
