import React from 'react'
import { round, seededRandom } from '../particles.js'

const h = React.createElement

// Draw in CSS pixels. The crystal stems grow from both edges and split at
// roughly 60°. Batch the facets and grains into three paths per corner.
function makeFrost(corner, seed, width, height) {
  const rnd = seededRandom(seed)
  const point = (x, y) => `${round(x, 1)} ${round(y, 1)}`
  let ice = ''
  let glints = ''
  let grains = ''

  function crystal(x, y, angle, length, thickness) {
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const spine = `M${point(x, y)}L${point(x + length * dx, y + length * dy)}`
    ice += `${spine}L${point(x - dy * thickness, y + dx * thickness)}Z`
    glints += `${spine}L${point(x + dy * thickness * .6, y - dx * thickness * .6)}Z`
    if (thickness < .35) return
    for (const side of [-1, 1]) {
      for (let d = 1 + rnd() * 3; d < length - 2; d += 2 + rnd() * 3) {
        const size = Math.min(11, (length - d) * .6) * (.25 + rnd() * .75)
        crystal(x + dx * d, y + dy * d, angle + side * (1 + rnd() * .12), size, thickness * .52)
      }
    }
  }

  for (let i = 0; i < 4; i++) {
    crystal(5, 5, (i + rnd()) * Math.PI / 8, 18 + rnd() * 21, .85)
  }
  for (let x = 12; x < width; x += 5 + rnd() * 12) {
    crystal(x, 0, 1 + rnd() * .8, (7 + rnd() * 21) * (1 - .65 * x / width), .65)
  }
  for (let y = 14; y < height; y += 6 + rnd() * 9) {
    crystal(0, y, rnd() * .55 - .15, 9 + rnd() * 20, .65)
  }
  for (let i = 0; i < width * 3; i++) {
    const r = round(.2 + rnd() ** 3 * .55, 1)
    grains += `M${point(width * rnd() ** 2, height * rnd() ** 1.5)}l${r} ${r}l${-r} ${r}l${-r} ${-r}Z`
  }
  return h('svg', { key: corner, className: `sce-frost sce-frost-${corner}`, width, height },
    h('path', { d: ice }),
    h('path', { d: glints, fill: 'white' }),
    h('path', { d: grains, opacity: .75 }),
  )
}

export function createFrost() {
  return [
    makeFrost('tr', 0x51e0c1, 156, 72),
    makeFrost('bl', 0x51e0b1, 68, 43),
    makeFrost('br', 0x51e0a1, 62, 40),
  ]
}
