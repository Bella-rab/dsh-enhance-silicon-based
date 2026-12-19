import React from 'react'
import { appearanceGroups, extendMenu, followAccountLauncher, placeChoices } from './launcher.js'
import { menuPreferences } from './preferences.js'
import styles from './appearance.css'

const h = React.createElement
const icons = {
  appearance: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1v12a6 6 0 0 1 0-12Z',
  light: 'M11.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1m8 8 1 1M3 13l1-1m8-8 1-1',
  dark: 'M14.5 9.2A6.7 6.7 0 0 1 6.8 1.5a6.7 6.7 0 1 0 7.7 7.7Z',
  system: 'M3 2h10q1.5 0 1.5 1.5v6Q14.5 11 13 11H3q-1.5 0-1.5-1.5v-6Q1.5 2 3 2ZM8 11v3m-3 0h6',
  check: 'M2.5 8.2 6 11.7 13.5 4',
  language: 'M15 8A7 7 0 1 1 1 8a7 7 0 0 1 14 0ZM1 8h14M8 1C4 4 4 12 8 15c4-3 4-11 0-14Z',
  next: 'm6 3 5 5-5 5',
  back: 'm10 3-5 5 5 5',
}

function icon(name) {
  const filled = name === 'appearance'
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': true,
    fill: filled ? 'currentColor' : 'none', fillRule: 'evenodd', stroke: filled ? 'none' : 'currentColor',
    strokeWidth: name === 'check' ? 1.6 : 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
  }, h('path', { d: icons[name] }))
}

function walk(event, rows) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  const { key } = event
  if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(key)) return
  const step = key === 'ArrowDown' ? 1 : -1
  const next = key === 'Home' ? 0 : key === 'End' ? rows.length - 1
    : (rows.indexOf(event.target) + step + rows.length) % rows.length
  event.preventDefault()
  event.stopPropagation()
  rows[next].focus()
  return true
}

