import snowFrost from './snow-frost/index.js'
import rain from './rain/index.js'
import christmas from './christmas/index.js'
import springFestival from './spring-festival/index.js'

// One atmosphere per directory: each imports its own CSS and exports a
// definition from index.js. Shared plumbing (particles, this registry) stays
// at the effects root. Registration order is the order in Settings. Ordinary
// atmospheres are user-selectable in Settings; holiday atmospheres are picked
// by date and never offered as options. Each layer factory returns
// { css, content } and an overlay can also put an edge outside the clipped card.
const definitions = [
  { id: 'off', label: { en: 'Off', zh: '关闭' } },
  snowFrost,
  rain,
  christmas,
  springFestival,
]

// Slots can mount independently. Build a layer only on its first render and
// keep its seeded React elements across changes of selection and session.
function lazyLayer(create) {
  if (!create) return () => null
  let layer
  return () => (layer ??= create())
}

const registry = new Map()
const selectable = new Map()
const holidays = []
for (const { id, label, createOverlay, createSky, holiday, matches } of definitions) {
  if (registry.has(id)) throw new Error(`Duplicate composer effect: ${id}`)
  const effect = { id, label, overlay: lazyLayer(createOverlay), sky: lazyLayer(createSky) }
  registry.set(id, effect)
  if (holiday) {
    if (typeof matches !== 'function') throw new Error(`Missing holiday matcher: ${id}`)
    holidays.push({ effect, matches })
  } else {
    selectable.set(id, effect)
  }
}

// Settings and locale only ever see the selectable atmospheres.
export const effects = Array.from(selectable.values())

// Stable references also serve as useSyncExternalStore snapshots. Holiday ids
// are never stored, so they fall back to the default like any unknown id.
export function resolveEffect(id) {
  return selectable.get(id) ?? selectable.get(snowFrost.id)
}

// The first holiday whose date matches, or null outside holiday dates.
export function holidayEffectFor(date) {
  for (const { effect, matches } of holidays) {
    if (matches(date)) return effect
  }
  return null
}
