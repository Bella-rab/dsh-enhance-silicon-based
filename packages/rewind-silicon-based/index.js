import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createFileHistory } from './host/files.js'
import { createRewind, route } from './host/rewind.js'
import { readSettings, registerHostSettings } from './host/settings.js'

export { Config } from './host/settings.js'
export const inject = ['connection', 'profileContext', 'sessions', 'sessionController', 'sessionData', 'agents', 'workspaceRegistry', 'fs']

export function apply(ctx, config) {
  registerHostSettings(ctx)
  const root = join(realpathSync(ctx.profileContext.dir), 'rewind-silicon-based')
  const settings = () => readSettings(config)
  const files = createFileHistory(ctx, { root, settings })
  const run = createRewind(ctx, { settings, files, root })
  ctx.effect(() => ctx.connection.fetch.register(route(run)), 'rewind: owner API')
}
