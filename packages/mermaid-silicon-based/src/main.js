import React from 'react'
import { Diagram, disposeDiagrams } from './diagram.js'
import { dictionaries } from './locale.js'
import { registerSettings } from './settings.js'

const name = 'mermaid-silicon-based'
const slot = 'conversation.chat.markdown.fence'

function MermaidFence(props) {
  if (props.streaming || !props.code.trim()) return props.children
  return React.createElement(Diagram, { ...props, key: props.code })
}

export default {
  name,
  inject: ['slots', 'locale'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(name, dictionaries))
    ctx.effect(() => disposeDiagrams)
    registerSettings(ctx, name)
    ctx.slots.inject(slot, () => ctx.slots.register({
      name: slot, id: name, key: 'mermaid', locale: name,
    }, MermaidFence))
  },
}
