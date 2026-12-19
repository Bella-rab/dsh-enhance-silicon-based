import React from 'react'
import { dictionaries } from './locale.js'
import { PromptOptimizerButton } from './PromptOptimizerButton.js'
import { optimizerPreferences, setOptimizerModel } from './preferences.js'

const name = 'prompt-optimizer-silicon-based'
// The right-hand list precedes the model picker. Activity sits directly before Send.
const slot = 'conversation.input.activity'
const h = React.createElement

export default {
  name,
  inject: ['slots', 'locale', 'modelDirectories', 'sessions', 'conversation'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(name, dictionaries))
    ctx.inject(['siliconSettings'], child => {
      const t = ctx.locale.bind(name)
      child.effect(() => child.siliconSettings.registerGeneralSection({
        id: name, order: 50, title: () => t('settingTitle'),
        store: optimizerPreferences,
        rows: [{
          field: 'model', control: 'model',
          label: () => t('modelLabel'), hint: () => t('modelHint'),
          onChange: setOptimizerModel,
        }],
      }))
    })
    ctx.slots.inject(slot, () => ctx.slots.register({
      name: slot, locale: name, priority: 100, // Yield to native activities.
      inject: sessionId => {
        const directory = ctx.modelDirectories.directoryFor(sessionId)
        const input = ctx.conversation.input.for(ctx.sessions.scope(sessionId))
        return {
          modelDirectory: {
            getSnapshot: () => directory.store.getSnapshot(),
            load: () => directory.load(),
          },
          // rc.4 keeps atomic quotes outside InputState. The semantic snapshot
          // is available on its input shell, but optional on the public facade.
          readInput: (state = input.state.getSnapshot()) => ({
            ...state, quotes: state.quotes ?? input.draftSnapshot?.quotes,
          }),
          notify: (level, text) => input.notify(level, text),
        }
      },
    }, props => h(PromptOptimizerButton, { ...props, key: props.sessionId })))
  },
}
