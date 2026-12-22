import { createContext, useContext, useEffect, useState } from 'react'
import type { Health, Lines, Meta, Props, RecordData, Slate } from './types'

import type { LabReport } from './lab'

type Files = {
  lab: LabReport
  meta: Meta
  slate: Slate
  record: RecordData
  health: Health
  lines: Lines
  [k: `props/${string}`]: Props
}
type Name = keyof Files
export interface Loaded<T> {
  data: T | undefined
  error: string | undefined
  loading: boolean
}

function valid(name: Name, data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const d = data as Record<string, unknown>
  if (name === 'meta') return typeof d.generated === 'string' && Number.isFinite(Date.parse(d.generated)) && Array.isArray(d.leagues)
  if (name === 'slate') return ['games', 'picks', 'likely', 'game_edges'].every((k) => Array.isArray(d[k]))
  if (name === 'record') return !!d.overall && !!d.plays && Array.isArray(d.recent) && Array.isArray(d.by_day)
  if (name === 'lab') return !!d.replay && !!d.forward && typeof d.version === 'string'
  if (name === 'health') return !!d.games && !!d.props
  if (name.startsWith('props/')) return d.league === name.slice(6) && Array.isArray(d.players) && Array.isArray(d.games)
  return true
}

/** Bound both the connection and the body read. Only allow known static file paths. */
export async function requestFile<K extends Name>(name: K, version?: string): Promise<Files[K]> {
  if (!/^(meta|slate|record|health|lab|lines|props\/(nba|nhl|mlb|nfl))$/.test(name)) throw new Error('Unsupported board')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const query = version ? '?v=' + encodeURIComponent(version) : ''
    const response = await fetch('./data/' + name + '.json' + query, { signal: controller.signal, cache: 'no-store' })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const body: unknown = await response.json()
    if (!valid(name, body)) throw new Error('Incomplete board file')
    if (name === 'slate' && version && (body as Slate).generated !== version) throw new Error('Board update in progress')
    return body as Files[K]
  } catch (e) {
    if (controller.signal.aborted) throw new Error('Request timed out')
    if (e instanceof SyntaxError) throw new Error('Invalid board file')
    if (e instanceof TypeError) throw new Error('Check your connection')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

// Scope the cache to one publication. A new version releases all older files.
export function publication(version: string) {
  const cache = new Map<Name, Promise<unknown>>()
  let failed = false
  return {
    version,
    needsRefresh: () => failed,
    read<K extends Name>(name: K) {
      if (!cache.has(name)) {
        const request = requestFile(name, version)
        request.catch(() => { failed = true; cache.delete(name) })
        cache.set(name, request)
      }
      return cache.get(name) as Promise<Files[K]>
    },
  }
}

type Edition = ReturnType<typeof publication>
type Board = {
  meta?: Meta
  files?: Edition
  error?: string
  checking: boolean
  retry: () => void
}
export const BoardContext = createContext<Board>({ checking: false, retry: () => {} })
export const useBoard = () => useContext(BoardContext)

type Result<T> = { files: Edition; key: string; data: T[]; error?: string }

function useFiles<K extends Name>(names: K[]) {
  const { files, error } = useBoard()
  const [result, setResult] = useState<Result<Files[K]>>()
  const key = names.length ? JSON.stringify(names) : ''
  useEffect(() => {
    if (!files || !key) return
    let active = true
    const requests = JSON.parse(key) as K[]
    Promise.allSettled(requests.map((name) => files.read(name))).then((entries) => {
      if (!active) return
      const data: Files[K][] = []
      const failures: string[] = []
      entries.forEach((entry, i) => {
        if (entry.status === 'fulfilled') data.push(entry.value)
        else failures.push(requests[i].replace('props/', '').toUpperCase() + ' · ' + entry.reason.message)
      })
      setResult({ files, key, data, error: failures.join(', ') || undefined })
    })
    return () => { active = false }
  }, [files, key])

  // A previous league or an earlier publication must never appear under a new label.
  if (result && result.files === files && result.key === key) return { data: result.data, error: result.error, loading: false }
  const failure = files ? undefined : error
  return { data: undefined, error: failure, loading: !!key && !failure }
}

export function useData<K extends Name>(name: K | null): Loaded<Files[K]> {
  const { meta, error } = useBoard()
  const file = useFiles(name && name !== 'meta' ? [name] : [])
  if (name === 'meta') return { data: meta as Files[K] | undefined, error: meta ? undefined : error, loading: !meta && !error }
  return { data: file.data?.[0], error: name ? file.error : undefined, loading: file.loading }
}

const EMPTY: Props[] = []
export function useProps(leagues: readonly string[]) {
  const group = useFiles(leagues.map((league) => `props/${league}` as const))
  return { ...group, data: group.data ?? EMPTY }
}
