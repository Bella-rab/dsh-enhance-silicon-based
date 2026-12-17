import { ComposerEffects, ComposerEffectsSky } from './layers.js'
import { dictionaries } from './locale.js'
import { ComposerEffectsSetting } from './setting.js'

const name = 'composer-effects-silicon-based'

export default {
  name,
  inject: ['slots', 'locale'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(name, dictionaries), `${name}: dictionaries`)
    ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
      name: 'conversation.input.overlay',
      id: name,
      order: -10, // Behind the built-in controls, including the slash menu (0).
      locale: name,
    }, ComposerEffects))
    ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
      name: 'conversation.input.dock',
      id: `${name}-sky`,
      order: 30, // After the queue dock (20).
      locale: name,
    }, ComposerEffectsSky))
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item',
      id: name,
      order: 12, // After Appearance (10) and Font size (11).
      locale: name,
    }, ComposerEffectsSetting))
  },
}
