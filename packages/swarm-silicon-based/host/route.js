/**
 * Owner API route for the swarm panel, mirroring rewind's fetch contract:
 * one JSON POST endpoint guarded by a custom header and a body size cap.
 */
export const SWARM_PATH = '/api/swarm-silicon-based'
export const SWARM_HEADER = 'x-dsh-swarm'
const MAX_BODY = 65536

export function route(api) {
  const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
  return {
    path: SWARM_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      try {
        const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
        if (request.method !== 'POST' || request.headers.get(SWARM_HEADER) !== '1' || contentType !== 'application/json') {
          return json(400, { ok: false, code: 'invalid', message: '无效请求。' })
        }
        const raw = await request.text()
        if (raw.length > MAX_BODY) return json(413, { ok: false, code: 'invalid', message: '请求过大。' })
        let body
        try { body = JSON.parse(raw) } catch { return json(400, { ok: false, code: 'invalid', message: '请求格式错误。' }) }
        return json(200, await api(body))
      } catch (error) {
        return json(400, {
          ok: false,
          code: typeof error?.code === 'string' ? error.code : 'failed',
          message: error?.message ? String(error.message) : '操作失败。',
        })
      }
    },
  }
}
