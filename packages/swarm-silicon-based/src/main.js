import React from 'react'
import { NS, dictionaries } from './locale.js'
import { createBoardStore } from './store.js'
import { swarmPreferences, settingsStore, settingsRows } from './preferences.js'
import { SwarmPanel } from './board.js'
import { SwarmHeaderButton, SwarmStatusBar } from './header.js'
import css from './board.css'

const h = React.createElement
const TAB_KIND = 'swarm'
const SYNC_PATH = 'api/swarm-silicon-based'

export default {
  name: NS,
  inject: ['slots', 'locale', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(NS, dictionaries), `${NS}: dictionaries`)
    const t = ctx.locale.bind(NS)
    const boardStore = createBoardStore()

    ctx.effect(() => {
      if (typeof document === 'undefined') return () => {}
      const style = document.createElement('style')
      style.dataset.dshSwarm = 'styles'
      style.textContent = css
      document.head.appendChild(style)
      return () => { style.remove() }
    }, `${NS}: styles`)

    const syncPreferences = () => {
      if (typeof fetch !== 'function') return
      fetch(SYNC_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-swarm': '1' },
        body: JSON.stringify({ action: 'prefs', prefs: swarmPreferences.getSnapshot() }),
      }).catch(() => undefined)
    }
    ctx.effect(() => {
      syncPreferences()
      return swarmPreferences.subscribe(syncPreferences)
    }, `${NS}: preference sync`)

    ctx.inject(['siliconSettings'], child => {
      child.effect(() => child.siliconSettings.registerGeneralSection({
        id: NS, order: 60, title: () => t('settingsTitle'),
        store: settingsStore(swarmPreferences),
        rows: settingsRows(swarmPreferences, t),
      }), `${NS}: settings`)
    })

    const openBoard = () => ctx.sidebarRight.openTab(TAB_KIND)
    ctx.effect(() => ctx.sidebarRightTabs.register({
      id: NS, kind: TAB_KIND, title: () => t('panelTitle'),
    }), `${NS}: sidebar tab type`)

    ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
      name: 'sidebar.right.pane.tab', key: NS, locale: NS,
      inject: sessionId => {
        let modelCatalog = null
        try {
          const directories = typeof ctx.get === 'function' ? ctx.get('modelDirectories') : ctx.modelDirectories
          const directory = directories?.directoryFor?.(sessionId)
          if (directory?.store) {
            modelCatalog = {
              store: directory.store,
              load: () => Promise.resolve(directory.load?.()).catch(() => undefined),
            }
          }
        } catch { modelCatalog = null }
        return {
          store: boardStore.for(sessionId),
          openSession: id => ctx.uiWorkspace.openSession(id),
          modelCatalog,
        }
      },
    }, SwarmPanel))

    ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
      name: 'conversation.session.header.actions', id: NS, order: 30, locale: NS,
      inject: sessionId => ({ store: boardStore.for(sessionId), openBoard }),
    }, SwarmHeaderButton))

    ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
      name: 'conversation.composer.dock', id: NS, order: 20, locale: NS,
      inject: sessionId => ({ store: boardStore.for(sessionId), openBoard }),
    }, SwarmStatusBar))
  },
}
