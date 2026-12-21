import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { IGrid, IChart, IChevron } from '../components/icons'
import { GameCard } from '../components/GameCard'
import { PickDetail } from '../components/PickDetail'
import { EdgeCard, useLogs } from '../components/edge'
import { PickTable } from '../components/PickTable'
import { PickGate } from '../components/Shell'
import { Card, ErrorNote, Loading } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, LEAGUE_NAME, longDate, pct, todayET, units } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'

type Market = 'all' | 'value' | 'likely'

export default function Slate() {
  const s = useSettings()
  const [params] = useSearchParams()
  const positive = params.get('ev') === 'positive'
  const slate = useData('slate')
  const record = useData('record')
  const [day, setDay] = useState<string | null>(null)
  const [market, setMarket] = useState<Market>('all')
  const [sel, setSel] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [view, setView] = useState<'cards' | 'table'>('table')
  const logs = useLogs()
  const today = todayET()

  const days = useMemo(() => {
    const set = new Set<string>()
    // only days the chosen sport actually plays, so NFL opens on Sunday rather than an empty Saturday
    for (const g of slate.data?.games ?? []) {
      if (g.day && g.day >= today && (s.league === 'all' || g.league === s.league)) set.add(g.day)
    }
    return [...set].sort().slice(0, 4)
  }, [slate.data, today, s.league])
  const activeDay = day && days.includes(day) ? day : days[0] ?? today

  const leaguePicks = (list: Pick[]) => list.filter((p) => (s.league === 'all' || p.league === s.league) && p.day === activeDay && (!positive || (p.ev ?? 0) > 0))
  const picks = useMemo(() => {
    if (!slate.data) return []
    if (market === 'likely') return leaguePicks(slate.data.likely)
    // believable edges first; '?' (more than 6% from the market) lost live, so it sinks to the bottom
    const base = leaguePicks(slate.data.picks).filter((p) => (p.ev ?? 0) >= (positive ? 0 : s.evMin))
      .sort((a, b) => Number(a.grade === '?') - Number(b.grade === '?'))
    return market === 'value' ? base.filter((p) => p.grade === 'A') : base
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slate.data, market, s.league, s.evMin, activeDay, positive])

  if (slate.error) return <ErrorNote error={slate.error} />
  const games = (slate.data?.games ?? []).filter((g) => g.day === activeDay && (s.league === 'all' || g.league === s.league))
  const allPositive = leaguePicks(slate.data?.picks ?? []).filter((p) => (p.ev ?? 0) >= (positive ? 0 : s.evMin))
  const ov = record.data?.overall
  const selected = picks.find((p) => p.id === sel) ?? picks[0] ?? null
  const teams = new Map<string, { abbr: string | null; color: string | null }>()
  for (const g of slate.data?.games ?? []) { teams.set(`${g.league}|${g.home.id}`, g.home); teams.set(`${g.league}|${g.away.id}`, g.away) }
  const pickEl = (p: Pick) => { setSel(p.id); setMobileOpen(true) }
  const potd = slate.data?.potd?.[s.league === 'all' ? 'all' : (s.league as 'nba')]

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight">Market board</h1>
          <p className="mt-1 text-xs text-muted">{longDate(activeDay)} · {games.length} games · {allPositive.length} qualifying props</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input text-xs" aria-label="Game day" value={activeDay} onChange={(e) => setDay(e.target.value)}>
            {(days.length ? days : [today]).map((d) => <option key={d} value={d}>{dayLabel(d, today)}</option>)}
          </select>
          <Link to="/props" className="btn btn-primary whitespace-nowrap">Explore props <IChevron width={14} /></Link>
        </div>
      </div>
      <Link to="/record" className="desk-strip">
        <span className="inline-flex items-center gap-2 text-ink"><IChart /> Best bets</span>
        <span>Record <b>{ov ? `${ov.wins}–${ov.losses}` : '—'}</b></span>
        <span>Units <b className={(ov?.units ?? 0) < 0 ? 'text-neg' : ''}>{units(ov?.units)}</b></span>
        <span>ROI <b className={(ov?.roi ?? 0) < 0 ? 'text-neg' : ''}>{pct(ov?.roi)}</b></span>
        <span>Beat close <b>{pct(ov?.clv_beat)}</b></span>
        <IChevron className="ml-auto" />
      </Link>
      <PickGate>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px] [&>*]:min-w-0">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3">
              <div className="flex items-center gap-4">
                {(['all', 'value', 'likely'] as Market[]).map((m) => (
                  <button key={m} className="desk-tab" aria-pressed={market === m} onClick={() => setMarket(m)}>
                    {m === 'all' ? (positive ? '+EV' : `EV ≥ ${pct(s.evMin, 0)}`) : m === 'value' ? 'Grade A' : 'Most likely'}
                    {market === m && <span className="num ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px]">{picks.length}</span>}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <button className="desk-view" title="Table" aria-label="Table" aria-pressed={view === 'table'} onClick={() => setView('table')}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 3h14M1 8h14M1 13h14" /></svg>
                </button>
                <button className="desk-view" title="Cards" aria-label="Cards" aria-pressed={view === 'cards'} onClick={() => setView('cards')}><IGrid /></button>
              </div>
            </div>
            {slate.loading ? <Loading /> : view === 'table' ? (
              <div>
                <PickTable logs={logs} picks={picks} selected={selected?.id} onSelect={pickEl}
                  emptyText={`No ${s.league === 'all' ? '' : LEAGUE_NAME[s.league] + ' '}picks above ${pct(positive ? 0 : s.evMin, 0)} EV for ${dayLabel(activeDay, today).toLowerCase()}.`} />
              </div>
            ) : null}
            {!slate.loading && view === 'cards' && (
              <div className="grid gap-2.5 p-3 grid-cols-[repeat(auto-fit,minmax(min(100%,270px),1fr))]">
                {picks.slice(0, 40).map((p) => (
                  <EdgeCard key={p.id} pick={p} log={logs.get(`${p.league}|${p.player_id}|${p.stat}`)} teams={teams}
                    selected={p.id === selected?.id} onSelect={() => pickEl(p)} />
                ))}
                {!picks.length && <p className="col-span-full px-3 py-10 text-center text-[12.5px] text-muted">No {s.league === 'all' ? '' : LEAGUE_NAME[s.league] + ' '}picks above {pct(positive ? 0 : s.evMin, 0)} EV for {dayLabel(activeDay, today).toLowerCase()}.</p>}
                {picks.length > 40 && <p className="col-span-full text-center text-[11.5px] text-muted">Showing the top 40 of {picks.length}. Switch to Table to see them all.</p>}
              </div>
            )}
            {potd && potd.day === activeDay && (!positive || (potd.ev ?? 0) > 0) && (
              <Link to={`/player/${potd.league}/${potd.player_id}?stat=${potd.stat}`}
                className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-4 py-3 text-xs text-ink-2 hover:bg-surface-3">
                <span className="num text-[10px] uppercase tracking-wider text-muted">Daily pick</span>
                <strong>{potd.player}</strong> {potd.side} {potd.line} {potd.label} <IChevron className="ml-auto" />
              </Link>
            )}
          </Card>
          <div className="sticky top-[108px] max-xl:hidden"><PickDetail pick={selected} /></div>
        </div>
        {mobileOpen && selected && (
          <div className="fixed inset-0 z-40 overflow-y-auto bg-bg/95 p-3 pb-24 backdrop-blur xl:hidden">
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
