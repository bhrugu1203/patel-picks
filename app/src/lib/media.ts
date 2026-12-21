import { useSyncExternalStore } from 'react'

const wide = '(min-width: 80rem)'
function subscribe(callback: () => void) {
  const query = window.matchMedia(wide)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
export function useWideLayout() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(wide).matches)
}
