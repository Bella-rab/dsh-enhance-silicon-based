import React from 'react'
import { effects } from './effects/registry.js'
import { EffectMenu } from './effect-menu.js'
import { readComposerEffect, subscribeComposerEffect, writeComposerEffect } from './preference.js'
import css from './setting.css'

const h = React.createElement

export function ComposerEffectsSetting({ t, useMediaQuery }) {
  const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const hintId = React.useId()
  return h(
    'div',
    { className: 'sce-setting' },
    h('style', { key: 'sce-setting-css' }, css),
    h(
      'div',
      { className: 'sce-setting-text' },
      h('div', { className: 'sce-setting-title' }, t('label')),
      h('p', { id: hintId, className: 'sce-setting-desc', role: 'status' },
        t(reduced ? 'reduced' : 'description')),
    ),
    h(EffectMenu, {
      label: t('label'), hintId, selectedId: effect.id,
      items: effects.map(({ id }) => ({ id, label: t(`option.${id}`) })),
      onSelect: writeComposerEffect,
    }),
  )
}
