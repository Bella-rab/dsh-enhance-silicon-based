import React from 'react'
import { createFrost } from '../snow-frost/frost.js'
import { particles, range, round, seededRandom } from '../particles.js'
import { matchesChristmas } from './date.js'
import snowCss from '../snow-frost/snow.css'
import flakesCss from '../snow-frost/flakes.css'
import css from './christmas.css'

const h = React.createElement

// Baubles cluster near both top corners so the middle of the card stays calm.
const ORNAMENT_SLOTS = [4, 9, 14, 20, 26, 74, 80, 86, 95]
const ORNAMENT_TONES = [
  'var(--sce-xmas-red)',
  'var(--sce-xmas-gold)',
  'var(--sce-xmas-green)',
  'var(--sce-xmas-cream)',
]

// Same seeded ridge as snow-frost so the holiday card keeps the wintry crest.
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

function ornaments() {
  const rnd = seededRandom(0x0c0a5)
  return ORNAMENT_SLOTS.map((slot, i) => {
    const duration = range(rnd, 2.8, 4.8, 2)
    return h('i', {
      key: `o${i}`,
      className: 'sce-xmas-ornament',
      style: {
        '--sce-x': `${range(rnd, slot - 1.2, slot + 1.2, 1)}%`,
        '--sce-len': `${range(rnd, 5, 21, 1)}px`,
        '--sce-size': `${range(rnd, 8, 13.5, 1)}px`,
        '--sce-tone': ORNAMENT_TONES[i % ORNAMENT_TONES.length],
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${range(rnd, 0, duration, 2)}s`,
      },
    })
  })
}

function sparkles() {
  return particles('sce-xmas-spark', 11, 0x5fa4c1e, rnd => {
    const duration = range(rnd, 1.8, 3.6, 2)
    return {
      '--sce-x': `${range(rnd, 2, 98, 1)}%`,
      '--sce-y': `${range(rnd, 5, 80, 1)}%`,
      '--sce-size': `${range(rnd, 5, 9.5, 1)}px`,
      '--sce-dur': `${duration}s`,
      '--sce-delay': `-${range(rnd, 0, duration, 2)}s`,
    }
  })
}

// Soft snow fills the sky, every fifth flake tinted gold, while a few slow
// four-point stars tumble down between them.
function snowfall() {
  const rnd = seededRandom(0xc4a5)
  const flakes = Array.from({ length: 40 }, (_, i) => {
    const duration = range(rnd, 8, 18, 2)
    return h('i', {
      key: `f${i}`,
      className: 'sce-xmas-flake',
      style: {
        '--sce-x': `${range(rnd, 0, 100, 1)}%`,
        '--sce-size': `${range(rnd, 0.8, 3.4, 1)}px`,
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${range(rnd, 0, duration, 2)}s`,
        '--sce-drift': `${range(rnd, -18, 18, 1)}px`,
        '--sce-o': String(range(rnd, 0.3, 0.85, 2)),
        '--sce-tint': i % 5 === 0 ? 'var(--sce-xmas-gold)' : 'var(--sce-xmas-snow)',
      },
    })
  })
  const stars = Array.from({ length: 10 }, (_, i) => {
    const duration = range(rnd, 9, 16, 2)
    return h('i', {
      key: `s${i}`,
      className: 'sce-xmas-starfall',
      style: {
        '--sce-x': `${range(rnd, 2, 98, 1)}%`,
        '--sce-size': `${range(rnd, 3.5, 6.5, 1)}px`,
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${range(rnd, 0, duration, 2)}s`,
        '--sce-drift': `${range(rnd, -20, 20, 1)}px`,
        '--sce-o': String(range(rnd, 0.45, 0.9, 2)),
      },
    })
  })
  return [...flakes, ...stars]
}

export default {
  id: 'christmas',
  label: { en: 'Christmas', zh: '圣诞节' },
  holiday: true,
  matches: matchesChristmas,
  createOverlay() {
    const edge = h(
      'svg',
      {
        key: 'sce-crest', className: 'sce-crest', viewBox: '0 0 1000 14',
        preserveAspectRatio: 'none', 'aria-hidden': 'true',
      },
      h('path', { d: crestPath() }),
    )
    return { css: snowCss + css, edge, content: [createFrost(), ornaments(), sparkles()] }
  },
  createSky() {
    return { css: flakesCss + css, content: snowfall() }
  },
}
