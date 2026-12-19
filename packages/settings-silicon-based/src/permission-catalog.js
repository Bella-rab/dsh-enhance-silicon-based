import { createSharedStore } from './shared-store.js'

/**
 * Read the permission catalog for the active connection generation. This is
 * the read side used by the composer picker; the shipped picker and the slash
 * popup keep their own directory.
 */
export function createPermissionCatalog(ctx) {
  const connection = ctx.connection
  const store = createSharedStore({ value: null })
  let generationId
  let initialized = false
  let epoch = 0
  let pending
  let disposed = false

  function accepts(id, generation) {
    return !disposed
      && id === epoch
      && generation === generationId
      && connection.generation.getSnapshot()?.id === generation
  }

  function startRead(generation) {
    const id = ++epoch
    const operation = ctx.remote.permissionPresets.catalog()
      .then((result) => {
        if (!accepts(id, generation)) return
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
        store.set({ value: result.value })
      })
      .catch(() => {
        if (!accepts(id, generation)) return
        if (store.getSnapshot().value !== null) store.set({ value: null })
      })
      .finally(() => {
        if (pending === operation) pending = undefined
      })
    pending = operation
  }

  function syncGeneration() {
    if (disposed) return
    const next = connection.generation.getSnapshot()?.id
    if (initialized && next === generationId) return
    initialized = true
    generationId = next
    ++epoch
    pending = undefined
    if (store.getSnapshot().value !== null) store.set({ value: null })
    if (next !== undefined) startRead(next)
  }

  const stopGeneration = connection.generation.subscribe(syncGeneration)
  const stopCatalog = ctx.remote.$on('permission-presets/catalog-changed', () => {
    if (disposed) return
    const next = connection.generation.getSnapshot()?.id
    if (next === undefined) return
    if (next !== generationId) {
      syncGeneration()
      return
    }
    startRead(next)
  })
  syncGeneration()

  return {
    store,
    dispose() {
      if (disposed) return
      disposed = true
      ++epoch
      pending = undefined
      stopGeneration()
      stopCatalog()
    },
  }
}
