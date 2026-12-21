import { useNow } from '../lib/time'
import { upcoming } from '../lib/markets'
import { cx } from '../lib/styles'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { GameCard } from '../components/GameCard'
import { Card, CardHead, Empty, ErrorNote, Loading, PageHead, Segmented } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, pct, signedPct, todayET } from '../lib/format'
import { useSettings } from '../lib/settings'

export default function Games() {
  const s = useSettings()
  const slate = useData('slate')
  const health = useData('health')
  const now = useNow()
  const today = todayET(new Date(now))
  const [day, setDay] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const days = useMemo(() => {
    const set = new Set<string>()
    for (const g of slate.data?.games ?? []) if (g.day && g.day >= today && (s.league === 'all' || s.league === g.league)) set.add(g.day)
    return [...set].sort()
  }, [slate.data, today, s.league])
  const activeDay = day && days.includes(day) ? day : days[0] ?? today

  if (slate.error) return <ErrorNote error={slate.error} />
  const dayGames = (slate.data?.games ?? []).filter((g) => g.day === activeDay)
  const needle = q.trim().toLowerCase()
  const games = dayGames
    .filter((g) => s.league === 'all' || g.league === s.league)
    .filter((g) => !needle || [g.home.name, g.away.name, g.home.abbr, g.away.abbr].some((x) => x?.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.modeled) - Number(a.modeled) || (a.start ?? '').localeCompare(b.start ?? ''))
  const matches = new Set(games.filter((g) => upcoming(g.start, now)).map((g) => [g.league, g.away.name, g.home.name].join('|')))
  const edges = (slate.data?.game_edges ?? []).filter((e) => matches.has([e.league, e.away, e.home].join('|')))
  const verdicts = Object.entries(health.data?.games ?? {})

  return (
    <>
      <PageHead title="Game Simulations" sub="Projected scores and win probabilities. Market-only games show no-vig prices when available." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {days.length > 1 && <Segmented value={activeDay} onChange={setDay} options={days.map((d) => ({ value: d, label: dayLabel(d, today) }))} />}
        <input className="input w-56 max-sm:w-full" aria-label="Search teams" placeholder="Search teams" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {health.error && <ErrorNote error={health.error} />}
      {verdicts.length > 0 && (
        <div className="card mb-4 px-4 py-3 text-[12.5px] text-ink-2">
          {verdicts.filter(([, v]) => v.verdict === 'edge').length} of {verdicts.length} game markets passed the published backtest gate.
          Treat win chances as estimates. <Link className="underline" to="/health">See model health</Link>.
        </div>
      )}

      {slate.loading ? <div className="card"><Loading /></div> : !games.length ? (
        <Card><Empty title="No games for this filter." /></Card>
      ) : (
        <div className="grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
          {games.map((g) => <GameCard key={g.id} g={g} />)}
        </div>
      )}

      {edges.length > 0 && (
        <Card className="mt-6">
          <CardHead title="Model vs market on game lines" sub="Upcoming games matching your filters" />
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Game</th><th>Market</th><th>Side</th><th>Price</th><th>Market no-vig</th><th>Model</th><th>EV</th></tr></thead>
              <tbody>
                {edges.slice(0, 25).map((e, i) => {
                  const isA = e.pick === e.a
                  return (
                    <tr key={i}>
                      <td><span className="text-[10px] font-bold text-muted">{LEAGUE_NAME[e.league]}</span> {e.away} @ {e.home}</td>
                      <td className="capitalize">{e.market}</td>
                      <td>{e.pick}</td>
                      <td className="num">{fmtOdds(isA ? e.price_a : e.price_b, s.odds)}</td>
                      <td className="num text-muted">{pct(isA ? e.p_a : 1 - e.p_a)}</td>
                      <td className="num">{pct(isA ? e.p_model_a : 1 - e.p_model_a)}</td>
                      <td className={cx('num', e.ev > 0 ? 'text-pos' : 'text-neg')}>{signedPct(e.ev)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}
