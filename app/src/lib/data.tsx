import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import type { Health, Kalshi, Lines, Meta, Props, RecordData, Slate } from './types'

// Every page reads JSON files published by the pipeline into ./data/. Files are cached in memory and
// re-fetched when meta.json says a newer board was published (checked every 3 minutes).

type Files = {
  meta: Meta
  slate: Slate
  record: RecordData
  health: Health
  lines: Lines
  kalshi: Kalshi
  [k: `props/${string}`]: Props
}

const cache = new Map<string, Promise<unknown>>()

function fetchJson<T>(name: string, version: string): Promise<T> {
  const key = `${name}@${version}`
  if (!cache.has(key)) {
    const p = fetch(`./data/${name}.json?v=${encodeURIComponent(version)}`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`)
      return r.json()
    })
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return cache.get(key) as Promise<T>
}

const VersionCtx = createContext('0')

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState('0')
  useEffect(() => {
    let alive = true
    const check = () =>
      fetch(`./data/meta.json?t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((m: Meta | null) => {
          if (alive && m?.generated) setVersion((v) => (v === m.generated ? v : m.generated))
        })
        .catch(() => {})
    check()
    const t = setInterval(check, 3 * 60 * 1000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])
  return <VersionCtx.Provider value={version}>{children}</VersionCtx.Provider>
}

export interface Loaded<T> {
  data: T | undefined
  error: string | undefined
  loading: boolean
}

export function useData<K extends keyof Files>(name: K | null): Loaded<Files[K]> {
  const version = useContext(VersionCtx)
  const [state, setState] = useState<Loaded<Files[K]>>({ data: undefined, error: undefined, loading: !!name })
  useEffect(() => {
    if (!name || version === '0') return
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    fetchJson<Files[K]>(name as string, version)
      .then((data) => alive && setState({ data, error: undefined, loading: false }))
      .catch((e: Error) => alive && setState({ data: undefined, error: e.message, loading: false }))
    return () => {
      alive = false
    }
  }, [name, version])
  return state
}

/** Several props files at once (one per league). */
export function useProps(leagues: string[]): { data: Props[]; loading: boolean } {
  const version = useContext(VersionCtx)
  const [state, setState] = useState<{ data: Props[]; loading: boolean }>({ data: [], loading: true })
  const key = leagues.join(',')
  useEffect(() => {
    if (version === '0') return
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    Promise.all(leagues.map((l) => fetchJson<Props>(`props/${l}`, version).catch(() => null))).then((all) => {
      if (alive) setState({ data: all.filter((x): x is Props => !!x), loading: false })
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])
  return state
}
