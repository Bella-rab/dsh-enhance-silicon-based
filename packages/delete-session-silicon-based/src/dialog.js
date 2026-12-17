import React from 'react'
import { CloseIcon } from './icons.js'
import { NS } from './locale.js'
import { styles } from './styles.js'

const h = React.createElement

export function DeleteSessionDialog({ request, pending, t }) {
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
