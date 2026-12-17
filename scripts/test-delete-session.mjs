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
  const live = new Map()
  const writers = new Set()
  const create = (sessionId, { open = false } = {}) => {
    const directory = join(project, sessionId)
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(join(directory, 'session.lock'), '')
    fs.writeFileSync(join(directory, LOG), 'header\n')
    directories.set(sessionId, directory)
    if (open) live.set(sessionId, { id: sessionId, seq: 1 })
    return directory
  }
  const persistence = {
    config: { root },
    async open(sessionId, mode) {
      if (mode !== 'write' || live.has(sessionId) || writers.has(sessionId)) {
        throw Object.assign(new Error('held'), { name: 'SessionAlreadyOwnedError' })
      }
      writers.add(sessionId)
      return { close: async () => writers.delete(sessionId) }
    },
    // Mirrors the jsonl backend: the location exists only while the log lives at
    // `<root>/<project>/<session-id>/<current generation>`.
    async stat(sessionId) {
      const directory = directories.get(sessionId)
      if (directory === undefined || !fs.existsSync(join(directory, LOG))) return undefined
      return { header: { id: sessionId, cwd: '/Users/me/project' }, location: { kind: 'jsonl', path: join(directory, LOG) } }
    },
  }
  return { root, project, directories, live, writers, persistence, create }
}

