import React from 'react'
import { ModelLogo } from './ModelLogo.js'
import { PickerCheckIcon } from './icons.js'
import { pickerPreferences } from './preferences.js'

const h = React.createElement

export function ModelList({
  visibleGroups, showHeadings, selectedIndex, activeIndex, highlight, highlightedRef,
  anchorName, rowsBusy, chooseModel, initialLoading, showEmpty, hasProviders, t,
}) {
  const { showModelIcons } = React.useSyncExternalStore(pickerPreferences.subscribe, pickerPreferences.getSnapshot)
  const rows = []
  let rowIndex = 0
  for (const group of visibleGroups) {
    if (showHeadings) rows.push(h('div', { key: `g:${group.id}`, role: 'presentation', className: 'lmp-group' }, group.displayName))
    for (const model of group.models) {
      const index = rowIndex++
      const selected = index === selectedIndex
      const label = `${group.displayName} · ${model.name}`
      rows.push(h(
        'button',
        {
          key: JSON.stringify([group.id, model.id]),
          id: `${anchorName}-row-${index}`,
          ref: index === activeIndex ? highlightedRef : null,
          type: 'button',
          role: 'option',
          tabIndex: -1,
          'aria-selected': selected,
          'aria-label': label,
          disabled: rowsBusy,
          title: model.id === model.name ? label : `${label} · ${model.id}`,
          className: 'lmp-row',
          'data-sel': selected ? '' : undefined,
          'data-highlight': index === activeIndex && (highlight !== null || !selected) ? '' : undefined,
          onMouseDown: event => event.preventDefault(),
          onClick: () => chooseModel(index),
        },
        showModelIcons && h(ModelLogo, { key: 'logo', model, group }),
        h('span', { className: 'lmp-name' }, model.name),
        selected ? h('span', { className: 'lmp-check' }, h(PickerCheckIcon)) : null,
      ))
    }
  }

  return h(
    'div',
    { className: 'lmp-list', id: `${anchorName}-models`, role: 'listbox', 'aria-label': t('title') },
    initialLoading ? h('div', { className: 'lmp-status', role: 'status' }, t('loading')) : null,
    showEmpty ? h('div', { className: 'lmp-status', role: 'status' }, t(hasProviders ? 'noResults' : 'empty')) : null,
    ...rows,
  )
}
