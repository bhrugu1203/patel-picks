import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { BoardContext, publication, requestFile } from '../lib/data'
import type { Meta } from '../lib/types'

interface State {
  meta?: Meta
  files?: ReturnType<typeof publication>
  checking: boolean
  error?: string
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ checking: true })
  const inFlight = useRef<Promise<Meta> | null>(null)
  const check = useCallback((force = false) => {
    if (inFlight.current) return
    const request = requestFile('meta')
    inFlight.current = request
    setState((old) => old.checking ? old : { ...old, checking: true })
    request.then((meta) => {
      setState((old) => ({
        meta, checking: false,
        files: !force && old.files?.version === meta.generated && !old.files.needsRefresh() ? old.files : publication(meta.generated),
      }))
    }).catch((error: Error) => {
      setState((old) => ({ ...old, checking: false, error: error.message }))
    }).finally(() => { inFlight.current = null })
  }, [])

  useEffect(() => {
    const reconnect = () => check(true)
    const poll = () => { if (!document.hidden) check() }
    check()
    const timer = window.setInterval(poll, 180000)
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', poll)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [check])

  return <BoardContext.Provider value={{ ...state, retry: () => check(true) }}>{children}</BoardContext.Provider>
}
