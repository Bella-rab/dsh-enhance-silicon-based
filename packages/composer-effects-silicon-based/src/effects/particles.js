import React from 'react'

const h = React.createElement

export function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const round = (value, digits) => Number(value.toFixed(digits))
export const range = (rnd, min, max, digits) => round(min + (max - min) * rnd(), digits)

export function particles(className, count, seed, style) {
  const rnd = seededRandom(seed)
  return Array.from({ length: count }, (_, key) => h('i', { key, className, style: style(rnd) }))
}
