import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { IGrid, IChart, IChevron } from '../components/icons'
import { GameCard } from '../components/GameCard'
import { Dialog } from '../components/Dialog'
import { useWideLayout } from '../lib/media'
import { boardView, type DaySelection, type Market } from '../lib/board'
import { playerPath } from '../lib/markets'
import { useNow } from '../lib/time'
import { useLogs, logKey } from '../lib/logs'
import { EdgeCard } from '../components/edge'
import { PickTable } from '../components/PickTable'
import { Card, ErrorNote, Loading } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, LEAGUE_NAME, longDate, pct, todayET, units } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'

const PickDetail = lazy(() => import('../components/PickDetail'))

export default function Slate() {
  const s = useSettings()
  const [params] = useSearchParams()
  const positive = params.get('ev') === 'positive'
  const slate = useData('slate')
  const record = useData('record')
  const [day, setDay] = useState<DaySelection | null>(null)
  const [market, setMarket] = useState<Market>('all')
  const [sel, setSel] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState<string | null>(null)
  const [view, setView] = useState<'cards' | 'table'>('table')
  const wide = useWideLayout()
  const now = useNow()
  const today = todayET(new Date(now))

  const { activeDay, days, picks, qualifying, games } = useMemo(() =>
    boardView(slate.data, s.league, market, s.evMin, positive, now, today, day),
  [slate.data, s.league, market, s.evMin, positive, now, today, day])
  const { logs, error: logError } = useLogs(picks)
  if (slate.error) return <ErrorNote error={slate.error} />
  const ov = record.data?.overall
  const selected = picks.find((p) => p.id === sel) ?? (wide ? picks[0] : null)
  const teams = new Map<string, { abbr: string | null; color: string | null }>()
  for (const g of slate.data?.games ?? []) { teams.set(`${g.league}|${g.home.id}`, g.home); teams.set(`${g.league}|${g.away.id}`, g.away) }
  const pickEl = (p: Pick) => { setSel(p.id); setMobileOpen(wide ? null : p.id) }
  const potd = slate.data?.potd?.[s.league === 'all' ? 'all' : (s.league as 'nba')]

  const emptyText = 'No ' + (s.league === 'all' ? '' : LEAGUE_NAME[s.league] + ' ') +
    (market === 'value' ? 'Grade A ' : '') + 'props match for ' + dayLabel(activeDay, today).toLowerCase() + '.'

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight max-sm:text-[22px]">Market board</h1>
          <p className="mt-1 text-xs text-muted"><span className="max-sm:hidden">{longDate(activeDay)} · </span>{games.length} games · {qualifying.length} qualifying props</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input max-w-36 text-xs max-sm:max-w-32" aria-label="Game day" value={activeDay} onChange={(e) => setDay({ league: s.league, day: e.target.value })}>
            {(days.length ? days : [today]).map((d) => <option key={d} value={d}>{dayLabel(d, today)}</option>)}
          </select>
          <Link to="/props" className="btn btn-primary whitespace-nowrap max-sm:hidden">Explore props <IChevron width={14} /></Link>
        </div>
      </div>
      {record.error ? <ErrorNote error={record.error} /> : <Link to="/record" className="desk-strip" title="Best-bet record">
        <span className="inline-flex items-center gap-2 text-ink"><IChart /> Best bets</span>
        <span>Record <b>{ov ? `${ov.wins}–${ov.losses}` : '—'}</b></span>
        <span>Units <b className={(ov?.units ?? 0) < 0 ? 'text-neg' : ''}>{units(ov?.units)}</b></span>
        <span>ROI <b className={(ov?.roi ?? 0) < 0 ? 'text-neg' : ''}>{pct(ov?.roi)}</b></span>
        <span>Beat close <b>{pct(ov?.clv_beat)}</b></span>
        <IChevron className="ml-auto" />
      </Link>}
      {logError && <ErrorNote error={logError} />}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px] [&>*]:min-w-0">
        <Card className="overflow-hidden">
          <div className="desk-toolbar flex flex-wrap items-center justify-between gap-1 border-b border-line px-3 max-sm:px-2">
            <div className="flex items-center gap-4 max-sm:gap-2.5">
              {(['all', 'value', 'likely'] as Market[]).map((m) => (
                <button key={m} className="desk-tab" aria-pressed={market === m} onClick={() => setMarket(m)}>
                  {m === 'all' ? (positive ? '+EV' : `EV ≥ ${Number((s.evMin * 100).toFixed(2))}%`) : m === 'value' ? 'Grade A' : 'Most likely'}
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
          <div className="border-b border-line px-3 py-1.5 text-[11.5px] text-muted">
            <span className="sm:hidden">{market === 'likely' ? 'Ranked by probability, regardless of return.' : positive ? 'Estimated EV above 0% through 6%.' : '6% EV cap · Higher estimates lost money.'}</span>
            <span className="max-sm:hidden">{market === 'likely' ? 'Ranked by model probability. A high hit chance can still lose money.' :
              (positive ? 'All positive estimates up to 6% EV. The minimum in Settings is off for this view.' :
                'Estimated EV is capped at 6%. Higher estimates lost money in the live sample.')}</span>
          </div>
          {slate.loading ? <Loading /> : view === 'table' ? (
            <div>
              <PickTable logs={logs} picks={picks} selected={selected?.id} onSelect={pickEl}
                emptyText={emptyText} />
            </div>
          ) : null}
          {!slate.loading && view === 'cards' && (
            <div className="grid gap-2.5 p-3 grid-cols-[repeat(auto-fit,minmax(min(100%,270px),1fr))]">
              {picks.slice(0, 40).map((p) => (
                <EdgeCard key={p.id} pick={p} log={logs.get(logKey(p))} teams={teams}
                  selected={p.id === selected?.id} onSelect={() => pickEl(p)} />
              ))}
              {!picks.length && <p className="col-span-full px-3 py-10 text-center text-[12.5px] text-muted">{emptyText}</p>}
              {picks.length > 40 && <p className="col-span-full text-center text-[11.5px] text-muted">Showing the top 40 of {picks.length}. Switch to Table to see them all.</p>}
            </div>
          )}
          {potd && qualifying.some((p) => p.id === potd.id) && (
            <Link to={playerPath(potd)}
              className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-4 py-3 text-xs text-ink-2 hover:bg-surface-3">
              <span className="num text-[10px] uppercase tracking-wider text-muted">Daily pick</span>
              <strong>{potd.player}</strong> {potd.side} {potd.line} {potd.label} <IChevron className="ml-auto" />
            </Link>
          )}
        </Card>
        {wide && <div className="sticky top-[108px]">
          <Suspense fallback={<Card><Loading label="Loading analysis" /></Card>}>
            {slate.loading ? <Card><Loading /></Card> : <PickDetail pick={selected ?? null} />}
          </Suspense>
        </div>}
      </div>
      {!wide && selected && mobileOpen === selected.id && (
        <Dialog label={selected.player + ' analysis'} onClose={() => setMobileOpen(null)} className="w-[min(95vw,470px)]">
          <Suspense fallback={<Loading label="Loading analysis" />}>
            <PickDetail pick={selected} onClose={() => setMobileOpen(null)} />
          </Suspense>
        </Dialog>
      )}

      <div className="mb-1 mt-7 flex items-center gap-3">
        <h2 className="text-[14px] font-semibold">Games</h2>
        <span className="text-[12px] text-muted">Projections and market prices when available</span>
        <Link to="/games" className="chip ml-auto">All games</Link>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
        {games.filter((g) => g.modeled || g.lines.ml_home != null).slice(0, 9).map((g) => <GameCard key={g.id} g={g} />)}
      </div>
    </>
  )
}
