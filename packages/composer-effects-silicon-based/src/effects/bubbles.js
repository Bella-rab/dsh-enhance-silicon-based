import { particles, range } from './particles.js'
import css from './bubbles.css'

export default {
  id: 'bubbles',
  label: { en: 'Bubbles', zh: '气泡' },
  createOverlay() {
    const content = particles('sce-p sce-bubbles', 16, 0xb0bb1e, rnd => ({
      '--sce-x': `${range(rnd, 4, 95, 1)}%`,
      '--sce-size': `${range(rnd, 7, 19, 1)}px`,
      '--sce-dur': `${range(rnd, 6, 13.5, 2)}s`,
      '--sce-delay': `-${range(rnd, 0, 13.5, 2)}s`,
      '--sce-drift': `${range(rnd, -14, 14, 1)}px`,
      '--sce-o': String(range(rnd, 0.3, 0.6, 2)),
    }))
    return { css, content }
  },
}
