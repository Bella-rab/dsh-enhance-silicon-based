import React from 'react'
import { particles, range, round, seededRandom } from '../particles.js'
import { matchesSpringFestival } from './date.js'
import css from './spring.css'

const h = React.createElement

// A low bank of cloud scallops along the card edge, tapering into both
// corners like the snow crest so the two atmospheres share an anchor.
function cloudPath() {
  const rnd = seededRandom(0xc1a0d)
  let d = 'M0 16'
  let y = 11
  for (let x = 0; x <= 980; x += 20) {
    const taper = Math.min(1, (x + 20) / 80, (980 - x) / 80)
    const next = 11 - (1 + rnd() * 6) * taper
    d += `Q${x} ${round(y, 1)} ${x + 10} ${round((y + next) / 2, 1)}`
    y = next
  }
  return `${d}L1000 16`
}

// A hanging red lantern: warm silk body, gilded caps, emblem medallion and
// a tassel below. Each lantern owns its gradient ids through its key.
function lantern(key, side, width, duration, delay) {
  const body = `sce-cny-body-${key}`
  const gold = `sce-cny-gold-${key}`
  return h(
    'svg',
    {
      key,
      className: `sce-cny-lantern sce-cny-lantern-${side}`,
      viewBox: '0 0 40 84',
      style: { '--sce-size': `${width}px`, '--sce-dur': `${duration}s`, '--sce-delay': `-${delay}s` },
      'aria-hidden': 'true',
    },
    h(
      'defs',
      null,
      h(
        'radialGradient',
        { id: body, cx: '36%', cy: '30%', r: '78%' },
        h('stop', { offset: '0%', stopColor: '#ff8a6a' }),
        h('stop', { offset: '48%', stopColor: '#e23c34' }),
        h('stop', { offset: '100%', stopColor: '#a51720' }),
      ),
      h(
        'linearGradient',
        { id: gold, x1: 0, y1: 0, x2: 0, y2: 1 },
        h('stop', { offset: '0%', stopColor: '#ffe6a6' }),
        h('stop', { offset: '55%', stopColor: '#e8b24c' }),
        h('stop', { offset: '100%', stopColor: '#b97c24' }),
      ),
    ),
    h('line', { className: 'cord', x1: 20, y1: 0, x2: 20, y2: 10 }),
    h('rect', { x: 13, y: 9, width: 14, height: 4.5, rx: 1.5, fill: `url(#${gold})` }),
    h('ellipse', { cx: 20, cy: 30, rx: 16, ry: 16.5, fill: `url(#${body})` }),
    h('path', { className: 'rib', d: 'M20 13.5 Q9 30 20 46.5 M20 13.5 Q31 30 20 46.5 M20 13.5 V46.5' }),
    h('ellipse', { className: 'shine', cx: 13.5, cy: 24, rx: 4.2, ry: 6.8 }),
    h('circle', { cx: 20, cy: 30, r: 5.4, fill: `url(#${gold})` }),
    h('circle', { className: 'emblem-core', cx: 20, cy: 30, r: 2.1 }),
    h('rect', { x: 13, y: 46, width: 14, height: 4.5, rx: 1.5, fill: `url(#${gold})` }),
    h('path', { className: 'knot', d: 'M16.5 50.5 L20 54 L23.5 50.5 L20 55.5 Z' }),
    h('path', { className: 'tassel', d: 'M20 55 V76 M20 55 L16 72 M20 55 L24 72' }),
  )
}

function lanterns() {
  return [
    lantern('left', 'left', 24, 3.6, 0.4),
    lantern('right', 'right', 30, 4.3, 1.1),
  ]
}

