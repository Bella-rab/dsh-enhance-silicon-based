import React from 'react'
import { particles, round, seededRandom } from '../particles.js'
import { createFrost } from './frost.js'
import css from './snow.css'
import skyCss from './flakes.css'

const h = React.createElement

// Join peaks at their midpoint. The open path fills down to the card edge
// without stroking its baseline.
function crestPath() {
  const rnd = seededRandom(0xc0ffee)
  let d = 'M0 14'
  let y = 14
  for (let x = 0; x < 1000; x += 20) {
    const taper = Math.min(1, (x + 20) / 80, (980 - x) / 80)
    const next = 14 - (2 + rnd() * 7) * taper
    d += `Q${x} ${round(y, 1)} ${x + 10} ${round((y + next) / 2, 1)}`
    y = next
  }
  return `${d}L1000 14`
}

export default {
  id: 'snow-frost',
  label: { en: 'Snow & frost', zh: '落雪与冰霜' },
  createOverlay() {
    const edge = h(
      'svg',
      {
        key: 'sce-crest', className: 'sce-crest', viewBox: '0 0 1000 14',
        preserveAspectRatio: 'none', 'aria-hidden': 'true',
      },
      h('path', { d: crestPath() }),
    )
    return { css, edge, content: createFrost() }
  },
  createSky() {
    const content = particles('sce-flake', 56, 0x5c1, rnd => {
      const duration = 8 + rnd() * 14
      return {
        '--sce-x': `${round(rnd() * 100, 1)}%`,
        '--sce-size': `${round(0.8 + rnd() ** 2.1 * 3.4, 1)}px`,
        '--sce-dur': `${round(duration, 2)}s`,
        '--sce-delay': `-${round(rnd() * duration, 2)}s`,
        '--sce-drift': `${round((rnd() - 0.5) * 30, 1)}px`,
        '--sce-o': String(round(0.25 + rnd() * 0.7, 2)),
      }
    })
    return { css: skyCss, content }
  },
}
