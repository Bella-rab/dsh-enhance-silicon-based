import React from 'react'
import css from './page.css'

const h = React.createElement

function navigateTabs(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const buttons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'))
  const index = buttons.indexOf(event.target)
  if (index < 0) return
  let next
  switch (event.key) {
    case 'ArrowRight': next = (index + 1) % buttons.length; break
    case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break
    case 'Home': next = 0; break
    case 'End': next = buttons.length - 1; break
    default: return
  }
  event.preventDefault()
  buttons[next].focus()
  buttons[next].click()
}

export function SettingsPage({ tabs, sections, t, useMediaQuery }) {
  const plugins = React.useSyncExternalStore(tabs.subscribe, tabs.getSnapshot)
  const groups = React.useSyncExternalStore(sections.subscribe, sections.getSnapshot)
  const [selected, select] = React.useState(null)
  const [pending, setPending] = React.useState(() => new Map())
  const [failed, setFailed] = React.useState([])
  // General is permanent and has no plugin id to collide with.
  const items = [null, ...plugins]
  const current = plugins.includes(selected) ? selected : null
  const id = React.useId()

  async function toggle(panel, field, next) {
    const { form } = panel
    if (pending.has(form)) return
    setPending(previous => new Map(previous).set(form, { panel, field }))
    setFailed(previous => previous.filter(item => item !== panel))
    let saved = false
    try {
      saved = await form.set(field, next)
    } catch {
      // Rejections and refused writes use the same localized feedback.
    } finally {
      if (!saved) setFailed(previous => [...previous, panel])
      setPending(previous => {
        const remaining = new Map(previous)
        remaining.delete(form)
        return remaining
      })
    }
  }

  function renderPanel(panel) {
    if (!panel.Content && !panel.switches?.length) return h('p', { className: 'sbc-empty' }, t('noOptions'))
    return h('div', { className: 'sbc-card' },
      Boolean(panel.switches?.length) && h(SwitchPanel, { panel, t, pending: pending.get(panel.form), toggle }),
      panel.Content && h(panel.Content, { useMediaQuery }))
  }

  function renderGeneral() {
    if (!groups.length) return h('p', { className: 'sbc-empty', role: 'status' }, t('empty'))
    return groups.map((group, index) => h('section', {
      key: group.id, className: 'sbc-section', 'aria-labelledby': `${id}-group-${index}`,
    }, h('h3', { id: `${id}-group-${index}` }, group.title()), renderPanel(group)))
  }

  return h('section', { className: 'sbc-page' },
    h('style', null, css),
    h('h2', null, t('title')),
    h('div', { className: 'sbc-plugins', role: 'tablist', 'aria-label': t('plugins'), onKeyDown: navigateTabs },
      items.map((item, index) => h('button', {
        key: item?.id ?? '', type: 'button', role: 'tab', id: `${id}-tab-${index}`,
        'aria-selected': item === current, tabIndex: item === current ? 0 : -1,
        'aria-controls': `${id}-panel-${index}`, onClick: () => select(item),
      }, item ? item.title() : t('general')))),
    items.map((item, index) => h('section', {
      key: item?.id ?? '', id: `${id}-panel-${index}`, role: 'tabpanel',
      'aria-labelledby': `${id}-tab-${index}`, hidden: item !== current, tabIndex: 0,
    }, item === current && (item ? renderPanel(item) : renderGeneral()))),
    failed.map(panel => {
      const group = groups.includes(panel)
      if (!group && !plugins.includes(panel)) return null
      return h('p', { key: `${group ? 'group' : 'tab'}-${panel.id}`, role: 'alert' }, panel.title(), ' · ', t('failed'))
    }),
  )
}

function SwitchPanel({ panel, t, pending, toggle }) {
  const { form, switches } = panel
  const subscribe = React.useCallback(listener => form.subscribe(listener), [form])
  const { status, writable, value } = React.useSyncExternalStore(subscribe, () => form.getSnapshot())
  const id = React.useId()

  return h(React.Fragment, null,
    status !== 'ready' ? h('p', { role: 'status' }, t(status)) :
      switches.map(({ field, label, hint }) =>
        h('div', { key: field, className: 'sbc-row' },
          h('span', null, label(), hint && h('small', { id: `${id}-${field}` }, hint())),
          h('button', {
            className: 'sbc-switch', type: 'button', role: 'switch',
            'aria-label': label(), 'aria-describedby': hint ? `${id}-${field}` : undefined,
            'aria-checked': value[field], 'aria-busy': pending?.panel === panel && pending.field === field,
            disabled: !writable || Boolean(pending), onClick: () => toggle(panel, field, !value[field]),
          }))),
    status === 'ready' && !writable && h('p', { role: 'status' }, t('readonly')),
  )
}
