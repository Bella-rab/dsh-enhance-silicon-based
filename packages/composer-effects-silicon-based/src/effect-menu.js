import React from 'react'

const h = React.createElement

function icon(path) {
  return h('svg', {
    width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true,
    fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
  }, h('path', { d: path }))
}

export function EffectMenu({ label, hintId, items, selectedId, onSelect }) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef(null)
  const menu = React.useRef(null)
  const menuId = React.useId()
  const selected = items.find(item => item.id === selectedId)

  React.useLayoutEffect(() => {
    if (!open) return
    const popup = menu.current
    const doc = popup.ownerDocument
    // Keep the popup in the settings focus scope, above its scrolling container.
    const topLayer = popup.showPopover && doc.defaultView.CSS.supports('position-anchor: --sce-anchor')
    if (topLayer) {
      popup.setAttribute('popover', 'manual')
      popup.showPopover()
    }
    popup.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true })
    function dismiss(event) {
      if (!popup.contains(event.target) && !trigger.current.contains(event.target)) setOpen(false)
    }
    doc.addEventListener('pointerdown', dismiss, true)
    doc.addEventListener('focusin', dismiss, true)
    return () => {
      doc.removeEventListener('pointerdown', dismiss, true)
      doc.removeEventListener('focusin', dismiss, true)
      if (topLayer && popup.matches(':popover-open')) popup.hidePopover()
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return
    const { key } = event
    if (key === 'Escape' || key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      if (key === 'Tab' && !event.shiftKey) event.target.click()
      else close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    const rows = Array.from(event.currentTarget.children)
    const offset = key === 'ArrowDown' ? 1 : -1
    const index = (rows.indexOf(event.target) + offset + rows.length) % rows.length
    rows[key === 'Home' ? 0 : key === 'End' ? rows.length - 1 : index].focus()
  }

  return h('div', { className: 'sce-setting-control' },
    h('button', {
      ref: trigger, type: 'button', className: 'sce-select',
      'aria-label': `${label} ${selected.label}`, 'aria-describedby': hintId,
      'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? menuId : undefined,
      onClick: () => setOpen(!open),
      onKeyDown(event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
        }
      },
    }, selected.label, icon('M3.5 6 8 10.5 12.5 6')),
    open && h('div', { ref: menu, id: menuId, role: 'menu', 'aria-label': label, className: 'sce-menu', onKeyDown },
      items.map(({ id, label }) => h('button', {
        key: id, type: 'button', role: 'menuitemradio', tabIndex: -1, 'aria-checked': id === selectedId,
        onPointerMove(event) {
          if (event.pointerType === 'mouse') event.currentTarget.focus({ preventScroll: true })
        },
        onClick() { onSelect(id); close() },
      }, label, id === selectedId && icon('M3 8.5 6.5 12 13 4.5')))),
  )
}
