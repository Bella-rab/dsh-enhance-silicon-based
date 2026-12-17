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
        body: 'This session’s local messages will be permanently deleted. No backup will be kept. This cannot be undone.',
        cancel: 'Cancel',
        confirm: 'Delete permanently',
        working: 'Deleting…',
        failed: 'Could not delete the session',
        errorRunning: 'This session is active. Stop its work first.',
        errorLocked: 'Session files are in use. Try again later.',
        errorActivity: 'Could not check session activity. Deletion stopped.',
        errorPath: 'Could not verify the session directory. Deletion stopped.',
        errorMissing: 'No stored messages were found for this session.',
        errorStorage: 'Session storage is unavailable.',
        errorDeleting: 'This session is already being deleted.',
        errorSwitch: 'Could not switch sessions. Open another session first.',
        unconfirmed: 'Deletion not confirmed',
        errorUnknown: 'Refresh the session list to check whether the messages were deleted.',
        deleted: 'Messages deleted',
        unsynced: 'The session list hasn’t updated yet.',
        refreshFailed: 'Messages deleted. The session list could not be refreshed.',
        cleanupPending: 'Some files could not be removed.',
        close: 'Close',
      },
      zh: {
        action: '删除会话',
        title: '删除这个会话？',
        body: '会话消息将从本地永久删除，不留备份，无法恢复。',
        cancel: '取消',
        confirm: '永久删除',
        working: '正在删除…',
        failed: '无法删除该会话',
        errorRunning: '会话仍有任务在运行，请先停止任务。',
        errorLocked: '会话文件被占用，请稍后再试。',
        errorActivity: '无法确认会话活动，已停止删除。',
        errorPath: '无法确认会话目录安全，已停止删除。',
        errorMissing: '未找到这个会话的本地记录。',
        errorStorage: '会话存储暂不可用。',
        errorDeleting: '这个会话正在删除中。',
        errorSwitch: '切换失败，请先打开另一个会话再删除。',
        unconfirmed: '无法确认删除结果',
        errorUnknown: '请刷新会话列表，核对消息是否已删除。',
        deleted: '消息已删除',
        unsynced: '会话列表暂未同步。',
        refreshFailed: '消息已删除，会话列表刷新失败。',
        cleanupPending: '部分文件未能清理。',
        close: '关闭',
      },
    }

    // Only display known local messages. Host errors may contain storage paths.
    const REFUSALS = new Map([
      ['session-running', 'errorRunning'],
      ['session-locked', 'errorLocked'],
      ['activity-unavailable', 'errorActivity'],
      ['unsafe-path', 'errorPath'],
      ['not-found', 'errorMissing'],
      ['no-storage', 'errorStorage'],
      ['delete-in-progress', 'errorDeleting'],
    ])

    // Adapt the host Modal and Button metrics without importing Client packages.
    const styles = {
      root: {
        position: 'fixed',
        inset: 0,
        pointerEvents: 'auto',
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
        maxHeight: '100%',
        padding: '0 0 24px',
        overflowY: 'auto',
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
      description: { margin: 0, fontSize: '14px', lineHeight: '22px', color: 'var(--dsw-alias-label-primary)' },
      body: { display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0, padding: '0 24px' },
      subject: { margin: 0, fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere', maxHeight: '60px', overflowY: 'auto' },
      error: { margin: 0, fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' },
      footer: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '0 24px' },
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
      danger: {
        boxShadow: 'none',
        background: 'var(--dsw-alias-state-error-primary)',
        color: 'var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-layer-2))',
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

    /** Keep the target and submission guard together, even if the overlay remounts. */
    function createPendingStore(removeSession) {
      let value = null
      const listeners = new Set()
      const set = (next) => {
        value = next
        for (const listener of listeners) listener()
      }
      return {
        get: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        request(next) { if (value === null) set(next) },
        dismiss(request) { if (value === request && !request.busy) set(null) },
        async confirm(request) {
          if (value !== request || request.busy || request.result) return
          set({ ...request, busy: true, error: null })
          const next = await removeSession(request.sessionId).catch(() => ({ error: 'failed' }))
          set(next ? { ...request, error: null, ...next } : null)
        },
      }
    }

    function DeleteSessionDialog({ request, pending, t }) {
      const { busy, error, result } = request
      const dialog = React.useRef(null)
      const cancel = React.useRef(null)
      const [hovering, setHovering] = React.useState(false)
      const dismiss = () => pending.dismiss(request)
      const title = t(result?.title ?? 'title')

      React.useLayoutEffect(() => {
        const element = dialog.current
        const previous = element.ownerDocument.activeElement
        return () => {
          if (previous?.isConnected && element.contains(element.ownerDocument.activeElement)) {
            previous.focus({ preventScroll: true })
          }
        }
      }, [])
      React.useLayoutEffect(() => {
        const target = busy ? dialog.current : cancel.current
        target.focus({ preventScroll: true })
      }, [busy, error, result])

      const onKeyDown = (event) => {
        if (event.defaultPrevented || event.nativeEvent?.isComposing || event.metaKey || event.altKey || event.ctrlKey) return
        if (event.key === 'Escape' && !event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) dismiss()
        } else if (event.key === 'Tab') {
          const controls = event.currentTarget.querySelectorAll('button:not(:disabled)')
          const first = controls[0] ?? dialog.current
          const last = controls[controls.length - 1] ?? dialog.current
          if (event.target === dialog.current || event.target === (event.shiftKey ? first : last)) {
            event.preventDefault()
            const next = event.shiftKey ? last : first
            next.focus()
          }
        }
      }

      return h(
        'div',
        { style: styles.root, role: 'presentation' },
        h('div', { style: styles.mask, 'aria-hidden': true, onMouseDown: event => event.preventDefault(), onClick: dismiss }),
        h(
          'div',
          {
            ref: dialog, style: styles.dialog, role: 'dialog', 'aria-modal': true, 'aria-label': title,
            'aria-describedby': `${NS}-description`, 'aria-busy': !!busy, tabIndex: -1, onKeyDown,
          },
          h(
            'div',
            { style: styles.content },
            h(
              'div',
              { style: styles.header },
              h('h2', { style: styles.title }, title),
              h('button', { type: 'button', style: styles.close, 'aria-label': t('close'), disabled: busy, onClick: dismiss }, h(CloseIcon)),
            ),
            h(
              'div',
              { style: styles.body, id: `${NS}-description` },
              h('p', { style: styles.subject, dir: 'auto' }, request.displayTitle || request.sessionId),
              h('p', { style: styles.description, role: result ? 'status' : undefined }, result?.text ?? t('body')),
              error ? h('p', { style: styles.error, role: 'alert' }, t(error)) : null,
            ),
          ),
          h(
            'div',
            { style: styles.footer },
            h('button', {
              ref: cancel,
              type: 'button',
              style: busy ? { ...styles.button, ...styles.buttonDisabled } : styles.button,
              disabled: busy,
              onClick: dismiss,
            }, t(result ? 'close' : 'cancel')),
            result ? null : h('button', {
              type: 'button',
              style: { ...styles.button, ...styles.danger, ...(busy ? styles.buttonDisabled : hovering && styles.dangerHover) },
              disabled: busy,
              onClick: () => pending.confirm(request),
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
        // A live session can stay listed in memory even after its log is gone.
        const removed = new Set()
        const shownHere = (row) => (row?.retainedBy?.mainView ?? 0) > 0

        /** Prefer recent conversations over blank drafts, within this workspace only. */
        const leaveMainView = async (sessionId, sessions) => {
          const ui = ctx.get('uiWorkspace')
          const workspaces = ctx.get('workspaces')?.list.getSnapshot()
          if (!ui || !workspaces || workspaces.phase === 'pending' || workspaces.state === 'error') return false
          const home = workspaces.items.find(item => item.sessionIds.includes(sessionId))
          const row = sessions.byId[sessionId]
          const members = new Set(home ? home.sessionIds : workspaces.items.flatMap(item => item.sessionIds))
          const archived = new Set(workspaces.archivedSessionIds)
          let successor
          for (const id of sessions.ids) {
            const candidate = sessions.byId[id]
            if (!candidate || id === sessionId || archived.has(id) || removed.has(id)) continue
            if (candidate.origin === 'subagent' || candidate.origin === 'side') continue
            if (home ? !members.has(id) : members.has(id) || candidate.cwd !== row.cwd) continue
            if (!successor || (successor.blank && !candidate.blank) ||
                (candidate.blank === successor.blank && candidate.updatedAt > successor.updatedAt)) successor = candidate
          }
          if (successor) {
            await ui.openSession(successor.id)
          } else if (home && !row.blank) {
            await ui.openWorkspace(home.workspaceId)
          } else {
            // openWorkspace can reuse the very blank being deleted. Request a distinct one.
            const id = await ctx.sessions.create(home ? { workspaceId: home.workspaceId } : { cwd: row.cwd })
            if (id === sessionId || !shownHere(ctx.sessions.list.getSnapshot().byId[sessionId])) return false
            await ui.openSession(id)
          }
          return true
        }

        // A slow list refresh must not hold the user in a disabled confirmation dialog.
        const refreshList = async (sessionId, unsynced) => {
          try {
            await ctx.sessions.refresh()
            if (!ctx.sessions.list.getSnapshot().byId[sessionId]) removed.delete(sessionId)
          } catch {
            if (!unsynced) ctx.contextMenus.notify(t('refreshFailed'))
          }
        }

        const unconfirmed = () => ({ result: { title: 'unconfirmed', text: t('errorUnknown') } })
        const removeSession = async (sessionId) => {
          const sessions = ctx.sessions.list.getSnapshot()
          const row = sessions.byId[sessionId]
          if (!row || !sessions.ids.includes(sessionId) || removed.has(sessionId)) return { error: 'errorMissing' }
          if (row.running) return { error: 'errorRunning' }
          if (shownHere(row)) {
            try {
              if (!await leaveMainView(sessionId, sessions)) return { error: 'errorSwitch' }
              // A superseded openWorkspace can resolve without changing the selection.
              const current = ctx.sessions.list.getSnapshot().byId[sessionId]
              if (!current || shownHere(current)) return { error: 'errorSwitch' }
              if (current.running) return { error: 'errorRunning' }
            } catch {
              return { error: 'errorSwitch' }
            }
          }
          let payload
          try {
            const response = await fetch(DELETE_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-dsh-delete-session': '1' },
              body: JSON.stringify({ sessionId }),
            })
            payload = await response.json()
            if (payload?.ok !== response.ok) return unconfirmed()
            if (!response.ok) return { error: REFUSALS.get(payload.code) ?? 'failed' }
          } catch {
            return unconfirmed()
          }

          // The delete is final. Refresh and cleanup problems must never offer a retry.
          removed.add(sessionId)
          const unsynced = payload.open === true && payload.archived === false
          void refreshList(sessionId, unsynced)
          const notices = []
          if (payload.cleanupPending === true) notices.push(t('cleanupPending'))
          if (unsynced) notices.push(t('unsynced'))
          return notices.length ? { result: { title: 'deleted', text: notices.join(' ') } } : null
        }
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
          resolve: (target) => removed.has(target.sessionId) ? [] : [{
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
