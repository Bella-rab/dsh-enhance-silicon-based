/** Keep the target and submission guard together, even if the overlay remounts. */
export function createPendingStore(removeSession) {
  let value = null
  const listeners = new Set()
  const set = (next) => {
    value = next
    for (const listener of listeners) listener()
  }
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    request(next) { if (value === null) set(next) },
    dismiss(request) { if (value === request && !request.busy) set(null) },
    async confirm(request) {
      if (value !== request || request.busy || request.result) return
      set({ ...request, busy: true, error: null })
      const next = await removeSession(request.sessionId).catch(() => ({ error: 'failed' }))
      set(next ? { ...request, error: null, ...next } : null)
    },
  }
}
