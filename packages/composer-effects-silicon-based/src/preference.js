import { holidayEffectFor, resolveEffect } from './effects/registry.js'

const storageKey = 'dsh.silicon-based.composer-effects.environment'
const listeners = new Set()

// Keep the current selection usable even when storage rejects writes.
let sessionEffect

// The Host config switch that enables date-driven holiday atmospheres.
let configForm
let formListening = false
let formUnsubscribe
let midnightTimer

export function readComposerEffect() {
  if (sessionEffect !== undefined) return sessionEffect
  try {
    return resolveEffect(window.localStorage?.getItem(storageKey))
  } catch {
    return resolveEffect()
  }
}

function holidayEnabled() {
  const snapshot = configForm?.getSnapshot?.()
  return !(snapshot?.status === 'ready' && snapshot.value?.holiday === false)
}

// Stable effect references: holiday selection overrides the stored choice,
// but only while the switch is on and today is a holiday date.
export function readActiveEffect() {
  if (holidayEnabled()) {
    const holiday = holidayEffectFor(new Date())
    if (holiday) return holiday
  }
  return readComposerEffect()
}

function notify() {
  for (const listener of Array.from(listeners)) listener()
}

function syncFormSubscription() {
  const active = listeners.size > 0 && typeof configForm?.subscribe === 'function'
  if (active === formListening) return
  formListening = active
  if (active) {
    formUnsubscribe = configForm.subscribe(notify)
  } else {
    if (typeof formUnsubscribe === 'function') formUnsubscribe()
    formUnsubscribe = undefined
  }
}

export function connectHolidayConfig(form) {
  configForm = form
  syncFormSubscription()
  notify()
  return () => {
    if (configForm !== form) return
    configForm = undefined
    syncFormSubscription()
    notify()
  }
}

function scheduleMidnight() {
  if (typeof setTimeout !== 'function') return
  if (typeof clearTimeout === 'function') clearTimeout(midnightTimer)
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnightTimer = setTimeout(() => {
    midnightTimer = undefined
    notify()
    if (listeners.size > 0) scheduleMidnight()
  }, Math.max(1000, next.getTime() - now.getTime() + 1000))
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
    syncFormSubscription()
    scheduleMidnight()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage)
      syncFormSubscription()
      if (typeof clearTimeout === 'function') clearTimeout(midnightTimer)
      midnightTimer = undefined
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
