/**
 * Host half of [硅基]蜂群 (swarm-silicon-based).
 *
 * One Loader row owns the swarm orchestrator, its `/swarm` host command, and
 * the owner API the web panel polls. The browser half (./client.js) paints the
 * board, members, and mention graph.
 *
 * @module swarm-silicon-based
 */
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createSwarmHost } from './host/swarm.js'
import { route, SWARM_PATH, SWARM_HEADER } from './host/route.js'

export { SWARM_PATH, SWARM_HEADER }

/** Host services the orchestrator needs; `commands` is attached optionally below. */
export const inject = ['connection', 'profileContext', 'agents', 'tools', 'systemPrompt']

export function apply(ctx) {
  const root = join(realpathSync(ctx.profileContext.dir), 'swarm-silicon-based')
  const host = createSwarmHost(ctx, { root })
  ctx.effect(() => ctx.connection.fetch.register(route(host.api)), 'swarm: owner API')
  ctx.inject(['commands'], child => {
    child.effect(() => child.commands.register({
      name: 'swarm',
      description: '启动蜂群：把任务拆给多个命名成员并行协作，共享消息板与验证者',
      input: { hint: '<任务> | status | stop | board' },
      handler: invocation => host.command(invocation),
    }), 'swarm: /swarm command')
  })
}
