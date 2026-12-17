/* [硅基]删除会话 — delete-session-silicon-based client half.
 *
 * Adds one red "delete session" row to the Session menu, below the built-in
 * Archive action, behind a confirmation dialog. The removal itself happens in
 * the Host half (./index.js): the browser cannot touch session files.
 *
 * The row goes through `ctx.contextMenus`, the same extension point the
 * shipped actions use; the dialog mounts in `shell.overlay`.
 */
window.__ModuleLoader__.load({
  id: 'delete-session-silicon-based',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'delete-session-silicon-based'
    // Document-relative form of the Host route registered in index.js.
    const DELETE_ROUTE = 'api/delete-session-silicon-based'

    const DICTIONARIES = {
      en: {
        action: 'Delete session',
        title: 'Delete this session?',
        body: 'Its messages are removed from disk. The interface cannot undo this.',
        cancel: 'Cancel',
        confirm: 'Delete',
        working: 'Deleting…',
        failed: 'Could not delete the session',
        errorRunning: 'This session is still running. Stop it, then delete it again.',
        errorLocked: 'Its files are still in use, so the system refused to remove them. Restart DeepSeek Harness, then delete it again.',
        close: 'Close',
      },
      zh: {
        action: '删除会话',
        title: '删除这个会话？',
        body: '它的消息记录会从磁盘移除，界面上无法撤销。',
        cancel: '取消',
        confirm: '删除',
        working: '正在删除…',
        failed: '无法删除该会话',
        errorRunning: '这个会话还在运行。先停止它，再删除。',
        errorLocked: '它的文件仍被占用，系统不允许删除。请重启 DeepSeek Harness 后再删除。',
        close: '关闭',
      },
    }

    /**
     * Refusal codes the Host answers with, mapped to this bundle's own words.
     * An unknown code keeps the Host's message, which is English only.
     */
    const REFUSALS = {
      'session-running': 'errorRunning',
      'session-locked': 'errorLocked',
    }

    // Copied from the host Modal (dsh-client-ui-primitives Modal.module.css) and
    // Button.module.css. A plugin may not import those packages, so the exact
    // markup, metrics and tokens are reproduced here instead.
    const styles = {
      root: {
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(24px, var(--dsh-frame-overlay-top, 24px)) 24px',
      },
      mask: {
        position: 'absolute',
        inset: 'var(--dsh-frame-chrome-top, 0px) 0 0',
        backdropFilter: 'var(--dsw-mask-blur)',
        background: 'var(--dsw-alias-bg-mask-1)',
      },
      dialog: {
        boxSizing: 'border-box',
        position: 'relative',
        zIndex: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        width: 'min(380px, 100%)',
        padding: '0 0 24px',
        overflow: 'hidden',
        border: 0,
        borderRadius: 'var(--dsw-radius-panel)',
        background: 'var(--dsw-alias-bg-layer-2)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
      },
      content: { display: 'flex', flexDirection: 'column', width: '100%' },
      header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '22px 24px 12px' },
      title: { margin: 0, fontSize: '16px', lineHeight: '24px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' },
      close: {
        flex: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '28px',
        height: '28px',
        padding: 0,
        border: 'none',
        borderRadius: 'var(--dsw-radius-sm)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
      },
      description: { margin: 0, padding: '0 24px', fontSize: '14px', lineHeight: '22px', fontWeight: 400, color: 'var(--dsw-alias-label-primary)' },
      body: { display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0, marginTop: '8px', padding: '0 24px' },
      subject: { margin: 0, fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      error: { margin: 0, fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' },
      footer: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '0 24px' },
      // Host Button, md size, outline variant.
      button: {
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        height: '36px',
        padding: '0 14px',
        border: '0.5px solid transparent',
        borderRadius: 'var(--dsw-radius-md)',
        background: 'transparent',
        boxShadow: 'inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3))',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '14px',
        lineHeight: '22px',
        cursor: 'pointer',
      },
      // Solid destructive confirm. The host has no danger-fill token, so the
      // error colour fills it and the primary foreground carries the label;
      // both are theme tokens, so dark mode adapts on its own.
      danger: {
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        height: '36px',
        padding: '0 14px',
        border: 'none',
        borderRadius: 'var(--dsw-radius-md)',
        background: 'var(--dsw-alias-state-error-primary)',
        color: 'var(--dsw-alias-label-primary-foreground)',
        fontSize: '14px',
        lineHeight: '22px',
        cursor: 'pointer',
      },
      // Hover/disabled states the inline style cannot express as a pseudo-class.
      dangerHover: { filter: 'brightness(0.92)' },
      buttonDisabled: { opacity: '0.4', cursor: 'not-allowed' },
    }

    /** One trash glyph for the menu row; drawn here so no Client package is imported. */
    function TrashIcon() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M2.75 4.25h10.5M6.25 4.25V3a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75v1.25M4 4.25l.55 8.4a.9.9 0 0 0 .9.85h5.1a.9.9 0 0 0 .9-.85l.55-8.4M6.6 6.8v4.4M9.4 6.8v4.4',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** Close glyph for the dialog header, matching the host's 14px close icon. */
    function CloseIcon() {
      return h(
        'svg',
        { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M4 4l8 8M12 4l-8 8',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        }),
      )
    }

    /** Tiny observable for the one pending deletion request. */
    function createPendingStore() {
      let value = null
      const listeners = new Set()
      const emit = () => { for (const listener of listeners) listener() }
      return {
        get: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        request(next) { value = next; emit() },
        settle() { value = null; emit() },
      }
    }

    /**
     * One confirmation dialog; in-flight and error state die with the request.
     * `onDelete` owns the whole removal (navigation included) and rejects with a
     * user-facing message, so the dialog only paints progress and that message.
     */
    function DeleteSessionDialog({ request, onSettle, onDelete, onDeleted, t }) {
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [hovering, setHovering] = React.useState(false)

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape' && !busy) onSettle() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [busy, onSettle])

      const confirm = () => {
        setBusy(true)
        setError(null)
        Promise.resolve()
          .then(() => onDelete(request.sessionId))
          .then(() => {
            setBusy(false)
            onSettle()
            onDeleted()
          })
          .catch((reason) => {
            setBusy(false)
            setError(`${t('failed')}: ${reason instanceof Error ? reason.message : String(reason)}`)
          })
      }

      return h(
        'div',
        { style: styles.root, role: 'presentation' },
        h('div', { style: styles.mask, 'aria-hidden': true, onClick: () => { if (!busy) onSettle() } }),
        h(
          'div',
          { style: styles.dialog, role: 'dialog', 'aria-modal': 'true', 'aria-label': t('title'), tabIndex: -1 },
          h(
            'div',
            { style: styles.content },
            h(
              'div',
              { style: styles.header },
              h('h2', { style: styles.title }, t('title')),
              h('button', { type: 'button', style: styles.close, 'aria-label': t('close'), disabled: busy, onClick: onSettle }, h(CloseIcon)),
            ),
            h('p', { style: styles.description }, t('body')),
            h(
              'div',
              { style: styles.body },
              request.displayTitle ? h('p', { style: styles.subject }, request.displayTitle) : null,
              error === null ? null : h('p', { style: styles.error, role: 'alert' }, error),
            ),
          ),
          h(
            'div',
            { style: styles.footer },
            h('button', {
              type: 'button',
              style: busy ? { ...styles.button, ...styles.buttonDisabled } : styles.button,
              disabled: busy,
              onClick: onSettle,
            }, t('cancel')),
            h('button', {
              type: 'button',
              style: busy
                ? { ...styles.danger, ...styles.buttonDisabled }
                : hovering ? { ...styles.danger, ...styles.dangerHover } : styles.danger,
              disabled: busy,
              onClick: confirm,
              onMouseEnter: () => setHovering(true),
              onMouseLeave: () => setHovering(false),
            }, busy ? t('working') : t('confirm')),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'sessions'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, DICTIONARIES),
          'delete-session-silicon-based: dictionaries',
        )
        const t = ctx.locale.bind(NS)
        const pending = createPendingStore()

        /** This window's Session list, or undefined while the Client still loads it. */
        const sessionState = () => {
          try {
            return ctx.get('sessions')?.list?.getSnapshot?.()
          } catch {
            return undefined
          }
        }

        /** Workspace registry snapshot; the delete flow needs it only to pick a successor. */
        const workspaceState = () => {
          try {
            return ctx.get('workspaces')?.list?.getSnapshot?.()
          } catch {
            return undefined
          }
        }

        /** Workspace owning one Session, when the registry knows it. */
        const workspaceOf = (workspaces, sessionId) =>
          workspaces?.items?.find(item => item.sessionIds.includes(sessionId))?.workspaceId

        /** Whether this window's main view shows the Session right now. */
        const shownHere = (row) => (row?.retainedBy?.mainView ?? 0) > 0

        /**
         * The Session to show after the deleted one: same Workspace first, then
         * a started Session over a blank draft, then the most recently used.
         * @param {string} sessionId - the Session about to disappear.
         * @returns {string | undefined} the next main-view Session, when one exists.
         */
        const successorOf = (sessionId) => {
          const sessions = sessionState()
          if (sessions === undefined) return undefined
          const workspaces = workspaceState()
          const archived = new Set(workspaces?.archivedSessionIds ?? [])
          const home = workspaceOf(workspaces, sessionId)
          const candidates = (sessions.ids ?? [])
            .filter(id => id !== sessionId && !archived.has(id))
            .map(id => ({ id, row: sessions.byId?.[id] }))
            // A subagent's own Session is not a conversation the main view should show.
            .filter(candidate => candidate.row !== undefined && candidate.row.origin !== 'subagent')
          if (candidates.length === 0) return undefined
          const rank = (candidate) => [
            workspaceOf(workspaces, candidate.id) === home ? 0 : 1,
            candidate.row.blank === true ? 1 : 0,
            -(candidate.row.updatedAt ?? 0),
          ]
          candidates.sort((left, right) => {
            const a = rank(left)
            const b = rank(right)
            for (let index = 0; index < a.length; index += 1) {
              if (a[index] !== b[index]) return a[index] - b[index]
            }
            return 0
          })
          return candidates[0].id
        }

        /**
         * Move the main view off the Session before its files disappear. DSH
         * keeps an opened Session live for the whole app run, so this is about
         * the interface, not about closing the Session; with no successor a
         * fresh Session in the same Workspace takes the view.
         * @param {string} sessionId - the Session about to disappear.
         */
        const leaveMainView = (sessionId) => {
          const workspace = ctx.get('uiWorkspace')
          if (workspace === undefined) return
          const successor = successorOf(sessionId)
          if (successor !== undefined) workspace.openSession(successor)
          else workspace.startSession()
        }

        /**
         * Remove one Session: refuse early on work in flight, switch away when
         * this window shows it, then post the removal to the Host.
         * @param {string} sessionId - the Session to delete.
         * @returns {Promise<object>} the Host's success payload.
         */
        const removeSession = async (sessionId) => {
          const row = sessionState()?.byId?.[sessionId]
          if (row?.running === true) throw new Error(t('errorRunning'))
          if (shownHere(row)) {
            try {
              leaveMainView(sessionId)
            } catch {
              // Deleting is what the user asked for; a failed switch must not block it.
            }
          }
          const response = await fetch(DELETE_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          })
          const payload = await response.json().catch(() => ({}))
          if (!response.ok || payload.ok !== true) {
            const refusal = REFUSALS[payload.code]
            throw new Error(refusal === undefined ? (payload.error || `HTTP ${response.status}`) : t(refusal))
          }
          return payload
        }

        ctx.slots.inject('contextMenu.icon', () =>
          ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}.trash` }, TrashIcon),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: `${NS}-delete-dialog`, order: 90 }, function DeleteOverlay() {
            const [request, setRequest] = React.useState(pending.get())
            React.useEffect(() => {
              setRequest(pending.get())
              return pending.subscribe(() => setRequest(pending.get()))
            }, [])
            if (request === null) return null
            return h(DeleteSessionDialog, {
              request,
              onSettle: pending.settle,
              onDelete: removeSession,
              // The Host removed files the Session list was built from, so ask
              // it for the list again; a failure here must not undo the delete.
              onDeleted: () => { void Promise.resolve(ctx.get('sessions')?.refresh?.()).catch(() => undefined) },
              t,
            })
          }),
        )

        ctx.effect(() => ctx.contextMenus.register({
          id: `${NS}.delete-session`,
          target: 'session',
          // The built-in Archive row uses order 600; this follows it.
          order: 700,
          observe: () => [ctx.locale],
          resolve: (target) => [{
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
  },
})
