// Each registration lives as long as the contributing plugin's injection.
export function createPanelRegistry() {
  let panels = []
  const listeners = new Set()

  function publish(next) {
    panels = next
    for (const notify of listeners) notify()
  }

  return {
    getSnapshot: () => panels,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    register(options) {
      // Separate the lifetime of each mount, even when a plugin reuses its options.
      const panel = { ...options }
      if (typeof panel.id !== 'string' || !panel.id.trim()) throw new Error('Missing settings panel id')
      if (panels.some(item => item.id === panel.id)) throw new Error(`Duplicate settings panel: ${panel.id}`)
      publish([...panels, panel].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id)))
      return () => {
        if (panels.includes(panel)) publish(panels.filter(item => item !== panel))
      }
    },
  }
}
