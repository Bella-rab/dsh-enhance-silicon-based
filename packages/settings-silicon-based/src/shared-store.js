// A tiny external store for the permission catalog and confirmation watcher.
// Snapshots are replaced only on writes, so React's useSyncExternalStore sees
// a stable value between notifications.
export function createSharedStore(initial) {
  let snapshot = initial
  const listeners = new Set()

  return {
    getSnapshot() {
      return snapshot
    },
    set(next) {
      if (Object.is(next, snapshot)) return
      snapshot = next
      for (const listener of Array.from(listeners)) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
