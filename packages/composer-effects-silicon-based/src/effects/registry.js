import snow from './snow/index.js'
import stars from './stars.js'
import bubbles from './bubbles.js'
import rain from './rain.js'

// Registration order is the order in Settings. Each layer factory returns
// { css, content } and an overlay can also put an edge outside the clipped card.
const definitions = [
  { id: 'off', label: { en: 'Off', zh: '关闭' } },
  snow,
  stars,
  bubbles,
  rain,
]

// Slots can mount independently. Build a layer only on its first render and
// keep its seeded React elements across changes of selection and session.
function lazyLayer(create) {
  if (!create) return () => null
  let layer
  return () => (layer ??= create())
}

const registry = new Map()
for (const { id, label, createOverlay, createSky } of definitions) {
  if (registry.has(id)) throw new Error(`Duplicate composer effect: ${id}`)
  registry.set(id, { id, label, overlay: lazyLayer(createOverlay), sky: lazyLayer(createSky) })
}

export const effects = Array.from(registry.values())

// Stable references also serve as useSyncExternalStore snapshots.
export function resolveEffect(id) {
  return registry.get(id) ?? registry.get(snow.id)
}