function sparkles() {
  return particles('sce-cny-spark', 9, 0x5f1e57a1, rnd => {
    const x = range(rnd, 3, 97, 1)
    const y = range(rnd, 8, 84, 1)
    const size = range(rnd, 5, 9, 1)
    const duration = range(rnd, 1.9, 3.8, 2)
    const delay = range(rnd, 0, duration, 2)
    return {
      '--sce-x': `${x}%`,
      '--sce-y': `${y}%`,
      '--sce-size': `${size}px`,
      '--sce-dur': `${duration}s`,
      '--sce-delay': `-${delay}s`,
    }
  })
}

// Three seeded layers share one stream: glowing embers close to the lanterns'
// palette, plum petals that flutter, and gilded stars that turn as they fall.
function snowfall() {
  const rnd = seededRandom(0xc0a70)
  const dust = Array.from({ length: 30 }, (_, i) => {
    const x = range(rnd, 0, 100, 1)
    const size = range(rnd, 1, 2.8, 1)
    const duration = range(rnd, 7, 15, 2)
    const delay = range(rnd, 0, duration, 2)
    const drift = range(rnd, -14, 14, 1)
    const o = range(rnd, 0.25, 0.75, 2)
    return h('i', {
      key: `d${i}`,
      className: 'sce-cny-dust',
      style: {
        '--sce-x': `${x}%`,
        '--sce-size': `${size}px`,
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${delay}s`,
        '--sce-drift': `${drift}px`,
        '--sce-o': String(o),
        '--sce-tint': i % 3 === 0 ? 'var(--sce-cny-light)' : 'var(--sce-cny-gold)',
      },
    })
  })
  const petals = Array.from({ length: 10 }, (_, i) => {
    const x = range(rnd, 2, 98, 1)
    const size = range(rnd, 4, 7.5, 1)
    const sway = range(rnd, 6, 14, 1)
    const duration = range(rnd, 9, 16, 2)
    const delay = range(rnd, 0, duration, 2)
    const drift = range(rnd, -24, 24, 1)
    const o = range(rnd, 0.45, 0.8, 2)
    return h('i', {
      key: `p${i}`,
      className: 'sce-cny-petal',
      style: {
        '--sce-x': `${x}%`,
        '--sce-size': `${size}px`,
        '--sce-sway': `${sway}px`,
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${delay}s`,
        '--sce-drift': `${drift}px`,
        '--sce-o': String(o),
        '--sce-tint': i % 4 === 3
          ? 'var(--sce-cny-gold)'
          : i % 3 === 0 ? 'var(--sce-cny-blush)' : 'var(--sce-cny-red)',
      },
    })
  })
  const stars = Array.from({ length: 7 }, (_, i) => {
    const x = range(rnd, 2, 98, 1)
    const size = range(rnd, 3.5, 6, 1)
    const duration = range(rnd, 8, 14, 2)
    const delay = range(rnd, 0, duration, 2)
    const drift = range(rnd, -16, 16, 1)
    const o = range(rnd, 0.5, 0.9, 2)
    return h('i', {
      key: `s${i}`,
      className: 'sce-cny-star',
      style: {
        '--sce-x': `${x}%`,
        '--sce-size': `${size}px`,
        '--sce-dur': `${duration}s`,
        '--sce-delay': `-${delay}s`,
        '--sce-drift': `${drift}px`,
        '--sce-o': String(o),
      },
    })
  })
  return [...dust, ...petals, ...stars]
}

export default {
  id: 'spring-festival',
  label: { en: 'Spring Festival', zh: '春节' },
  holiday: true,
  matches: matchesSpringFestival,
  createOverlay() {
    const edge = h(
      'svg',
      {
        key: 'sce-cny-cloud', className: 'sce-cny-cloud', viewBox: '0 0 1000 16',
        preserveAspectRatio: 'none', 'aria-hidden': 'true',
      },
      h('path', { d: cloudPath() }),
    )
    const content = [
      h('div', { key: 'glow', className: 'sce-cny-glow' }),
      lanterns(),
      sparkles(),
    ]
    return { css, edge, content }
  },
  createSky() {
    return { css, content: snowfall() }
  },
}
