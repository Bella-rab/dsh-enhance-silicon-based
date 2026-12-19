import React from 'react'
import icon from '../icon.svg'
import { SettingsPage } from './page.js'
import { dictionaries } from './locale.js'
import { createPanelRegistry } from './registry.js'
import { installAppearance } from './appearance.js'
import { createModelCatalog } from './model-catalog.js'

const name = 'config-silicon-based'
const h = React.createElement

function SettingsIcon({ size }) {
  return h('img', {
    src: icon, width: size, height: size, alt: '', draggable: false,
    style: { display: 'block', objectFit: 'contain' },
  })
}

export default {
  name,
  inject: ['slots', 'locale', 'configForms'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(name, dictionaries), `${name}: dictionaries`)
    const t = ctx.locale.bind(name)
    ctx.inject(['theme'], child => installAppearance(child, t))
    const tabs = createPanelRegistry()
    const sections = createPanelRegistry()
    // Optional at the call site so older config hosts still load without a
    // model catalogue. ctx.get bypasses the provider's property access guard.
    const modelCatalog = createModelCatalog(() => ctx.get('remote.models'))
    ctx.provide('siliconSettings', {
      register: tabs.register, // Existing plugins use this name for a standalone tab.
      registerTab: tabs.register,
      registerGeneralSection: sections.register,
      form: ctx.configForms.get(name),
    })
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: name, order: 30, label: () => t('title'), locale: name,
    }, props => h(SettingsPage, {
      tabs, sections, t: props.t, modelCatalog,
      useMediaQuery: props.useMediaQuery, useDocumentPortal: props.useDocumentPortal,
      useDocumentViewport: props.useDocumentViewport, useMobile: props.useMobile,
    })))
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
      name: 'settings.section.icon', id: name,
    }, SettingsIcon))
  },
}
