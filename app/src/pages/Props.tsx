import { useMemo, useState } from 'react'
import { FormBar, MarketPill } from '../components/Market'
import { useNavigate, useSearchParams } from 'react-router'
import { PickGate } from '../components/Shell'
import { Card, CardHead, cx, Empty, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData, useProps } from '../lib/data'
import { dayLabel, evTone, fmtOdds, LEAGUE_NAME, num, pct, pts, signedPct, timeET, todayET } from '../lib/format'
import { devig, expectedValue } from '../lib/odds'
import { useSettings } from '../lib/settings'
import type { PropPlayer, Props as PropsFile } from '../lib/types'

const PROP_LEAGUES = ['nba', 'nhl', 'nfl', 'mlb', 'wnba', 'ncaab', 'ncaaf'] as const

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
export function propRows(files: PropsFile[]): PropRow[] {
  const rows: PropRow[] = []
  for (const f of files) {
    const dates = new Map(f.games.map((g) => [g.game_id, g.date]))
    for (const pl of f.players) {
      for (const [stat, sv] of Object.entries(pl.stats)) {
        const o = sv.offers[0]
        if (!o || o.p_over == null) continue
        const nv = o.over != null && o.under != null ? devig([o.over, o.under])[0] : null
        const pOver = o.p_over
        const overEdge = nv == null ? pOver - 0.5 : pOver - nv
        const side: 'over' | 'under' = overEdge >= 0 ? 'over' : 'under'
        const p = side === 'over' ? pOver : 1 - pOver
        const pNv = nv == null ? null : side === 'over' ? nv : 1 - nv
        const price = side === 'over' ? o.over : o.under
        const recent = sv.log.slice(-10).map((e) => e[2]).filter((v): v is number => v != null)
        rows.push({
          key: `${f.league}|${pl.player_id}|${pl.game_id}|${stat}`, league: f.league, pl, stat, label: sv.label, line: o.line,
          book: o.book, over: o.over, under: o.under, proj: sv.proj ?? null, l10: sv.l10 ?? null, side, p, pNv,
          edge: pNv == null ? null : p - pNv, ev: price == null ? null : expectedValue(p, price),
          hitL10: recent.length ? { hit: recent.filter((v) => (side === 'over' ? v > o.line : v < o.line)).length, n: recent.length } : null,
          start: dates.get(pl.game_id) ?? null,
        })
      }
    }
  }
  return rows
}

type Sort = 'edge' | 'ev' | 'p' | 'proj'

