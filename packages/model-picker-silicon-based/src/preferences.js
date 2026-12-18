const key = 'dsh.silicon-based.model-picker.show-icons'
const listeners = new Set()
let snapshot = { showModelIcons: true }
let memoryOnly = false

function restore() {
  try {
    const showModelIcons = window.localStorage.getItem(key) !== 'false'
    if (showModelIcons !== snapshot.showModelIcons) snapshot = { showModelIcons }
    memoryOnly = false
  } catch {
    // Keep the last usable value if storage is inaccessible.
  }
}

function onStorage(event) {
  if (event.key !== key && event.key !== null) return
  const previous = snapshot
  restore()
  if (snapshot !== previous) for (const notify of listeners) notify()
}

export const pickerPreferences = {
  getSnapshot() {
    // A different window can change the preference while both panels are closed.
    if (!listeners.size && !memoryOnly) restore()
    return snapshot
  },
  subscribe(notify) {
    if (!listeners.size) {
      window.addEventListener('storage', onStorage)
      if (!memoryOnly) restore()
    }
    listeners.add(notify)
    return () => {
      listeners.delete(notify)
      if (!listeners.size) window.removeEventListener('storage', onStorage)
    }
  },
}

export function setShowModelIcons(showModelIcons) {
  if (showModelIcons === snapshot.showModelIcons) return
  snapshot = { showModelIcons }
  try {
    window.localStorage.setItem(key, String(showModelIcons))
    memoryOnly = false
  } catch {
    memoryOnly = true
  }
  for (const notify of listeners) notify()
}
