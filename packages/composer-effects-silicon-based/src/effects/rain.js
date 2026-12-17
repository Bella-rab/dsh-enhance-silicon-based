import { particles, range } from './particles.js'
import css from './rain.css'

export default {
  id: 'rain',
  label: { en: 'Rain', zh: '雨滴' },
  createOverlay() {
    const content = particles('sce-p sce-rain', 24, 0x7a1a, rnd => ({
      '--sce-x': `${range(rnd, 0, 100, 1)}%`,
      '--sce-len': `${range(rnd, 8, 20, 1)}px`,
      '--sce-w': `${range(rnd, 1, 1.6, 1)}px`,
      '--sce-dur': `${range(rnd, 0.7, 1.5, 2)}s`,
      '--sce-delay': `-${range(rnd, 0, 1.5, 2)}s`,
      '--sce-drift': `${range(rnd, 10, 30, 1)}px`,
      '--sce-tilt': `${range(rnd, -16, -8, 0)}deg`,
      '--sce-o': String(range(rnd, 0.3, 0.6, 2)),
    }))
    return { css, content }
  },
}
