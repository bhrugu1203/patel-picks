import { useCallback, useSyncExternalStore } from 'react'

function useMedia(media: string) {
  const subscribe = useCallback((callback: () => void) => {
    const query = window.matchMedia?.(media)
    query?.addEventListener('change', callback)
    return () => query?.removeEventListener('change', callback)
  }, [media])
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(media).matches ?? false)
}

export const useWideLayout = () => useMedia('(min-width: 80rem)')
export const useCompactLayout = () => useMedia('(width < 48rem)')
