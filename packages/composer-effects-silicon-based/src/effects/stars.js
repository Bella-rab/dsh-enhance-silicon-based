import { particles, range } from './particles.js'
import css from './stars.css'

export default {
  id: 'stars',
  label: { en: 'Starlight', zh: '星光' },
  createOverlay() {
    const content = particles('sce-p sce-stars', 20, 0x57a2, rnd => ({
      '--sce-x': `${range(rnd, 3, 96, 1)}%`,
      '--sce-y': `${range(rnd, 5, 88, 1)}%`,
      '--sce-size': `${range(rnd, 3.5, 8, 1)}px`,
      '--sce-dur': `${range(rnd, 2.4, 6.2, 2)}s`,
      '--sce-delay': `-${range(rnd, 0, 6.2, 2)}s`,
      '--sce-rot': String(range(rnd, 0, 90, 0)),
      '--sce-o': String(range(rnd, 0.5, 0.95, 2)),
    }))
    return { css, content }
  },
}
