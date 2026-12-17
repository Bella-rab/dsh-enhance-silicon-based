import { resolveEffect } from './effects/registry.js'

const storageKey = 'dsh.silicon-based.composer-effects.environment'
const legacyKey = 'dsh.silicon-based.composer-effects.effect'
const listeners = new Set()

// Keep the current selection usable even when storage rejects writes.
let sessionEffect

export function readComposerEffect() {
  if (sessionEffect !== undefined) return sessionEffect
  try {
    const selected = window.localStorage?.getItem(storageKey)
    if (selected != null) return resolveEffect(selected)
    const snapshot = settings?.getSnapshot()
    if (snapshot?.status === 'ready' && snapshot.value.seasonal === false) return resolveEffect('off')
    return resolveEffect(window.localStorage?.getItem(legacyKey))
  } catch {
    return resolveEffect()
  }
}

function notify() {
  for (const listener of Array.from(listeners)) listener()
}

// Read the old seasonal flag only for users without an environment selection.
let settings

export function connectSettings(form) {
  settings = form
  const unsubscribe = form.subscribe(notify)
  notify()
  return () => {
    unsubscribe()
    settings = undefined
    notify()
  }
}

export function readActiveEffect() {
  if (settings?.getSnapshot().status === 'loading') return resolveEffect('off')
  return readComposerEffect()
}

function onStorage(event) {
  if (event.key !== null && event.key !== storageKey && event.key !== legacyKey) return
  sessionEffect = undefined
  notify()
}

export function subscribeComposerEffect(listener) {
  listeners.add(listener)
  if (listeners.size === 1) {
    window.addEventListener('storage', onStorage)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage)
    }
  }
}

export function writeComposerEffect(value) {
  const next = resolveEffect(value)
  try {
    window.localStorage.setItem(storageKey, next.id)
    sessionEffect = undefined
  } catch {
    sessionEffect = next
  }
  notify()
}
