import { Link, useNavigate } from 'react-router'
import { addBet } from '../lib/bets'
import { useData } from '../lib/data'
import { dayLabel, evTone, fmtOdds, pct, pts, sideLabel, signedPct, timeET, units } from '../lib/format'
import { kellyUnits } from '../lib/odds'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'
import { Distribution, LogBars } from './charts'
import { legFromPick, SlipToggle } from './edge'
import { ICheckSm, IX } from './icons'
import { Book, Grade, PlayerLink, Stat, TeamBadge } from './ui'

export function stakeFor(p: Pick, s: ReturnType<typeof useSettings>): number | null {
  if (p.price == null) return null
  if (s.stakeMode === 'flat') return s.flatUnits
  return kellyUnits(p.p, p.price, s.kellyFraction, s.maxBetPct, s.unitPct)
}

export function PickDetail({ pick, onClose }: { pick: Pick | null; onClose?: () => void }) {
  const s = useSettings()
  const nav = useNavigate()
  const props = useData(pick ? (`props/${pick.league}` as const) : null)
  if (!pick) return <div className="card p-6 text-center text-[13px] text-muted">Select a pick to see the full breakdown.</div>
  const player = props.data?.players.find((pl) => pl.player_id === pick.player_id && `${pick.league}:${pl.game_id}` === pick.game_id)
  const stat = player?.stats[pick.stat]
  const offer = stat?.offers.find((o) => o.line === pick.line) ?? stat?.offers[0]
  const pOver = offer?.p_model_raw ?? (pick.side === 'over' ? pick.p : 1 - pick.p)
  const stake = stakeFor(pick, s)
  const teamMeta = props.data?.team_meta[pick.team_id]
  const log = stat?.log ?? []
  const hits = (n: number) => {
    const v = log.slice(-n).filter((e) => e[2] != null).map((e) => e[2] as number)
    if (!v.length) return null
    return { hit: v.filter((x) => (pick.side === 'over' ? x > pick.line : x < pick.line)).length, n: v.length }
  }
  return (
    <aside className="card overflow-hidden">
      <div className="num flex items-center justify-between border-b border-line bg-surface-2 px-4 py-3 text-[10px] uppercase tracking-[.12em] text-muted">
        Player analysis <span>{pick.league} / {pick.stat.replaceAll('_', ' ')}</span>
      </div>
      <div className="p-4">
        <div className="flex items-center gap-3">
          <TeamBadge team={{ abbr: teamMeta?.abbr ?? pick.team.slice(0, 3).toUpperCase(), color: teamMeta?.color }} size={36} />
          <div className="min-w-0">
            <b className="block truncate text-[15px] font-semibold tracking-[-0.01em]">
              <PlayerLink league={pick.league} id={pick.player_id}>{pick.player}</PlayerLink>
            </b>
            <small className="block text-[11px] text-muted" title={`${pick.team} vs ${pick.opp}`}>{teamMeta?.abbr ?? pick.team} vs {props.data?.team_meta[pick.opp_id]?.abbr ?? pick.opp} · {dayLabel(pick.day)} {timeET(pick.start)}</small>
          </div>
          <span className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
            <Grade g={pick.grade} big={pick.grade !== '?'} />
            {onClose && <button aria-label="Close" className="text-muted hover:text-ink xl:hidden" onClick={onClose}><IX /></button>}
          </span>
        </div>
        <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2.5">
          <span className="text-[20px] font-semibold tracking-[-0.02em]">{sideLabel(pick.side)} {pick.line} {pick.label}</span>
          <span className="num text-muted">{fmtOdds(pick.price, s.odds)} · <Book name={pick.book} /></span>
        </div>
        {pick.status && pick.status !== 'Active' && <p className="mt-1 text-[12px] text-warn">Status: {pick.status}</p>}
      </div>
      <div className="grid grid-cols-3 border-y border-line [&>*:nth-child(-n+3)]:border-b [&>*]:border-line [&>*:not(:nth-child(3n))]:border-r">
        <Stat label="Model" value={pct(pick.p)} />
        <Stat label="Market no-vig" value={pct(pick.p_nv)} />
        <Stat label="Edge" value={pts(pick.p_nv != null ? pick.p - pick.p_nv : null)} tone="text-ink-2" />
        <Stat label="Projection" value={pick.proj ?? '—'} />
        <Stat label="Expected value" value={signedPct(pick.ev)} tone={evTone(pick.ev)} />
        <Stat label={s.stakeMode === 'flat' ? 'Flat stake' : `${s.kellyFraction === 0.25 ? '¼' : s.kellyFraction} Kelly stake`}
          value={stake == null ? '—' : `${stake.toFixed(2)}u`} />
      </div>
      {log.length > 0 && (
        <div className="border-b border-line px-4 py-3.5">
          <h3 className="mb-2 flex flex-wrap items-center gap-1 text-[12px] font-semibold text-ink-2">
            Recent form
            <span className="num ml-auto text-[10.5px] font-normal text-muted">
              {[5, 10, 20].map((n) => { const h = hits(n); return h ? `L${n} ${h.hit}/${h.n}` : null }).filter(Boolean).join(' · ')}
            </span>
          </h3>
          <LogBars log={log.slice(-15)} line={pick.line} side={pick.side} height={120} />
        </div>
      )}
      {pick.proj != null && pick.proj > 0 && (
        <div className="border-b border-line px-4 py-3.5">
          <h3 className="mb-1 flex text-[12px] font-semibold text-ink-2">Model distribution<span className="ml-auto font-normal text-muted">fitted to the model's own chance</span></h3>
          <Distribution proj={pick.proj} line={pick.line} pOver={pOver} side={pick.side} />
        </div>
      )}
      <div className="border-b border-line px-4 py-3.5">
        <h3 className="mb-2 flex text-[12px] font-semibold text-ink-2">Why this pick<span className="ml-auto font-normal text-muted">from the model's inputs</span></h3>
        <ul className="grid gap-1.5 text-[12.5px] text-ink-2">
          {pick.why.pro.map((t) => <li key={t} className="flex gap-2"><ICheckSm className="mt-0.5 flex-none text-ink-2" width={14} height={14} />{t}</li>)}
          {pick.why.con.map((t) => <li key={t} className="flex gap-2"><IX className="mt-0.5 flex-none text-neg" width={14} height={14} />{t}</li>)}
        </ul>
      </div>
      <div className="border-b border-line px-4 py-3.5 text-[12.5px]">
        <h3 className="mb-2 text-[12px] font-semibold text-ink-2">Line and price</h3>
        <div className="grid grid-cols-2 gap-y-1.5 text-ink-2">
          <span>Open line</span><span className="num text-right">{pick.open_line ?? '—'}</span>
          <span>Current line</span><span className="num text-right">{pick.line} at {fmtOdds(pick.price, s.odds)}</span>
          <span>Fair price (model)</span><span className="num text-right">{fmtOdds(pick.fair, s.odds)}</span>
          {offer && <><span>Other side</span><span className="num text-right">{sideLabel(pick.side === 'over' ? 'under' : 'over')} {fmtOdds(pick.side === 'over' ? offer.under : offer.over, s.odds)}</span></>}
        </div>
      </div>
      <div className="flex gap-2 p-4">
        <SlipToggle leg={legFromPick(pick)} />
        <button className="btn flex-1" onClick={() => nav(`/cards?pick=${encodeURIComponent(pick.id)}`)}>Pick card</button>
        <button className="btn btn-primary flex-1" disabled={pick.price == null}
          onClick={() => {
            addBet({
              date: pick.day ?? new Date().toISOString().slice(0, 10), league: pick.league,
              desc: `${pick.player} ${pick.side} ${pick.line} ${pick.label}`, market: pick.label, book: pick.book,
              odds: pick.price!, stake: Math.round((stake ?? 1) * 100) / 100, closeOdds: null, closeOppOdds: null,
              result: 'pending', modelP: pick.p, source: 'pick',
            })
            nav('/bankroll')
          }}>
          Add to tracker
        </button>
      </div>
      <p className="px-4 pb-4 text-[11.5px] text-muted">
        {pick.grade === '?' ? 'The model is more than 6% away from the market here. Edges this big lost money live, usually because the market knew news first. Check injuries and lineups before betting.' : `Grade ${pick.grade} picks:`} See every grade's real results on <Link className="text-brand" to="/record">Track Record</Link>.
        {stake != null && ` Suggested stake ${units(stake, 2).replace('+', '')} with your settings.`}
      </p>
    </aside>
  )
}
