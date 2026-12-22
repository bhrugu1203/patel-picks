import { useSyncExternalStore } from 'react'

// Keep working in memory if the browser denies storage or runs out of space.
// Never overwrite unreadable data with an empty default.
const problems = new Set<string>()
const notify = new Set<() => void>()
function trouble(key: string, failed: boolean) {
  if (failed) problems.add(key)
  else problems.delete(key)
  for (const listener of notify) listener()
}

export function useStorageWarning() {
  return useSyncExternalStore((cb) => {
    notify.add(cb)
    return () => notify.delete(cb)
  }, () => problems.size > 0)
}

export function localStore<T>(key: string, initial: T, parse: (data: unknown) => T, changed?: (v: T) => void) {
  const listeners = new Set<() => void>()
  const browser = typeof window !== 'undefined'
  let unreadable = false
  function read(fallback: T): T {
    if (!browser) return fallback
    try {
      const text = window.localStorage.getItem(key)
      unreadable = text != null
      const value = text == null ? initial : parse(JSON.parse(text))
      unreadable = false
      trouble(key, false)
      return value
    } catch {
      trouble(key, true)
      return fallback
    }
  }
  let current = read(initial)
  const get = () => current
  const subscribe = (cb: () => void) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }
  function broadcast(next: T) {
    current = next
    changed?.(next)
    for (const listener of listeners) listener()
  }
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) broadcast(read(current))
  }
  if (browser) {
    window.addEventListener('storage', sync)
    import.meta.hot?.dispose(() => window.removeEventListener('storage', sync))
  }
  function save(next: T) {
    if (browser && !unreadable) {
      try {
        window.localStorage.setItem(key, JSON.stringify(next))
        trouble(key, false)
      } catch {
        trouble(key, true)
      }
    }
    broadcast(next)
  }
  return { get, save, useValue: () => useSyncExternalStore(subscribe, get, get) }
}
