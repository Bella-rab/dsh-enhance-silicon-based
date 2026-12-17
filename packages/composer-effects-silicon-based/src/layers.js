import React from 'react'
import { resolveEffect } from './effects/registry.js'
import { readComposerEffect, subscribeComposerEffect } from './preference.js'
import overlayCss from './overlay.css'
import skyCss from './sky.css'

const h = React.createElement

function useActiveEffect(useMediaQuery) {
  const selected = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
  return useMediaQuery('(prefers-reduced-motion: reduce)') ? resolveEffect('off') : selected
}

export function ComposerEffects({ useMediaQuery }) {
  const effect = useActiveEffect(useMediaQuery)
  const overlay = effect.overlay()
  const active = Boolean(overlay)
  const rootRef = React.useRef(null)

  // The overlay anchor has zero height. Measure the card before first paint
  // and keep particle travel in sync as typing and attachments resize it.
  React.useLayoutEffect(() => {
    if (!active) return
    const root = rootRef.current
    const card = root?.closest('[data-composer-card]') ?? root?.parentElement?.parentElement
    if (!card) return
    const setHeight = height => root.style.setProperty('--sce-h', `${height}px`)
    setHeight(card.offsetHeight)
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize?.[0]?.blockSize ?? card.offsetHeight))
    observer.observe(card, { box: 'border-box' })
    return () => observer.disconnect()
  }, [active])

  if (!active) return null
  return h(
    'div',
    { ref: rootRef, className: 'sce-root', 'data-sce-effect': effect.id, 'aria-hidden': 'true' },
    h('style', { key: 'sce-css' }, overlayCss + overlay.css),
    overlay.edge ?? false,
    h(
      'div',
      { className: 'sce-fx', 'data-sce-effect': effect.id, 'aria-hidden': 'true' },
      overlay.content,
    ),
  )
}

// A separate dock keeps the sky above the queue while the queue can still
// cover the card's edge. Its zero-height wrapper cancels the extra flex gap.
export function ComposerEffectsSky({ useMediaQuery }) {
  const sky = useActiveEffect(useMediaQuery).sky()
  if (!sky) return null
  return h(
    'div',
    { className: 'sce-sky-dock', 'aria-hidden': 'true' },
    h('style', { key: 'sce-sky-css' }, skyCss + sky.css),
    h('div', { key: 'sce-sky', className: 'sce-sky' }, sky.content),
  )
}
