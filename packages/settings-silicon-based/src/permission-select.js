import React from 'react'
import css from './permission.css'
import { autoReviewPreferences } from './auto-review-preferences.js'
import {
  AUTO_REVIEW_PRESET, FULL_ACCESS_PRESET, needsPermissionConfirmation,
} from './permission-logic.js'

const h = React.createElement

const PRESET_LABEL_KEYS = new Map([
  ['read-only', 'preset.readOnly'],
  ['workspace-write', 'preset.workspaceWrite'],
  [FULL_ACCESS_PRESET, 'preset.fullAccess'],
])

const DEFAULT_PRESET_LABELS = {
  'preset.readOnly': 'Read Only',
  'preset.workspaceWrite': 'Workspace Write',
  'preset.fullAccess': 'Full access',
}

const ICON_PATHS = {
  'read-only': [
    { d: 'M5.08545 8.13775L7.18455 10.2368C7.26636 10.3187 7.4003 10.3142 7.47649 10.2271L11.5148 5.61194' },
    { d: 'M6.59624 2.14853C7.50155 1.80917 8.49914 1.80919 9.40444 2.14859L14 4V7.11961C14 11.6089 10.5565 13.5975 8.00035 14.5779C5.44423 13.5975 2 11.6089 2 7.11961V4L6.59624 2.14853Z', strokeLinejoin: 'round' },
  ],
  'workspace-write': [
    { d: 'M14 6.68994V4L9.40444 2.14859C8.49914 1.80919 7.50155 1.80917 6.59624 2.14853L2 4V7.11961C2 11.6089 5.44423 13.5975 8.00035 14.5779C8.404 14.4231 8.8303 14.2432 9.264 14.035', strokeLinejoin: 'round' },
    { d: 'M5.5 6.5H10.5M5.5 10H8.5' },
    { d: 'M10.37865 13.47795L14.23015 8.23882M12.5 13H15.5' },
  ],
  [FULL_ACCESS_PRESET]: [
    { d: 'M6.59624 2.14853C7.50155 1.80917 8.49914 1.80919 9.40444 2.14859L14 4V7.11961C14 11.6089 10.5565 13.5975 8.00035 14.5779C5.44423 13.5975 2 11.6089 2 7.11961V4L6.59624 2.14853Z', strokeLinejoin: 'round' },
    { d: 'M8 4.5V10' },
    { d: 'M8 11V12' },
  ],
  [AUTO_REVIEW_PRESET]: [
    { d: 'M6.59624 2.14853C7.50155 1.80917 8.49914 1.80919 9.40444 2.14859L14 4V7.11961C14 11.6089 10.5565 13.5975 8.00035 14.5779C5.44423 13.5975 2 11.6089 2 7.11961V4L6.59624 2.14853Z', strokeLinejoin: 'round' },
    { d: 'M5.75 10.15L8 4.95L10.25 10.15M6.5 8.5H9.5', strokeLinecap: 'round', strokeLinejoin: 'round' },
  ],
}

function PermissionIcon({ value, size = 14, strokeWidth = 1 }) {
  const paths = ICON_PATHS[value]
  if (paths === undefined) return null
  return h('svg', {
    viewBox: '0 0 16 16', width: size, height: size, fill: 'none', 'aria-hidden': 'true',
    strokeWidth, xmlns: 'http://www.w3.org/2000/svg',
  }, paths.map((path, index) => h('path', {
    key: index, vectorEffect: 'non-scaling-stroke', stroke: 'currentColor', ...path,
  })))
}

function ChevronIcon() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: 'M4 6.25L8 10.25L12 6.25', stroke: 'currentColor', strokeWidth: 1,
      strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke',
    }))
}

function CheckIcon() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: 'M3.5 8.5L6.5 11.25L12.5 4.75', stroke: 'currentColor', strokeWidth: 1,
      strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke',
    }))
}

function CloseIcon() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: 'M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5', stroke: 'currentColor', strokeWidth: 1,
      strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke',
    }))
}

