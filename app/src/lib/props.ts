import type { PropPlayer, Props as PropsFile, Slate } from './types'
import { hitRate, mainOffer, noVigOver, offersFor, publishedEstimates, quoteStats, recentValues, upcoming } from './markets'

export interface PropRow {
  key: string
  league: string
  pl: PropPlayer
  stat: string
  label: string
  line: number
  book: string
  over: number | null
  under: number | null
  proj: number | null
  l10: number | null
  side: 'over' | 'under'
  p: number
  pNv: number | null
  edge: number | null
  ev: number | null
  hitL10: { hit: number; n: number } | null
  start: string | null
}

/** One row per player x stat (main line), on the side the model prefers. */
export function propRows(files: PropsFile[], now: number, book?: string, slate?: Slate): PropRow[] {
  const rows: PropRow[] = []
  const index = publishedEstimates(slate)
  for (const f of files) {
    const dates = new Map(f.games.map((g) => [g.game_id, g.date]))
    for (const pl of f.players) {
      const start = dates.get(pl.game_id) ?? null
      if (!upcoming(start, now)) continue
      for (const [stat, sv] of Object.entries(pl.stats)) {
        const o = mainOffer(offersFor(sv.offers, book))
        if (!o || o.p_over == null || !(o.p_over >= 0 && o.p_over <= 1)) continue
        const nv = noVigOver(o)
        const pOver = o.p_over
        const overEdge = nv == null ? pOver - 0.5 : pOver - nv
        const side = o.side ?? (overEdge >= 0 ? 'over' : 'under')
        const { p, pNv, ev } = quoteStats(index, f.league, pl, stat, o, side)
        if (p == null || !Number.isFinite(p) || p < 0 || p > 1) continue
        const recent = recentValues(sv.log)
        rows.push({
          key: `${f.league}|${pl.player_id}|${pl.game_id}|${stat}`, league: f.league, pl, stat, label: sv.label, line: o.line,
          book: o.book, over: o.over, under: o.under, proj: sv.proj ?? null, l10: sv.l10 ?? null, side, p, pNv,
          edge: pNv == null ? null : p - pNv, ev,
          hitL10: hitRate(recent, o.line, side),
          start,
        })
      }
    }
  }
  return rows
}
