/**
 * Exercises the Host half's `apply` with a fake Context over a real temporary
 * session store, and asserts the deletion contract the Client depends on:
 *
 * - work in flight (a running turn or queued input) is refused, untouched;
 * - a live but idle Session is removable, because DSH never closes one;
 * - the session directory is removed outright, with no backup left behind.
 *
 * Run: node scripts/test-delete-session.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { apply, DELETE_SESSION_PATH } from '../packages/delete-session-silicon-based/index.js'

const failures = []
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  (${detail})`}`)
}

const LOG = 'session.v4.jsonl.zstd'

/** One temp store shaped like `~/.dsh/sessions/<project>/<session-id>/`. */
function createStore() {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'delete-session-silicon-based-store-'))
  const project = join(root, '--Users-me-project--')
  fs.mkdirSync(project, { recursive: true })
  const directories = new Map()
  // A Session is live only while a client keeps it open, never merely because
  // its directory exists.
  const live = new Set()
  const create = (sessionId, { open = false } = {}) => {
    const directory = join(project, sessionId)
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(join(directory, 'session.lock'), '')
    fs.writeFileSync(join(directory, LOG), 'header\n')
    directories.set(sessionId, directory)
    if (open) live.add(sessionId)
    return directory
  }
  const persistence = {
    // Mirrors the jsonl backend: the location exists only while the log lives at
    // `<root>/<project>/<session-id>/<current generation>`.
    async stat(sessionId) {
      const directory = directories.get(sessionId)
      if (directory === undefined || !fs.existsSync(join(directory, LOG))) return undefined
      return { header: { id: sessionId }, location: { kind: 'jsonl', path: join(directory, LOG) } }
    },
  }
  return { root, project, directories, live, persistence, create }
}

/** One Host Context: services by name, agent registry, and a registered route. */
function createContext(store, agents = new Map(), activity = []) {
  const archived = []
  const services = {
    sessionPersistence: store.persistence,
    sessions: { get: (sessionId) => (store.live.has(sessionId) ? { id: sessionId } : undefined) },
    agents: { get: (sessionId) => agents.get(sessionId) },
    workspaceRegistry: { archiveSession: async (sessionId) => { archived.push(sessionId) } },
  }
  const routes = []
  return {
    ctx: {
      get: (name) => services[name],
      effect: (fn) => { fn(); return () => {} },
      // The archive dialog's own activity waterfall, answered per test case.
      waterfall: async (event, _payload, fallback) => (event === 'workspace/session-activity' ? activity : fallback()),
    },
    routes,
    archived,
    connection: {
      fetch: {
        register: (route) => { routes.push(route); return () => {} },
      },
    },
  }
}

async function call(route, body) {
  const request = new Request('http://127.0.0.1' + DELETE_SESSION_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const response = await route.fetch(request)
  return { status: response.status, body: await response.json() }
}

/** Mount the bundle once per case; returns the registered route. */
function mount(store, agents, activity) {
  const host = createContext(store, agents, activity)
  const ctx = { ...host.ctx }
  // `apply` reads `ctx.get('connection')` for the carrier.
  ctx.get = (name) => (name === 'connection' ? host.connection : host.ctx.get(name))
  apply(ctx)
  check('注册了删除路由', host.routes.length === 1 && host.routes[0].path === DELETE_SESSION_PATH, String(host.routes.length))
  return { route: host.routes[0], archived: host.archived }
}

// ---- 1. an idle Session that this process never opened ----
{
  const store = createStore()
  const directory = store.create('session-a')
  const { route, archived } = mount(store)
  const result = await call(route, { sessionId: 'session-a' })
  check('未打开的会话删除成功', result.status === 200 && result.body.ok === true, JSON.stringify(result))
  check('未打开的会话不需要归档', result.body.archived === false && archived.length === 0, JSON.stringify(archived))
  check('目录已删除', !fs.existsSync(directory))
  check('没有留下备份目录', !fs.existsSync(`${directory}.deleted`))
  check('stat 之后找不到该会话', (await store.persistence.stat('session-a')) === undefined)
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 2. a live Session with a running turn is refused ----
{
  const store = createStore()
  const directory = store.create('session-b', { open: true })
  const agents = new Map([['session-b', { status: 'running', inbox: { nextTurn: [], nextStep: [] } }]])
  const { route } = mount(store, agents)
  const result = await call(route, { sessionId: 'session-b' })
  check('运行中的会话被拒绝', result.status === 409 && result.body.code === 'session-running', JSON.stringify(result))
  check('拒绝时不动文件', fs.existsSync(join(directory, LOG)))
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 3. queued input keeps a Session busy too ----
{
  const store = createStore()
  store.create('session-c', { open: true })
  const agents = new Map([['session-c', { status: 'idle', inbox: { nextTurn: [{}], nextStep: [] } }]])
  const { route } = mount(store, agents)
  const result = await call(route, { sessionId: 'session-c' })
  check('有排队输入的会话被拒绝', result.status === 409 && result.body.code === 'session-running', JSON.stringify(result))
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 4. a live but idle Session is removable (DSH keeps it live forever) ----
{
  const store = createStore()
  const directory = store.create('session-d', { open: true })
  const agents = new Map([['session-d', { status: 'idle', inbox: { nextTurn: [], nextStep: [] } }]])
  const { route, archived } = mount(store)
  const result = await call(route, { sessionId: 'session-d' })
  check('空闲的已打开会话可以删除', result.status === 200 && result.body.open === true, JSON.stringify(result))
  check('已打开的会话被归档以离开列表', result.body.archived === true && archived[0] === 'session-d', JSON.stringify(archived))
  check('空闲会话的文件也已删除', !fs.existsSync(directory) && !fs.existsSync(`${directory}.deleted`))
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 4b. background work the Agent registry cannot see still blocks removal ----
{
  const store = createStore()
  store.create('session-g', { open: true })
  const agents = new Map([['session-g', { status: 'idle', inbox: { nextTurn: [], nextStep: [] } }]])
  const { route } = mount(store, agents, [{ kind: 'job', items: [{ id: 'job-1' }] }])
  const result = await call(route, { sessionId: 'session-g' })
  check('后台任务中的会话被拒绝', result.status === 409 && result.body.code === 'session-running', JSON.stringify(result))
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 5. an unknown Session is a 404, not a crash ----
{
  const store = createStore()
  const { route } = mount(store)
  const result = await call(route, { sessionId: 'session-missing' })
  check('未知会话返回 404', result.status === 404 && result.body.code === 'not-found', JSON.stringify(result))
  const bad = await call(route, {})
  check('缺少 sessionId 返回 400', bad.status === 400 && bad.body.code === 'bad-request', JSON.stringify(bad))
  fs.rmSync(store.root, { recursive: true, force: true })
}

// ---- 6. a recreated Session is deleted again without a backup ----
{
  const store = createStore()
  const directory = store.create('session-f')
  const { route } = mount(store)
  await call(route, { sessionId: 'session-f' })
  store.create('session-f')
  fs.writeFileSync(join(directory, LOG), 'second\n')
  const result = await call(route, { sessionId: 'session-f' })
  check('重复删除同样直接删除', result.status === 200 && !fs.existsSync(directory) && !fs.existsSync(`${directory}.deleted`), JSON.stringify(result))
  fs.rmSync(store.root, { recursive: true, force: true })
}

console.log('')
if (failures.length === 0) {
  console.log('全部通过')
  process.exit(0)
}
console.log(`${failures.length} 项失败:`)
for (const failure of failures) console.log('  - ' + failure)
process.exit(1)
