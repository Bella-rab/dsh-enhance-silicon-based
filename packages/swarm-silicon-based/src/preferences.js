export const STORAGE_KEY = 'dsh.silicon-based.swarm.preferences'

export const DEFAULT_PREFERENCES = Object.freeze({
  maxWorkers: 4,
  isolateWorktrees: true,
  stallTimeoutMs: 120000,
  verifierModel: null,
})

export const MAX_WORKERS_OPTIONS = [2, 3, 4, 6, 8]
export const STALL_OPTIONS = [30000, 60000, 120000, 300000]

export function normalizeModel(value) {
  if (value === null || value === undefined) return null
  if (!value || typeof value !== 'object') return undefined
  const { provider, model } = value
  if (typeof provider !== 'string' || !provider || typeof model !== 'string' || !model) return undefined
  return { provider, model }
}

export function normalizePreferences(value) {
  const next = { ...DEFAULT_PREFERENCES }
  if (!value || typeof value !== 'object') return next
  if (MAX_WORKERS_OPTIONS.includes(value.maxWorkers)) next.maxWorkers = value.maxWorkers
  if (typeof value.isolateWorktrees === 'boolean') next.isolateWorktrees = value.isolateWorktrees
  if (STALL_OPTIONS.includes(value.stallTimeoutMs)) next.stallTimeoutMs = value.stallTimeoutMs
  const model = normalizeModel(value.verifierModel)
  if (model !== undefined) next.verifierModel = model
  return next
}

function sameModel(left, right) {
  return left === right || (left !== null && right !== null && left.provider === right.provider && left.model === right.model)
}

function samePreferences(left, right) {
  return left.maxWorkers === right.maxWorkers
    && left.isolateWorktrees === right.isolateWorktrees
    && left.stallTimeoutMs === right.stallTimeoutMs
    && sameModel(left.verifierModel, right.verifierModel)
}

export function createPreferences(storage = () => globalThis.window?.localStorage) {
  let snapshot = { ...DEFAULT_PREFERENCES }
  let memoryOnly = false
  const listeners = new Set()

  function storageOrThrow() {
    const target = storage()
    if (!target) throw new Error('storage unavailable')
    return target
  }

  function restore() {
    try {
      const raw = storageOrThrow().getItem(STORAGE_KEY)
      const parsed = raw === null ? null : JSON.parse(raw)
      const next = normalizePreferences(parsed)
      if (!samePreferences(snapshot, next)) snapshot = next
      memoryOnly = false
    } catch {
      memoryOnly = true
    }
  }

  function onStorage(event) {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    const previous = snapshot
    restore()
    if (!samePreferences(snapshot, previous)) for (const notify of listeners) notify()
  }

  return {
    getSnapshot() {
      if (!listeners.size && !memoryOnly) restore()
      return snapshot
    },
    subscribe(notify) {
      if (!listeners.size) {
        globalThis.window?.addEventListener?.('storage', onStorage)
        if (!memoryOnly) restore()
      }
      listeners.add(notify)
      return () => {
        listeners.delete(notify)
        if (!listeners.size) globalThis.window?.removeEventListener?.('storage', onStorage)
      }
    },
    set(patch) {
      if (!patch || typeof patch !== 'object') return false
      const next = normalizePreferences({ ...snapshot, ...patch })
      if (samePreferences(snapshot, next)) return true
      snapshot = next
      try {
        storageOrThrow().setItem(STORAGE_KEY, JSON.stringify(snapshot))
        memoryOnly = false
      } catch {
        memoryOnly = true
      }
      for (const notify of listeners) notify()
      return true
    },
  }
}

export const swarmPreferences = createPreferences()

/** Snapshot adapter whose option values are the string ids the settings page renders. */
export function settingsStore(preferences) {
  let previous
  let mapped
  return {
    getSnapshot() {
      const current = preferences.getSnapshot()
      if (current !== previous) {
        previous = current
        mapped = {
          maxWorkers: String(current.maxWorkers),
          isolateWorktrees: current.isolateWorktrees,
          stallTimeoutMs: String(current.stallTimeoutMs),
          verifierModel: current.verifierModel,
        }
      }
      return mapped
    },
    subscribe: notify => preferences.subscribe(notify),
  }
}

export function settingsRows(preferences, t) {
  return [
    {
      field: 'maxWorkers',
      label: () => t('maxWorkers'),
      hint: () => t('maxWorkersHint'),
      options: MAX_WORKERS_OPTIONS.map(value => ({ id: String(value), label: () => String(value) })),
      onChange: id => preferences.set({ maxWorkers: Number(id) }),
    },
    {
      field: 'isolateWorktrees',
      label: () => t('isolateWorktrees'),
      hint: () => t('isolateHint'),
      onChange: next => preferences.set({ isolateWorktrees: next === true }),
    },
    {
      field: 'stallTimeoutMs',
      label: () => t('stallTimeout'),
      hint: () => t('stallHint'),
      options: STALL_OPTIONS.map(value => ({ id: String(value), label: () => t(`sec${value / 1000}`) })),
      onChange: id => preferences.set({ stallTimeoutMs: Number(id) }),
    },
    {
      field: 'verifierModel',
      control: 'model',
      label: () => t('verifierModel'),
      hint: () => t('verifierModelHint'),
      onChange: next => preferences.set({ verifierModel: next ?? null }),
    },
  ]
}