export default function Props() {
  const s = useSettings()
  const meta = useData('meta')
  const nav = useNavigate()
  const avail = PROP_LEAGUES.filter((l) => (meta.data?.leagues.find((x) => x.key === l)?.modeled ?? ['nba', 'nhl', 'nfl'].includes(l)))
  const [params] = useSearchParams()
  const positive = params.get('ev') === 'positive'
  const league = avail.includes(s.league as 'nba') ? s.league : 'all'
  const files = useProps(league === 'all' ? avail : [league])
  const [q, setQ] = useState('')
  const [stat, setStat] = useState('all')
  const [side, setSide] = useState<'any' | 'over' | 'under'>('any')
  const [sort, setSort] = useState<Sort>('edge')
  const [pricedOnly, setPricedOnly] = useState(true)

  const all = useMemo(() => propRows(files.data), [files.data])
  const stats = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of all) m.set(r.stat, r.label)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [all])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const out = all.filter((r) =>
      (!positive || (r.ev ?? 0) > 0) &&
      (stat === 'all' || !stats.some(([k]) => k === stat) || r.stat === stat) && (side === 'any' || r.side === side) && (!pricedOnly || r.pNv != null) &&
      (!needle || r.pl.name.toLowerCase().includes(needle) || r.pl.team.toLowerCase().includes(needle) || r.pl.opp.toLowerCase().includes(needle)))
    const key = (r: PropRow) => (sort === 'edge' ? r.edge ?? -1 : sort === 'ev' ? r.ev ?? -1 : sort === 'p' ? r.p : r.proj ?? -1)
    return out.sort((a, b) => key(b) - key(a))
  }, [all, q, stat, side, sort, pricedOnly, positive, stats])
  const team = (lg: string, f: string, id: string) => files.data.find((x) => x.league === lg)?.team_meta[id] ?? { abbr: f.slice(0, 3).toUpperCase(), color: null }
  const shown = rows.slice(0, 250)

  return (
    <>
      <PageHead title="Prop Explorer" sub={`${all.length.toLocaleString()} lines · ${LEAGUE_NAME[league] ?? 'All sports'} · Model vs. no-vig market`} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input w-60 max-sm:w-[54%]" aria-label="Player or team" placeholder="Search player or team" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-full w-auto max-sm:flex-1 max-sm:min-w-0" value={stats.some(([k]) => k === stat) ? stat : 'all'} onChange={(e) => setStat(e.target.value)} aria-label="Stat">
          <option value="all">All stats</option>
          {stats.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Segmented value={side} onChange={setSide} options={[{ value: 'any', label: 'Any side' }, { value: 'over', label: 'Overs' }, { value: 'under', label: 'Unders' }]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={pricedOnly} onChange={(e) => setPricedOnly(e.target.checked)} /> Priced only
        </label>
      </div>
      <PickGate>
        <Card>
          <CardHead title={`${rows.length.toLocaleString()} props`} sub={rows.length > shown.length ? `showing the top ${shown.length}` : undefined}
            right={(['edge', 'ev', 'p', 'proj'] as Sort[]).map((k) => (
              <button key={k} className={cx('chip', sort === k && 'chip-on')} onClick={() => setSort(k)}>
                {k === 'edge' ? 'Edge' : k === 'ev' ? 'EV' : k === 'p' ? 'Chance' : 'Projection'}
              </button>
            ))} />
          {files.loading ? <Loading /> : !shown.length ? (
            <Empty title="No props match.">Props appear once the board projects this league's games. Try another league or clear the filters.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl props-table">
                <thead>
                  <tr>
                    <th>Player</th><th className="max-md:hidden">Line / Price</th>
                    <th className="max-md:hidden">Proj</th><th className="max-xl:hidden">L10 avg</th>
                    <th className="max-sm:hidden">Model</th><th className="max-lg:hidden">No-vig</th>
                    <th className="max-sm:hidden">Edge</th><th>EV<span className="sm:hidden"> / Hit</span></th><th className="max-sm:hidden">Hit rate</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const price = r.side === 'over' ? r.over : r.under
                    const form = <FormBar rate={r.hitL10 && r.hitL10.hit / r.hitL10.n} n={r.hitL10?.n} />
                    const pill = <MarketPill {...r} odds={fmtOdds(price, s.odds)} />
                    return (
                      <tr key={r.key} className="row-link" onClick={() => nav(`/player/${r.league}/${r.pl.player_id}?stat=${r.stat}`)}>
                        <td className="max-md:whitespace-normal">
                          <div className="flex items-center gap-2.5">
                            <TeamBadge team={team(r.league, r.pl.team, r.pl.team_id)} size={32} />
                            <div className="min-w-0">
                              <button className="block text-left font-semibold hover:underline">{r.pl.name}</button>
                              <small className="block text-[11px] text-muted">
                                {LEAGUE_NAME[r.league]} · vs {r.pl.opp.split(' ').slice(-1)[0]} · {dayLabel(r.start ? todayET(new Date(r.start)) : null)} {timeET(r.start)}
                                {r.pl.status && r.pl.status !== 'Active' && <span className="text-warn"> · {r.pl.status}</span>}
                              </small>
                            </div>
                          </div>
                          <div className="mt-1 md:hidden">{pill}</div>
                        </td>
                        <td className="max-md:hidden">{pill}</td>
                        <td className="num max-md:hidden">{num(r.proj)}</td>
                        <td className="num text-muted max-xl:hidden">{num(r.l10)}</td>
                        <td className="num max-sm:hidden">{pct(r.p)}</td>
                        <td className="num text-muted max-lg:hidden">{pct(r.pNv)}</td>
                        <td className="num text-ink-2 max-sm:hidden">{pts(r.edge)}</td>
                        <td className="num">
                          <span className={cx('font-medium', evTone(r.ev))}>{signedPct(r.ev)}</span>
                          <div className="mt-1 sm:hidden">{form}</div>
                        </td>
                        <td className="max-sm:hidden">{form}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </PickGate>
      <p className="mt-3 text-[12px] text-muted">
        Edge = model chance minus the market's no-vig chance on the same side. Lines without both prices are leans: shown for the projection only.
      </p>
    </>
  )
}
