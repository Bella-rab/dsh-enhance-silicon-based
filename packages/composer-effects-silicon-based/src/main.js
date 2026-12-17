import React from 'react'
import { ComposerEffects, ComposerEffectsSky } from './layers.js'
import { dictionaries } from './locale.js'
import { connectSettings } from './preference.js'
import { ComposerEffectsSetting } from './setting.js'

const name = 'composer-effects-silicon-based'

export default {
  name,
  inject: ['slots', 'locale'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(name, dictionaries), `${name}: dictionaries`)
    ctx.inject(['siliconSettings'], child => {
      const t = ctx.locale.bind(name)
      const { form, registerGeneralSection } = child.siliconSettings
      child.effect(() => registerGeneralSection({
        id: name, order: 10, title: () => t('title'), form,
        switches: [{ field: 'holiday', label: () => t('holiday') }],
        Content: ({ useMediaQuery }) => React.createElement(ComposerEffectsSetting, { t, useMediaQuery }),
      }))
      child.effect(() => connectSettings(form))
    })
    ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
      name: 'conversation.input.overlay',
      id: name,
      order: -10, // Behind the built-in controls, including the slash menu (0).
      locale: name,
    }, ComposerEffects))
    ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
      name: 'conversation.input.dock',
      id: `${name}-sky`,
      order: 15, // Keep the falling layer above the queue (20), clear of its controls.
      locale: name,
    }, ComposerEffectsSky))
  },
}