function WarningIcon() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: 'M8 2.1L14.5 13.5H1.5L8 2.1Z', stroke: 'currentColor', strokeWidth: 1,
      strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke',
    }),
    h('path', {
      d: 'M8 6V9.2M8 11.4V11.7', stroke: 'currentColor', strokeWidth: 1,
      strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke',
    }))
}

function displayPresetName(name) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) return name
  return name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

function displayPermissionPreset(value, name, t) {
  const key = PRESET_LABEL_KEYS.get(value)
  if (key !== undefined && (name === value || name === DEFAULT_PRESET_LABELS[key])) {
    return t?.(key) ?? DEFAULT_PRESET_LABELS[key]
  }
  return displayPresetName(name)
}

function permissionLabel(value, name, t) {
  if (value === AUTO_REVIEW_PRESET) return t('auto.label')
  return displayPermissionPreset(value, name, key => t(key))
}

function optionDescription(option, t) {
  return option.value === AUTO_REVIEW_PRESET ? t('auto.description') : option.description
}

/**
 * Risk acknowledgement rendered in a body portal. It deliberately keeps the
 * built-in warning dialog's layout and modal behavior, including initial focus
 * on the checkbox, Tab containment, Escape/cancel, and return focus.
 */
function RiskConfirmation({
  title, description, acknowledgeLabel, cancelLabel, closeLabel, confirmLabel,
  acknowledged, disabled = false, onAcknowledgedChange, onCancel, onConfirm,
  returnFocus, Portal,
}) {
  const dialogRef = React.useRef(null)
  const descriptionId = React.useId() + '-description'

  React.useEffect(() => {
    const previous = typeof document === 'undefined' ? null : document.activeElement
    const dialog = dialogRef.current
    const initial = dialog?.querySelector?.('[data-sbc-perm-autofocus]') ?? dialog
    initial?.focus?.()

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCancel()
        return
      }
      if (event.key !== 'Tab' || dialog === null) return
      const focusable = Array.from(
        dialog.querySelectorAll?.('button:not([disabled]), input:not([disabled])') ?? [],
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (previous !== null && previous !== undefined && previous.isConnected !== false
        && typeof previous.focus === 'function') {
        previous.focus()
      } else {
        returnFocus?.()
      }
    }
  }, [onCancel, returnFocus])

  return h(Portal, null,
    h('div', { className: 'sbc-perm-modal-root', role: 'presentation' },
      h('div', { className: 'sbc-perm-mask', 'aria-hidden': 'true', onClick: onCancel }),
      h('div', {
        ref: dialogRef,
        className: 'sbc-perm-dialog',
        tabIndex: -1,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        'aria-describedby': descriptionId,
      },
      h('div', { className: 'sbc-perm-dialog-content' },
        h('div', { className: 'sbc-perm-dialog-header' },
          h('h2', { className: 'sbc-perm-dialog-title' },
            h('span', { className: 'sbc-perm-dialog-warning' }, h(WarningIcon)),
            title),
          h('button', {
            type: 'button', className: 'sbc-perm-dialog-close', 'aria-label': closeLabel,
            onClick: onCancel,
          }, h(CloseIcon))),
        h('p', { id: descriptionId, className: 'sbc-perm-dialog-description' }, description),
        h('div', { className: 'sbc-perm-dialog-body' },
          h('label', { className: 'sbc-perm-checkbox' },
            h('input', {
              type: 'checkbox', checked: acknowledged, disabled,
              'data-sbc-perm-autofocus': '',
              onChange: event => onAcknowledgedChange(event.currentTarget.checked),
            }),
            h('span', { className: 'sbc-perm-checkbox-mark', 'aria-hidden': 'true' }, h(CheckIcon)),
            h('span', null, acknowledgeLabel)))),
      h('div', { className: 'sbc-perm-dialog-footer' },
        h('button', {
          type: 'button', className: 'sbc-perm-button sbc-perm-button-outline',
          onClick: onCancel,
        }, cancelLabel),
        h('button', {
          type: 'button', className: 'sbc-perm-button sbc-perm-button-primary',
          disabled: disabled || !acknowledged, onClick: onConfirm,
        }, confirmLabel)))))
}

