import React from 'react'
import { effects } from './effects/registry.js'
import { readComposerEffect, subscribeComposerEffect, writeComposerEffect } from './preference.js'
import css from './setting.css'

const h = React.createElement

export function ComposerEffectsSetting({ t }) {
  const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
  return h(
    'div',
    { className: 'sce-setting' },
    h('style', { key: 'sce-setting-css' }, css),
    h(
      'div',
      { className: 'sce-setting-text' },
      h('div', { className: 'sce-setting-title' }, t('title')),
      h('p', { className: 'sce-setting-desc' }, t('description')),
    ),
    h(
      'div',
      { className: 'sce-setting-control' },
      h(
        'select',
        {
          className: 'sce-select',
          value: effect.id,
          'aria-label': t('label'),
          onChange: (event) => { writeComposerEffect(event.target.value) },
        },
        effects.map(({ id }) => h('option', { key: id, value: id }, t(`option.${id}`))),
      ),
    ),
  )
}
