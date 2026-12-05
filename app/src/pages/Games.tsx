import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { GameCard } from '../components/GameCard'
import { Card, CardHead, cx, Empty, ErrorNote, Loading, PageHead, Segmented } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, pct, signedPct, todayET } from '../lib/format'
import { setSettings, useSettings } from '../lib/settings'

export default function Games() {
  const s = useSettings()
  const slate = useData('slate')
  const health = useData('health')
  const today = todayET()
  const [day, setDay] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const days = useMemo(() => {
    const set = new Set<string>()
    for (const g of slate.data?.games ?? []) if (g.day && g.day >= today) set.add(g.day)
    return [...set].sort().slice(0, 5)
  }, [slate.data, today])
  const activeDay = day ?? days[0] ?? today

  if (slate.error) return <ErrorNote error={slate.error} />
  const dayGames = (slate.data?.games ?? []).filter((g) => g.day === activeDay)
  const counts: Record<string, number> = {}
  for (const g of dayGames) counts[g.league] = (counts[g.league] ?? 0) + 1
  const needle = q.trim().toLowerCase()
  const games = dayGames
    .filter((g) => s.league === 'all' || g.league === s.league)
    .filter((g) => !needle || [g.home.name, g.away.name, g.home.abbr, g.away.abbr].some((x) => x?.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.modeled) - Number(a.modeled) || (a.start ?? '').localeCompare(b.start ?? ''))
  const edges = (slate.data?.game_edges ?? []).filter((e) => s.league === 'all' || e.league === s.league)
  const verdicts = Object.entries(health.data?.games ?? {})

  return (
    <>
      <PageHead title="Game Simulations" sub="Win probabilities, projected scores and every market line. Model numbers where a model exists, market no-vig everywhere else." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={s.league} onChange={(v) => setSettings({ league: v })}
          options={[{ value: 'all', label: 'All', count: dayGames.length },
            ...Object.keys(LEAGUE_NAME).map((l) => ({ value: l, label: LEAGUE_NAME[l], count: counts[l] ?? 0, disabled: !counts[l] }))]} />
        {days.length > 1 && <Segmented value={activeDay} onChange={setDay} options={days.map((d) => ({ value: d, label: dayLabel(d, today) }))} />}
        <input className="input w-56 max-sm:w-full" placeholder="Team" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {verdicts.length > 0 && (
        <div className="card mb-4 border-warn/30 bg-warn-soft px-4 py-3 text-[12.5px] text-warn">
          Honest note: in walk-forward backtests the game-line models do not beat the closing market yet
          ({verdicts.filter(([, v]) => v.verdict === 'no_edge').length} of {verdicts.length} markets show no edge).
          Treat model win chances here as a second opinion, not a bet signal. <Link className="underline" to="/health">See model health</Link>.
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
          <CardHead title="Model vs market on game lines" sub="largest gaps first · not recommended bets (see note above)" />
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
