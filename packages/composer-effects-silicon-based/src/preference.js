import { resolveEffect } from './effects/registry.js'

const storageKey = 'dsh.silicon-based.composer-effects.environment'
const listeners = new Set()

// Keep the current selection usable even when storage rejects writes.
let sessionEffect

export function readComposerEffect() {
  if (sessionEffect !== undefined) return sessionEffect
  try {
    return resolveEffect(window.localStorage?.getItem(storageKey))
  } catch {
    return resolveEffect()
  }
}

function notify() {
  for (const listener of Array.from(listeners)) listener()
}

export function readActiveEffect() {
  return readComposerEffect()
}

function onStorage(event) {
  if (event.key !== null && event.key !== storageKey) return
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