function AppearanceGroups({ groups }) {
  const id = React.useId()
  const triggers = React.useRef([])
  const panel = React.useRef(null)
  const restore = React.useRef(null)
  const hoverTimer = React.useRef(null)
  const [open, setOpen] = React.useState(null)
  const group = groups[open?.index]

  function cancelHover() {
    clearTimeout(hoverTimer.current)
    hoverTimer.current = null
  }
  function hover(index) {
    cancelHover()
    if (open?.index === index) return
    if (!open) return setOpen({ index, enter: false })
    // Allow diagonal movement through a neighbouring row to the open panel.
    hoverTimer.current = setTimeout(() => {
      const trigger = triggers.current[index]
      if (panel.current?.contains(trigger.ownerDocument.activeElement)) trigger.focus()
      setOpen({ index, enter: false })
    }, 180)
  }

  function back() {
    cancelHover()
    restore.current = open.index
    setOpen(null)
  }

  React.useLayoutEffect(() => {
    if (!open) {
      if (restore.current !== null) triggers.current[restore.current]?.focus()
      restore.current = null
      return
    }
    const list = panel.current
    const trigger = triggers.current[open.index]
    const win = list.ownerDocument.defaultView
    let observer
    function position() {
      const row = trigger.getBoundingClientRect()
      const inset = parseFloat(win.getComputedStyle(list).getPropertyValue('--dsh-frame-overlay-top')) || 0
      const pos = placeChoices(row, list.offsetWidth, list.offsetHeight, win.innerWidth, win.innerHeight, Math.max(12, inset))
      if (pos) {
        list.style.left = `${pos.left}px`
        list.style.top = `${pos.top}px`
      } else setOpen(open.enter || list.contains(list.ownerDocument.activeElement) ? { ...open, page: true } : null)
    }
    if (!open.page) {
      if (!list.showPopover) {
        setOpen(open.enter ? { ...open, page: true } : null)
        return
      }
      list.showPopover()
      position()
      observer = new win.ResizeObserver(position)
      observer.observe(list)
      observer.observe(trigger)
      win.addEventListener('resize', position)
    }
    if (open.enter || open.page) {
      const selected = list.querySelector('[aria-checked="true"]') ?? list.querySelector('[role="menuitemradio"]')
      selected?.focus()
    }
    // DSH handles Escape on document capture. Return from this level first.
    function escape(event) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) back()
    }
    win.addEventListener('keydown', escape, true)
    return () => {
      cancelHover()
      win.removeEventListener('keydown', escape, true)
      win.removeEventListener('resize', position)
      observer?.disconnect()
      if (!open.page && list.isConnected) list.hidePopover()
    }
  }, [open])

  function navigate(event) {
    cancelHover()
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'ArrowLeft') back()
    else if (event.key === 'Tab' && !event.shiftKey) event.target.click()
    else return walk(event, [...panel.current.querySelectorAll('button')])
    event.preventDefault()
    event.stopPropagation()
  }

  return h('div', { className: 'sbc-appearance' },
    h('style', null, styles),
    !open?.page && groups.map(({ id: key, label }, index) => h('button', {
      key, type: 'button', role: 'menuitem', ref: node => { triggers.current[index] = node },
      'aria-haspopup': 'menu', 'aria-expanded': open?.index === index,
      'aria-controls': open?.index === index ? id : undefined,
      onPointerEnter(event) { if (event.pointerType === 'mouse') hover(index) },
      onKeyDown(event) {
        cancelHover()
        if (open && event.key === 'ArrowLeft') { event.preventDefault(); back() }
        else if (walk(event, triggers.current)) setOpen(null)
      },
      onClick() { cancelHover(); setOpen({ index, enter: true }) },
    }, icon(key === 'mode' ? 'appearance' : 'language'), h('span', null, label), icon('next'))),
    group && h('div', {
      key: `${group.id}-${!!open.page}`, ref: panel, role: 'menu', id, 'aria-label': group.label,
      className: 'sbc-choices', popover: open.page ? undefined : 'manual', onKeyDown: navigate,
      onPointerEnter: cancelHover,
    },
    open.page && h('button', { type: 'button', role: 'menuitem', onClick: back }, icon('back'), group.label),
    group.choices.map(choice => h('button', {
      key: choice.id, type: 'button', role: 'menuitemradio', 'aria-checked': choice.selected,
      onClick: choice.select,
    }, choice.icon && icon(choice.icon), h('span', null, choice.label), choice.selected && icon('check')))))
}

function appearanceMenu(ctx, t, preference, menu) {
  const appearance = {
    id: 'silicon.appearance', label: ctx.locale.bind('settings.theme')('appearance.title'), icon: icon('appearance'),
    // Stock submenu entries are leaf buttons. Use its presentation container
    // to host both triggers and the next level without nesting buttons.
    submenu: [{ type: 'label', id: 'groups', text: h(AppearanceGroups, {
      groups: appearanceGroups(ctx, preference, t),
    }) }],
  }
  return extendMenu(menu, appearance)
}

export function installAppearance(ctx, t) {
  const { slots } = ctx
  if (!slots.entries || !slots.subscribe) return
  let remove
  function sync() {
    const enabled = menuPreferences.getSnapshot().menu
    if (enabled && !remove) {
      remove = slots.inject('settings.launcher', () => followAccountLauncher(slots, useLauncher => {
        // DSH 0.3 has no account-row slot. Keep this adapter tied to one launcher
        // for its full hook lifetime. Preserve its anchor, dialogs and native Menu.
        return function AppearanceLauncher(props) {
          const preference = props.useTheme(snapshot => snapshot.preference)
          const root = useLauncher(props)
          const children = root?.props?.children
          if (!Array.isArray(children)) return root
          const menu = children.find(child => child?.props?.open && Array.isArray(child.props.items))
          if (!menu) return root
          const extra = appearanceMenu(ctx, t, preference, menu.props)
          if (!extra) return root
          return React.cloneElement(root, { children: children.map(child => child === menu ? React.cloneElement(menu, extra) : child) })
        }
      }))
    } else if (!enabled && remove) {
      remove()
      remove = undefined
    }
  }
  const unsubscribe = menuPreferences.subscribe(sync)
  sync()
  return () => {
    unsubscribe()
    remove?.()
  }
}
