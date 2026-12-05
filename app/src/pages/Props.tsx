import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { PickGate } from '../components/Shell'
import { Book, Card, CardHead, cx, Empty, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData, useProps } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, num, pct, pts, signedPct, timeET, todayET } from '../lib/format'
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
  const [league, setLeague] = useState<string>(s.league !== 'all' && avail.includes(s.league as 'nba') ? s.league : 'nba')
  const files = useProps([league])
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
      (stat === 'all' || r.stat === stat) && (side === 'any' || r.side === side) && (!pricedOnly || r.pNv != null) &&
      (!needle || r.pl.name.toLowerCase().includes(needle) || r.pl.team.toLowerCase().includes(needle) || r.pl.opp.toLowerCase().includes(needle)))
    const key = (r: PropRow) => (sort === 'edge' ? r.edge ?? -1 : sort === 'ev' ? r.ev ?? -1 : sort === 'p' ? r.p : r.proj ?? -1)
    return out.sort((a, b) => key(b) - key(a))
  }, [all, q, stat, side, sort, pricedOnly])
  const team = (f: string, id: string) => files.data[0]?.team_meta[id] ?? { abbr: f.slice(0, 3).toUpperCase(), color: null }
  const shown = rows.slice(0, 250)

  return (
    <>
      <PageHead title="Prop Explorer" sub={`Every player prop the model projects, compared with the no-vig market. ${all.length.toLocaleString()} lines in ${LEAGUE_NAME[league]}.`} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented value={league} onChange={(v) => { setLeague(v); setStat('all') }}
          options={avail.map((l) => ({ value: l, label: LEAGUE_NAME[l] }))} />
        <input className="input w-60 max-sm:w-full" placeholder="Player or team" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={stat} onChange={(e) => setStat(e.target.value)} aria-label="Stat">
          <option value="all">All stats</option>
          {stats.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Segmented value={side} onChange={setSide} options={[{ value: 'any', label: 'Any side' }, { value: 'over', label: 'Overs' }, { value: 'under', label: 'Unders' }]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={pricedOnly} onChange={(e) => setPricedOnly(e.target.checked)} /> Priced lines only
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
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Player</th><th className="max-md:hidden">Prop</th><th className="max-md:hidden">Proj</th><th className="max-lg:hidden">L10 avg</th>
                    <th>Model</th><th className="max-md:hidden">No-vig</th><th>Edge</th><th className="max-md:hidden">Price</th>
                    <th className="max-lg:hidden">EV</th><th className="max-lg:hidden">L10 hit</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const price = r.side === 'over' ? r.over : r.under
                    return (
                      <tr key={r.key} className="row-link" onClick={() => nav(`/player/${r.league}/${r.pl.player_id}?stat=${r.stat}`)}>
                        <td className="max-md:whitespace-normal">
                          <div className="flex items-center gap-2.5">
                            <TeamBadge team={team(r.pl.team, r.pl.team_id)} size={24} />
                            <div className="min-w-0">
                              <b className="block font-semibold">{r.pl.name}</b>
                              <span className="block text-[12px] md:hidden"><span className={r.side === 'over' ? 'text-pos' : 'text-neg'}>{r.side === 'over' ? 'Over' : 'Under'}</span> {r.line} {r.label}</span>
                              <small className="block text-[11.5px] text-muted">
                                {r.pl.pos ? `${r.pl.pos} · ` : ''}vs {r.pl.opp.split(' ').slice(-1)[0]} · {dayLabel(r.start ? todayET(new Date(r.start)) : null)} {timeET(r.start)}
                                {r.pl.status ? <span className="text-warn"> · {r.pl.status}</span> : null}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td className="max-md:hidden"><span className={r.side === 'over' ? 'text-pos' : 'text-neg'}>{r.side === 'over' ? 'O' : 'U'}</span> <span className="num">{r.line}</span> <span className="text-ink-2">{r.label}</span></td>
                        <td className="num max-md:hidden">{num(r.proj)}</td>
                        <td className="num text-muted max-lg:hidden">{num(r.l10)}</td>
                        <td className="num">{pct(r.p)}</td>
                        <td className="num text-muted max-md:hidden">{pct(r.pNv)}</td>
                        <td className={cx('num', r.edge != null && r.edge > 0 ? 'text-pos' : 'text-muted')}>{pts(r.edge)}</td>
                        <td className="max-md:hidden"><span className="inline-flex items-center gap-1.5"><Book name={r.book} /><span className="num">{fmtOdds(price, s.odds)}</span></span></td>
                        <td className={cx('num max-lg:hidden', r.ev != null && r.ev >= s.evMin ? 'text-pos' : 'text-muted')}>{signedPct(r.ev)}</td>
                        <td className="num text-muted max-lg:hidden">{r.hitL10 ? `${r.hitL10.hit}/${r.hitL10.n}` : '—'}</td>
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
