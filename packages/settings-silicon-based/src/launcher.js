const slot = 'settings.launcher'

// Account access can arrive after the settings shell and can be withdrawn
// independently. Only decorate the stock, unopposed function launcher.
export function followAccountLauncher(slots, decorate) {
  let original, wrapper, remove
  function update() {
    const entries = slots.entries(slot).filter(entry => entry.component !== wrapper)
    const candidate = entries.length === 1 ? entries[0] : undefined
    const next = candidate?.locale === 'settings.account' && !candidate.children && !candidate.store && !candidate.select
      && (candidate.options.priority ?? 0) === 0 && typeof candidate.component === 'function'
      && typeof candidate.inject === 'function' ? candidate : undefined
    if (next === original) return
    remove?.()
    remove = wrapper = undefined
    original = next
    if (!next) return
    wrapper = decorate(next.component)
    remove = slots.register({ name: slot, priority: -1, locale: next.locale, inject: next.inject }, wrapper)
  }
  update()
  const stop = slots.subscribe(slot, update)
  return () => { stop(); remove?.() }
}

export function appearanceGroups({ theme, locale }, preference, t) {
  const themeText = locale.bind('settings.theme')
  const { active, locales } = locale.getLocale()
  return [
    {
      id: 'mode', label: t('mode'),
      choices: ['light', 'dark', 'system'].map(id => ({
        id: `silicon.theme.${id}`, label: themeText(`appearance.${id}`), icon: id,
        selected: id === preference, select: () => theme.setTheme(id),
      })),
    },
    {
      id: 'language', label: locale.bind('settings.locale')('language.title'),
      choices: locales.map(({ id, label }) => ({
        id: `silicon.locale.${id}`, label, selected: id === active,
        select: () => {
          if (locale.getLocale().locales.some(option => option.id === id)) locale.setLocale(id)
        },
      })),
    },
  ]
}

// The host pads its menu by 4px. Leave another 4px between the two cards.
export function placeChoices(row, width, height, viewportWidth, viewportHeight, inset) {
  const right = row.right + 8
  const top = Math.max(inset, Math.min(row.top, viewportHeight - height - 12))
  if (right + width <= viewportWidth - 12) return { top, left: right }
  // The account menu occupies the left side. Use a page instead of covering it.
  return null
}

// Stock AccountMenu treats *any* unknown id as sign-out. Never forward an
// appearance action (even a stale language-pack id) to its selection handler.
export function extendMenu({ items, onSelect }, appearance) {
  if (!Array.isArray(items) || typeof onSelect !== 'function' || items.some(item => item.id === appearance.id)) return
  const index = items.findIndex(item => item.id === 'settings')
  if (index < 0 || items[index + 1]?.id !== 'contact') return
  return {
    items: [...items.slice(0, index + 1), appearance, ...items.slice(index + 1)],
    onSelect(id) {
      if (items.some(item => item.id === id && !item.disabled && !item.type)) onSelect(id)
    },
  }
}