/**
 * Replacement for the shipped `conversation.input.permission` single slot.
 *
 * It follows the shipped picker's catalog, optimistic pick, busy state and
 * risk gates, but consults the Silicon-based preference before opening the
 * Auto review risk gate. Full access still always requires an acknowledgement.
 */
export function PermissionSelect({
  locked, select, usePermissionCatalog, useProjection, useDocumentPortal, t,
}) {
  const selection = useProjection('permissions')
  const catalog = usePermissionCatalog(state => state.value)
  const preferences = React.useSyncExternalStore(
    autoReviewPreferences.subscribe, autoReviewPreferences.getSnapshot)
  const skipAutoReviewConfirmation = preferences.skipAutoReviewConfirmation
  const Portal = useDocumentPortal()
  const id = React.useId()
  const menuId = id + '-menu'
  const anchorName = '--sbc-perm-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '-')
  const itemRefs = React.useRef([])
  const triggerRef = React.useRef(null)
  const rootRef = React.useRef(null)
  const menuRef = React.useRef(null)
  const [pick, setPick] = React.useState(null)
  const [open, setOpen] = React.useState(false)
  const [confirmation, setConfirmation] = React.useState(null)
  const [acknowledged, setAcknowledged] = React.useState(false)

  React.useEffect(() => {
    if (!locked && selection !== undefined && catalog !== null
      && (confirmation === null || catalog.options.some(option => option.value === confirmation))) return
    setOpen(false)
    setAcknowledged(false)
    setConfirmation(null)
  }, [catalog, confirmation, locked, selection])

  React.useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      const target = event.target
      if (rootRef.current?.contains?.(target) || menuRef.current?.contains?.(target)) return
      setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus?.()
    }
    const onWindowBlur = () => { setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [open])

  React.useEffect(() => {
    if (!open) return
    const items = itemRefs.current.filter(Boolean)
    if (items.length === 0) return
    const index = catalog?.options.findIndex(option => option.value === (
      pick !== null && catalog.options.some(item => item.value === pick)
        ? pick : selection?.currentValue
    )) ?? -1
    items[index >= 0 ? index : 0]?.focus?.()
  }, [open])

  const submit = React.useCallback((preset) => {
    setPick(preset)
    void select(preset)
      .catch(() => false)
      .then(() => { setPick(null) })
  }, [select])

  const closeConfirmation = React.useCallback(() => {
    setAcknowledged(false)
    setConfirmation(null)
  }, [])

  const returnFocus = React.useCallback(() => {
    triggerRef.current?.focus?.()
  }, [])

  const closeMenu = React.useCallback(() => { setOpen(false) }, [])

  const choose = React.useCallback((preset) => {
    if (selection === undefined) return
    setOpen(false)
    triggerRef.current?.focus?.()
    if (preset === selection.currentValue) return
    if (needsPermissionConfirmation(preset, skipAutoReviewConfirmation)) {
      setAcknowledged(false)
      setConfirmation(preset)
      return
    }
    submit(preset)
  }, [selection, skipAutoReviewConfirmation, submit])

  const confirmationPreset = confirmation === AUTO_REVIEW_PRESET
    ? AUTO_REVIEW_PRESET
    : FULL_ACCESS_PRESET
  const confirmSelection = React.useCallback(() => {
    closeConfirmation()
    submit(confirmationPreset)
  }, [closeConfirmation, confirmationPreset, submit])

  if (selection === undefined || catalog === null) return null

  const currentValue = pick !== null && catalog.options.some(option => option.value === pick)
    ? pick : selection.currentValue
  const current = catalog.options.find(option => option.value === currentValue)
  const currentLabel = current === undefined
    ? permissionLabel(currentValue, currentValue, t)
    : permissionLabel(current.value, current.name, t)
  const busy = pick !== null || confirmation !== null

  const onMenuKeyDown = (event) => {
    const items = itemRefs.current.filter(Boolean)
    const index = items.indexOf(event.target)
    if (index < 0 || items.length === 0) return
    let next
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % items.length; break
      case 'ArrowUp': next = (index + items.length - 1) % items.length; break
      case 'Home': next = 0; break
      case 'End': next = items.length - 1; break
      default: return
    }
    event.preventDefault()
    items[next]?.focus?.()
  }

  const items = catalog.options.map((option, index) => {
    const icon = h(PermissionIcon, { value: option.value })
    const label = permissionLabel(option.value, option.name, t)
    const badge = option.value === AUTO_REVIEW_PRESET ? t('auto.badge') : undefined
    const checked = option.value === currentValue
    return h('button', {
      key: option.value,
      ref: node => { itemRefs.current[index] = node },
      type: 'button',
      role: 'menuitemradio',
      'aria-checked': checked,
      className: 'sbc-perm-item',
      title: optionDescription(option, t),
      onClick: () => { choose(option.value) },
    },
    h('span', { className: 'sbc-perm-item-icon', 'aria-hidden': 'true' }, icon),
    h('span', { className: 'sbc-perm-item-label' },
      h('span', { className: 'sbc-perm-item-text' }, label),
      badge === undefined ? null : h('span', { className: 'sbc-perm-badge' }, badge)),
    h('span', {
      className: 'sbc-perm-check', 'aria-hidden': 'true',
      'data-checked': checked ? '' : undefined,
    }, h(CheckIcon)))
  })

  const trigger = h('button', {
    ref: triggerRef,
    type: 'button',
    className: 'sbc-perm-trigger',
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    'aria-label': t('mode', { name: currentLabel }),
    title: current === undefined ? undefined : optionDescription(current, t),
    disabled: locked || busy,
    style: { '--sbc-perm-anchor': anchorName },
    onClick: () => { setOpen(value => !value) },
    onKeyDown: (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      setOpen(true)
    },
  },
  h('span', { className: 'sbc-perm-trigger-icon', 'aria-hidden': 'true' },
    h(PermissionIcon, { value: currentValue, size: 16, strokeWidth: 1.3 })),
  h('span', { className: 'sbc-perm-trigger-label' }, currentLabel),
  h('span', {
    className: 'sbc-perm-chevron' + (open ? ' sbc-perm-chevron-open' : ''), 'aria-hidden': 'true',
  }, h(ChevronIcon)))

  const menu = open && h(Portal, null,
    h('div', {
      ref: menuRef,
      id: menuId,
      className: 'sbc-perm-menu',
      role: 'menu',
      'aria-label': t('mode', { name: currentLabel }),
      style: { '--sbc-perm-anchor': anchorName },
      onKeyDown: onMenuKeyDown,
      onBlur: (event) => {
        const next = event.relatedTarget
        if (next && (rootRef.current?.contains?.(next) || menuRef.current?.contains?.(next))) return
        setOpen(false)
      },
    }, items))

  const confirmationAuto = confirmation === AUTO_REVIEW_PRESET
  const confirmationTitle = confirmationAuto ? t('auto.confirm.title') : t('confirm.title')
  const confirmationDescription = confirmationAuto ? t('auto.confirm.description') : t('confirm.description')
  const confirmationAcknowledge = confirmationAuto ? t('auto.confirm.acknowledge') : t('confirm.acknowledge')
  const confirmationEnable = confirmationAuto ? t('auto.confirm.enable') : t('confirm.enable')

  return h(React.Fragment, null,
    h('style', null, css),
    h('div', { ref: rootRef, className: 'sbc-perm-root' },
      trigger,
      menu,
      confirmation !== null && h(RiskConfirmation, {
        title: confirmationTitle,
        description: confirmationDescription,
        acknowledgeLabel: confirmationAcknowledge,
        cancelLabel: t('confirm.cancel'),
        closeLabel: t('close'),
        confirmLabel: confirmationEnable,
        acknowledged,
        disabled: locked,
        onAcknowledgedChange: setAcknowledged,
        onCancel: closeConfirmation,
        onConfirm: confirmSelection,
        returnFocus,
        Portal,
      })))
}
