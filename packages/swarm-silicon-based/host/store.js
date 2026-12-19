/**
 * Local persistence for swarm state. One JSON document per coordinator
 * session lives under the DSH profile directory, never in the workspace.
 */
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validatePersistedSwarm } from './state.js'

const safeName = id => String(id).replace(/[^a-zA-Z0-9._-]/g, '_')

export function createSwarmStore(root) {
  const dir = join(root, 'swarms')
  mkdirSync(dir, { recursive: true })
  const fileFor = coordinatorSessionId => join(dir, `${safeName(coordinatorSessionId)}.json`)

  return {
    dir,
    loadAll() {
      let names
      try { names = readdirSync(dir) } catch { return [] }
      const swarms = []
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        try {
          const value = JSON.parse(readFileSync(join(dir, name), 'utf8'))
          if (validatePersistedSwarm(value)) swarms.push(value)
        } catch {
          // A partially written or foreign file must not prevent other swarms from loading.
        }
      }
      return swarms
    },
    save(swarm) {
      const target = fileFor(swarm.coordinatorSessionId)
      const temporary = `${target}.${process.pid}.tmp`
      writeFileSync(temporary, JSON.stringify(swarm, null, 2), 'utf8')
      renameSync(temporary, target)
    },
  }
}