/** One Host Context: services by name, agent registry, and a registered route. */
function createContext(store, agents = new Map(), activity = []) {
  const archived = []
  const services = {
    sessionPersistence: store.persistence,
    sessions: { get: id => store.live.get(id), flush: async () => true },
    agents: { get: (sessionId) => agents.get(sessionId) },
    workspaceRegistry: { archiveSession: async (sessionId) => { archived.push(sessionId) } },
  }
  const routes = []
  return {
    ctx: {
      get: (name) => services[name],
      effect: (fn) => { fn(); return () => {} },
      // The archive dialog's own activity waterfall, answered per test case.
      waterfall: async (event, _payload, fallback) => {
        if (event !== 'workspace/session-activity') return fallback()
        return typeof activity === 'function' ? activity() : activity
      },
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

async function call(route, body, headers = { 'content-type': 'application/json', 'x-dsh-delete-session': '1' }) {
  const request = new Request('http://127.0.0.1' + DELETE_SESSION_PATH, {
    method: 'POST',
    headers,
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
  return { route: host.routes[0], archived: host.archived, get: ctx.get }
}

// ---- 1. an idle Session that this process never opened ----
{
  const store = createStore()
  const directory = store.create('session-a')
  fs.writeFileSync(join(directory, 'session.v2.jsonl.zstd'), 'old generation')
  const { route, archived } = mount(store)
  const result = await call(route, { sessionId: 'session-a' })
  check('未打开的会话删除成功', result.status === 200 && result.body.ok === true, JSON.stringify(result))
  check('释放独占写入句柄，响应不含本地路径', store.writers.size === 0 && !JSON.stringify(result).includes(store.root))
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
  const agent = {
    status: 'idle', inbox: { nextTurn: [], nextStep: [] }, session: store.live.get('session-d'),
    runMaintenance() { throw Error('under maintenance') },
  }
  const agents = new Map([['session-d', agent]])
  const { route, archived } = mount(store, agents)
  const refused = await call(route, { sessionId: 'session-d' })
  check('维护任务占用的空闲会话不会被删除', refused.body.code === 'session-running' && fs.existsSync(directory))
  agent.runMaintenance = job => job(new AbortController().signal)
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

// Unknown layouts and links are refused before opening a write handle.
{
  const store = createStore()
  const sessionId = 'guarded'
  const dir = store.create(sessionId)
  const log = join(dir, LOG)
  const { route } = mount(store)
  const request = () => call(route, { sessionId })
  const original = store.persistence.stat
  const snapshot = await original(sessionId)
  const other = store.create('neighbour')
  const reject = async (label, code) => {
    const result = await request()
    check(label, result.body.code === code && fs.existsSync(log) && fs.existsSync(join(other, LOG)) &&
      store.writers.size === 0, JSON.stringify(result))
  }
  for (const [label, path] of [
    ['拒绝其他会话的目录', join(other, LOG)],
    ['拒绝项目根目录', join(store.project, LOG)],
    ['拒绝非日志文件', join(dir, 'session.lock')],
    ['拒绝相对路径', join('relative', sessionId, LOG)],
    ['拒绝配置根目录外的路径', join(store.root, 'elsewhere', '--project--', sessionId, LOG)],
  ]) {
    store.persistence.stat = async () => ({ ...snapshot, location: { kind: 'jsonl', path } })
    await reject(label, 'unsafe-path')
  }
  store.persistence.stat = async () => ({ ...snapshot, header: { id: 'neighbour' } })
  await reject('拒绝日志头与会话不匹配', 'unsafe-path')
  store.persistence.stat = async () => ({ ...snapshot, header: { id: sessionId, cwd: '/another/project' } })
  await reject('拒绝项目路径与日志头不匹配', 'unsafe-path')
  store.persistence.stat = async () => ({ ...snapshot, location: { kind: 'sqlite', path: log } })
  await reject('拒绝共享存储后端', 'no-storage')
  store.persistence.stat = original
  const plain = await call(route, { sessionId }, { 'content-type': 'application/json' })
  check('拒绝缺少删除请求头的调用', plain.status === 400 && fs.existsSync(log))
  const text = await call(route, { sessionId }, { 'content-type': 'text/plain', 'x-dsh-delete-session': '1' })
  check('拒绝非 JSON 请求', text.status === 400 && fs.existsSync(log))
  store.persistence.stat = async () => { throw new Error(`Cannot read ${log}`) }
  const failure = await request()
  check('内部异常不向客户端暴露路径', failure.status === 500 && !JSON.stringify(failure).includes(store.root))
  store.persistence.stat = original
  const linkedLog = store.create('hardlinked')
  fs.linkSync(join(other, LOG), join(linkedLog, 'session.v1.jsonl.zstd'))
  const hardlinked = await call(route, { sessionId: 'hardlinked' })
  check('拒绝多重链接的历史日志', hardlinked.body.code === 'unsafe-path' && fs.existsSync(join(linkedLog, LOG)))
  fs.writeFileSync(join(dir, 'notes.txt'), 'untouched')
  await reject('出现非会话文件时不递归删除', 'unsafe-path')
  if (process.platform !== 'win32') {
    fs.symlinkSync(other, join(store.project, 'linked'))
    store.directories.set('linked', join(store.project, 'linked'))
    const linked = await call(route, { sessionId: 'linked' })
    check('拒绝会话目录符号链接', linked.body.code === 'unsafe-path' && fs.existsSync(join(other, LOG)))
    const symlinked = store.create('symlinked')
    fs.symlinkSync(join(other, LOG), join(symlinked, 'session.jsonl.zstd'))
    const symbolic = await call(route, { sessionId: 'symlinked' })
    check('拒绝日志符号链接', symbolic.body.code === 'unsafe-path' && fs.existsSync(join(symlinked, LOG)))
  }
  fs.rmSync(store.root, { recursive: true, force: true })
}

// Activity applies to cold sessions too and may change while a writer opens.
{
  const store = createStore()
  const sessionId = 'cold'
  const dir = store.create(sessionId)
  let activity = () => { throw new Error('provider unavailable') }
  const { route } = mount(store, new Map(), () => activity())
  const request = () => call(route, { sessionId })
  check('活动查询出错时不删除', (await request()).body.code === 'activity-unavailable')
  activity = () => [{ kind: 'schedule' }]
  check('未打开的会话有后台任务时不删除', (await request()).body.code === 'session-running')
  activity = () => store.writers.has(sessionId) ? [{ kind: 'job' }] : []
  check('删除前再次检查活动并释放写入句柄', (await request()).body.code === 'session-running' && store.writers.size === 0)
  activity = () => []
  store.writers.add(sessionId)
  check('其他实例持有写锁时不删除', (await request()).body.code === 'session-locked' && fs.existsSync(join(dir, LOG)))
  store.writers.clear()
  let release
  const gate = new Promise(resolve => { release = resolve })
  let started
  const entering = new Promise(resolve => { started = resolve })
  activity = () => { started(); return gate }
  const first = request()
  await entering
  const second = await request()
  release([])
  check('并发删除只执行一次', second.body.code === 'delete-in-progress' && (await first).body.ok && !fs.existsSync(dir))
  fs.rmSync(store.root, { recursive: true, force: true })
}

{
  const store = createStore()
  const sessionId = 'live'
  const dir = store.create(sessionId, { open: true })
  const { route, get } = mount(store)
  const request = () => call(route, { sessionId })
  get('sessions').flush = async session => { session.seq++; return true }
  check('检查期间新增消息时不删除', (await request()).body.code === 'activity-unavailable' && fs.existsSync(join(dir, LOG)))
  const stat = store.persistence.stat
  store.persistence.stat = async () => ({ header: { id: sessionId } })
  get('sessions').flush = async () => { store.persistence.stat = stat; return true }
  get('workspaceRegistry').archiveSession = async () => { throw new Error('offline') }
  const { body } = await request()
  check('空白会话写入后可删除，归档失败时返回未归档状态', body.ok && body.open && !body.archived && !fs.existsSync(dir))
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
