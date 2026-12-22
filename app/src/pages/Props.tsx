import { cx } from '../lib/styles'
import { useMemo, useState } from 'react'
import { FormBar, MarketPill } from '../components/Market'
import { useNavigate, useSearchParams } from 'react-router'
import { Card, CardHead, Empty, ErrorNote, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData, useProps } from '../lib/data'
import { dayLabel, evTone, fmtOdds, LEAGUE_NAME, num, pct, pts, signedPct, timeET, todayET } from '../lib/format'
import { bookName, playerPath, PROP_LEAGUES } from '../lib/markets'
import { propRows, type PropRow } from '../lib/props'
import { useNow } from '../lib/time'
import { useSettings } from '../lib/settings'

type Sort = 'edge' | 'ev' | 'p' | 'proj'

export default function Props() {
  const s = useSettings()
  const meta = useData('meta')
  const slate = useData('slate')
  const nav = useNavigate()
  const avail = PROP_LEAGUES.filter((l) => (meta.data?.leagues.find((x) => x.key === l)?.modeled ?? ['nba', 'nhl', 'nfl'].includes(l)))
  const [params, setParams] = useSearchParams()
  const positive = params.get('ev') === 'positive'
  const league = avail.some((league) => league === s.league) ? s.league : 'all'
  const files = useProps(league === 'all' ? avail : [league])
  const now = useNow()
  const [book, setBook] = useState('')
  const [limit, setLimit] = useState(60)
  const [q, setQ] = useState('')
  const [stat, setStat] = useState('all')
  const [side, setSide] = useState<'any' | 'over' | 'under'>('any')
  const [sort, setSort] = useState<Sort>('edge')
  const [pricedOnly, setPricedOnly] = useState(true)

  const books = useMemo(() => {
    const names = new Set<string>()
    for (const f of files.data) for (const player of f.players) for (const stat of Object.values(player.stats)) {
      for (const o of stat.offers) {
        const name = bookName(o.book)
        if (name) names.add(name)
      }
    }
    return [...names].sort()
  }, [files.data])
  const activeBook = books.includes(book) ? book : ''
  const all = useMemo(() => propRows(files.data, now, activeBook, slate.data), [files.data, now, activeBook, slate.data])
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
  const shown = rows.slice(0, limit)
  function reset() {
    setQ('')
    setBook('')
    setStat('all')
    setSide('any')
    setSort('edge')
    setPricedOnly(true)
    setLimit(60)
    setParams({}, { replace: true })
  }

  return (
    <>
      <PageHead title="Prop Explorer" sub={`${all.length.toLocaleString()} lines · ${LEAGUE_NAME[league] ?? 'All sports'} · Model vs. no-vig market`} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input w-60 max-sm:w-[54%]" aria-label="Player or team" placeholder="Search player or team" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-full w-auto max-sm:flex-1 max-sm:min-w-0" value={stats.some(([k]) => k === stat) ? stat : 'all'} onChange={(e) => setStat(e.target.value)} aria-label="Stat">
          <option value="all">All stats</option>
          {stats.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input w-auto max-w-full" aria-label="Sportsbook" value={activeBook} onChange={(e) => setBook(e.target.value)}>
          <option value="">All books</option>
          {books.map((name) => <option key={name}>{name}</option>)}
        </select>
        <Segmented value={side} onChange={setSide} options={[{ value: 'any', label: 'Any side' }, { value: 'over', label: 'Overs' }, { value: 'under', label: 'Unders' }]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={pricedOnly} onChange={(e) => setPricedOnly(e.target.checked)} /> Priced only
        </label>
        {(q || activeBook || stat !== 'all' || side !== 'any' || !pricedOnly || positive) &&
          <button className="btn" onClick={reset}>Clear filters</button>}
      </div>
      {files.error && <ErrorNote error={files.error} />}
      {shown.some((r) => (r.ev ?? 0) > 0.06) && <p className="mb-3 text-xs text-muted">
        Estimates above <b className="num text-warn">6% EV</b> are for research only. This group lost money in the live sample.
      </p>}
      <Card>
        <CardHead title={`${rows.length.toLocaleString()} props`} sub={rows.length > shown.length ? `showing the top ${shown.length}` : undefined}
          right={(['edge', 'ev', 'p', 'proj'] as Sort[]).map((k) => (
            <button key={k} className={cx('chip', sort === k && 'chip-on')} aria-pressed={sort === k} onClick={() => setSort(k)}>
              {k === 'edge' ? 'Edge' : k === 'ev' ? 'EV' : k === 'p' ? 'Chance' : 'Projection'}
            </button>
          ))} />
        {files.error && !files.data.length ? null : files.loading || meta.loading ? <Loading /> : !shown.length ? (
          <Empty title="No upcoming props match.">Try another league or clear the filters. Completed and in-progress games are excluded.</Empty>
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
                    <tr key={r.key} className="row-link" onClick={() => nav(playerPath({ ...r, game_id: r.pl.game_id, player_id: r.pl.player_id, price }))}>
                      <td className="max-md:whitespace-normal">
                        <div className="flex items-center gap-2.5">
                          <TeamBadge team={team(r.league, r.pl.team, r.pl.team_id)} size={32} />
                          <div className="min-w-0">
                            <button aria-label={`View ${r.pl.name} ${r.side} ${r.line} ${r.label}`} className="block text-left font-semibold hover:underline">{r.pl.name}</button>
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
        {rows.length > shown.length && <div className="flex items-center justify-center border-t border-line py-3">
          <button className="btn" onClick={() => setLimit((n) => n + 60)}>Show {Math.min(60, rows.length - shown.length)} more</button>
        </div>}
      </Card>
      <p className="mt-3 text-[12px] text-muted">
        Each row shows one line per market. Select a player to compare books. Edge is model probability minus the no-vig market probability, in percentage points. EV above 6% is outside the slate cap.
      </p>
    </>
  )
}
