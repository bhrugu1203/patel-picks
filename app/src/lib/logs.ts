import { useMemo } from 'react'
import { useProps } from './data'
import { gameKey, recentValues } from './markets'
import type { Pick } from './types'

export function logKey(p: Pick) {
  return [gameKey(p.league, p.game_id), p.player_id, p.stat].join('|')
}

/** Only load histories for leagues visible in the current table. */
export function useLogs(picks: Pick[]) {
  const files = useProps([...new Set(picks.map((p) => p.league))].sort())
  const logs = useMemo(() => {
    const map = new Map<string, number[]>()
    for (const f of files.data) {
      for (const pl of f.players) {
        for (const [stat, sv] of Object.entries(pl.stats)) {
          const values = recentValues(sv.log)
          if (values.length) map.set([gameKey(f.league, pl.game_id), pl.player_id, stat].join('|'), values)
        }
      }
    }
    return map
  }, [files.data])
  return { logs, error: files.error }
}
