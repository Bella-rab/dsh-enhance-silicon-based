/* [硅基]删除会话 — delete-session-silicon-based client half.
 *
 * Adds one red "delete session" row to the Session menu, below the built-in
 * Archive action, behind a confirmation dialog. The removal itself happens in
 * the Host half (../index.js): the browser cannot touch session files.
 *
 * The row goes through `ctx.contextMenus`, the same extension point the
 * shipped actions use; the dialog mounts in `shell.overlay`.
 */

import React from 'react'
import { createDeletionFlow } from './delete-session.js'
import { DeleteSessionDialog } from './dialog.js'
import { TrashIcon } from './icons.js'
import { DICTIONARIES, NS } from './locale.js'
import { createPendingStore } from './pending.js'

const h = React.createElement

export default {
  inject: ['slots', 'locale', 'contextMenus', 'sessions'],
  apply(ctx) {
    ctx.effect(
      () => ctx.locale.register(NS, DICTIONARIES),
      'delete-session-silicon-based: dictionaries',
    )
    const t = ctx.locale.bind(NS)
    const { removeSession, isRemoved } = createDeletionFlow(ctx, t)
    const pending = createPendingStore(removeSession)

    ctx.slots.inject('contextMenu.icon', () =>
      ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}.trash` }, TrashIcon),
    )

    ctx.slots.inject('shell.overlay', () =>
      ctx.slots.register({ name: 'shell.overlay', id: `${NS}-delete-dialog`, order: 90 }, function DeleteOverlay() {
        const request = React.useSyncExternalStore(pending.subscribe, pending.get)
        if (request === null) return null
        return h(DeleteSessionDialog, { request, pending, t })
      }),
    )

    ctx.effect(() => ctx.contextMenus.register({
      id: `${NS}.delete-session`,
      target: 'session',
      // The built-in Archive row uses order 600; this follows it.
      order: 700,
      observe: () => [ctx.locale],
      resolve: (target) => isRemoved(target.sessionId) ? [] : [{
        id: 'delete',
        label: t('action'),
        danger: true,
        separatorBefore: true,
        afterContent: true,
        icon: { key: `${NS}.trash` },
        failureLabel: t('failed'),
        run: () => {
          pending.request({ sessionId: target.sessionId, displayTitle: target.displayTitle })
        },
      }],
    }), 'delete-session-silicon-based: delete session menu')
  },
}
