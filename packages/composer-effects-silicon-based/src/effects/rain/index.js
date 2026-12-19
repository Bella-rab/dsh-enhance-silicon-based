import React from 'react'
import { range, seededRandom } from '../particles.js'
import css from './rain.css'

const h = React.createElement

// A drop and its impact share one origin, period and phase. Stratify the
// landing points so even a narrow composer gets evenly spaced splashes.
function shower() {
  const rnd = seededRandom(0x7a1a)
  return Array.from({ length: 36 }, (_, i) => {
    const near = i % 3 === 0
    const period = near ? range(rnd, .95, 1.42, 2) : range(rnd, 1.35, 2, 2)
    const style = {
      '--sce-x': `${range(rnd, 3 + i * 2.6, 5.6 + i * 2.6, 2)}%`,
      '--sce-len': `${near ? range(rnd, 13, 19, 1) : range(rnd, 7, 12, 1)}px`,
      '--sce-dur': `${period}s`,
      '--sce-delay': `-${range(rnd, 0, period, 3)}s`,
      '--sce-o': near ? range(rnd, .58, .85, 2) : range(rnd, .22, .46, 2),
      '--sce-angle': `${range(rnd, -13, -8, 1)}deg`,
    }
    return h('i', { key: i, className: near ? 'sce-rain sce-near' : 'sce-rain', style },
      near && h('span', { className: 'sce-splash' }))
  })
}

export default {
  id: 'rain',
  label: { en: 'Rain', zh: '下雨' },
  createOverlay() {
    return { css: '', content: h('div', { className: 'sce-wet-edge' }) }
  },
  createSky() {
    return { css, content: shower() }
  },
}
