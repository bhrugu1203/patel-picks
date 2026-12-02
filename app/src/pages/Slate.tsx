import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { GameCard } from '../components/GameCard'
import { PickDetail } from '../components/PickDetail'
import { PickTable } from '../components/PickTable'
import { PickGate } from '../components/Shell'
import { Card, CardHead, cx, ErrorNote, Kpi, Loading, PageHead, Segmented, Sparkline } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, LEAGUE_NAME, longDate, pct, timeET, todayET, units } from '../lib/format'
import { setSettings, useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'

type Market = 'all' | 'value' | 'likely'

export default function Slate() {
  const s = useSettings()
  const slate = useData('slate')
  const meta = useData('meta')
  const record = useData('record')
  const [day, setDay] = useState<string | null>(null)
  const [market, setMarket] = useState<Market>('all')
  const [sel, setSel] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const today = todayET()

  const days = useMemo(() => {
    const set = new Set<string>()
    for (const g of slate.data?.games ?? []) if (g.day && g.day >= today) set.add(g.day)
    return [...set].sort().slice(0, 4)
  }, [slate.data, today])
  const activeDay = day ?? days[0] ?? today

  const leaguePicks = (list: Pick[]) => list.filter((p) => (s.league === 'all' || p.league === s.league) && p.day === activeDay)
  const picks = useMemo(() => {
    if (!slate.data) return []
    if (market === 'likely') return leaguePicks(slate.data.likely)
    // believable edges first; '?' (more than 6% from the market) lost live, so it sinks to the bottom
    const base = leaguePicks(slate.data.picks).filter((p) => (p.ev ?? 0) >= s.evMin)
      .sort((a, b) => Number(a.grade === '?') - Number(b.grade === '?'))
    return market === 'value' ? base.filter((p) => p.grade === 'A') : base
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slate.data, market, s.league, s.evMin, activeDay])

  useEffect(() => {
    if (!picks.find((p) => p.id === sel)) setSel(picks[0]?.id ?? null)
  }, [picks, sel])

  if (slate.error) return <ErrorNote error={slate.error} />
  const games = (slate.data?.games ?? []).filter((g) => g.day === activeDay && (s.league === 'all' || g.league === s.league))
  const counts: Record<string, number> = {}
  for (const g of (slate.data?.games ?? []).filter((x) => x.day === activeDay)) counts[g.league] = (counts[g.league] ?? 0) + 1
  const leagues = (meta.data?.leagues ?? []).map((l) => ({ value: l.key, label: l.name, count: counts[l.key] ?? 0, disabled: !counts[l.key] }))
  const allPositive = (slate.data?.picks ?? []).filter((p) => p.day === activeDay && (p.ev ?? 0) >= s.evMin)
  const ov = record.data?.overall
  const byDay = [...(record.data?.by_day ?? [])].reverse()
  const cum = byDay.reduce<number[]>((acc, d) => [...acc, (acc.at(-1) ?? 0) + (d.units ?? 0)], [])
  const selected = picks.find((p) => p.id === sel) ?? null
  const potd = slate.data?.potd?.[s.league === 'all' ? 'all' : (s.league as 'nba')]

  return (
    <>
      <PageHead
        title="Today's Slate"
        sub={<>{longDate(activeDay)} · {games.length} games{s.league !== 'all' ? ` in ${LEAGUE_NAME[s.league]}` : ' across all leagues'} · {meta.data?.model.name ?? ''}{meta.data ? ` · updated ${timeET(meta.data.generated)} ET` : ''}</>}
        actions={<>
          <Link to="/props" className="btn">Explore props</Link>
          <Link to="/bankroll" className="btn btn-primary">Log a bet</Link>
        </>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={s.league} onChange={(v) => setSettings({ league: v })}
          options={[{ value: 'all', label: 'All', count: Object.values(counts).reduce((a, b) => a + b, 0) }, ...leagues]} />
        {days.length > 1 && (
          <Segmented value={activeDay} onChange={setDay} options={days.map((d) => ({ value: d, label: dayLabel(d, today) }))} />
        )}
      </div>

      <div className="mb-4 grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:gap-2">
        <Kpi label="+EV opportunities" value={allPositive.length}
          foot={<>EV ≥ {pct(s.evMin, 0)} · <span className="text-pos">{allPositive.filter((p) => p.grade === 'A').length} grade A</span></>} />
        <Kpi label="Beat the closing line" value={pct(ov?.clv_beat)} tone={ov?.clv_beat != null && ov.clv_beat > 0.5 ? 'pos' : null}
          hint="Share of posted best bets whose price or line was better than the closing number. Above 50% is a sign of a real edge."
          foot="Best bets, season to date" />
        <Kpi label="Best bets · units" value={units(ov?.units)} tone={(ov?.units ?? 0) >= 0 ? 'pos' : 'neg'}
          foot={<>ROI <span className={cx('num', (ov?.roi ?? 0) >= 0 ? 'text-pos' : 'text-neg')}>{pct(ov?.roi)}</span> · 1u flat</>}
          spark={<Sparkline values={cum.slice(-30)} />} />
        <Kpi label="Best bets · record" value={ov ? `${ov.wins}–${ov.losses}${ov.pushes ? `–${ov.pushes}` : ''}` : '—'}
          foot={<>Hit rate {pct(ov?.hit)} · <Link className="text-brand" to="/record">full record</Link></>} />
      </div>

      <PickGate>
        {potd && potd.day === activeDay && (
          <button onClick={() => { setSel(potd.id); setMarket('all') }}
            className="card mb-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left transition-colors hover:border-line-2">
            <span className="rounded bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">Play of the day</span>
            <b className="font-semibold">{potd.player}</b>
            <span className="text-ink-2">{potd.side === 'over' ? 'Over' : 'Under'} {potd.line} {potd.label}</span>
            <span className="text-[12px] text-muted">locked for the day · model {pct(potd.p)}</span>
          </button>
        )}
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_360px] [&>*]:min-w-0">
          <Card>
            <CardHead title="Top edges" sub={market === 'likely' ? 'most likely to hit' : 'sorted by expected value'}
              right={(['all', 'value', 'likely'] as Market[]).map((m) => (
                <button key={m} className={cx('chip', market === m && 'chip-on')} onClick={() => setMarket(m)}>
                  {m === 'all' ? `EV ≥ ${pct(s.evMin, 0)}` : m === 'value' ? 'Grade A only' : 'Most likely'}
                </button>
              ))} />
            {slate.loading ? <Loading /> : (
              <PickTable picks={picks} selected={sel} onSelect={(p) => { setSel(p.id); setMobileOpen(true) }}
                emptyText={`No ${s.league === 'all' ? '' : LEAGUE_NAME[s.league] + ' '}picks above ${pct(s.evMin, 0)} EV for ${dayLabel(activeDay, today).toLowerCase()}.`} />
            )}
          </Card>
          <div className="sticky top-[68px] max-lg:hidden"><PickDetail pick={selected} /></div>
        </div>
        {mobileOpen && selected && (
          <div className="fixed inset-0 z-40 overflow-y-auto bg-bg/95 p-3 pb-24 backdrop-blur lg:hidden">
            <PickDetail pick={selected} onClose={() => setMobileOpen(false)} />
          </div>
        )}
      </PickGate>

      <div className="mb-1 mt-7 flex items-center gap-3">
        <h2 className="text-[14px] font-semibold">Games</h2>
        <span className="text-[12px] text-muted">model projections where available, market odds everywhere</span>
        <Link to="/games" className="chip ml-auto">All games</Link>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
        {games.filter((g) => g.modeled || g.lines.ml_home != null).slice(0, 9).map((g) => <GameCard key={g.id} g={g} />)}
      </div>
    </>
  )
}
