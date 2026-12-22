import { Link, useNavigate } from 'react-router'
import { addBet } from '../lib/bets'
import { useData } from '../lib/data'
import { dayLabel, todayET, evTone, fmtOdds, pct, pts, sideLabel, signedPct, timeET, units } from '../lib/format'
import { kellyUnits } from '../lib/odds'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'
import { Distribution, LogBars } from './charts'
import { SlipToggle } from './edge'
import { legFromPick } from '../lib/slip'
import { hitRate, inRange, matchesOffer, recentValues, samePlayer, validPrice } from '../lib/markets'
import { ICheckSm, IX } from './icons'
import { Book, ErrorNote, Grade, PlayerLink, Stat, TeamBadge } from './ui'

function stakeFor(p: Pick, s: ReturnType<typeof useSettings>): number | null {
  if (!validPrice(p.price) || !inRange(p.ev) || !(s.unitPct > 0) || !(s.bankroll > 0)) return null
  if (s.stakeMode === 'flat') return s.flatUnits
  return kellyUnits(p.p, p.price, s.kellyFraction, s.maxBetPct, s.unitPct)
}

export default function PickDetail({ pick, onClose }: { pick: Pick | null; onClose?: () => void }) {
  const s = useSettings()
  const nav = useNavigate()
  const props = useData(pick ? (`props/${pick.league}` as const) : null)
  if (!pick) return <div className="card p-6 text-center text-[13px] text-muted">Select a pick to see the full breakdown.</div>
  const player = props.data?.players.find((pl) => samePlayer(pl, pick.player_id, pick.league, pick.game_id))
  const stat = player?.stats[pick.stat]
  const offer = stat?.offers.find((o) => matchesOffer(o, pick.book, pick.line, pick.side, pick.price))
  const pOver = offer?.p_model_raw
  const stake = stakeFor(pick, s)
  const logStake = stake == null ? 0 : Math.round(stake * 100) / 100
  const canLog = validPrice(pick.price) && Number.isFinite(logStake) && logStake > 0
  const teamMeta = props.data?.team_meta[pick.team_id]
  const log = stat?.log ?? []
  const hits = (n: number) => hitRate(recentValues(log, n), pick.line, pick.side)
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
              <PlayerLink pick={pick}>{pick.player}</PlayerLink>
            </b>
            <small className="block text-[11px] text-muted" title={`${pick.team} vs ${pick.opp}`}>{teamMeta?.abbr ?? pick.team} vs {props.data?.team_meta[pick.opp_id]?.abbr ?? pick.opp} · {dayLabel(pick.day)} {timeET(pick.start)}</small>
          </div>
          <span className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
            <Grade g={pick.grade} big={pick.grade !== '?'} />
            {onClose && <button aria-label="Close" className="btn h-9 w-9 p-0 xl:hidden" onClick={onClose}><IX /></button>}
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
      {props.error && <ErrorNote error={props.error} />}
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
      {pick.proj != null && pick.proj > 0 && pOver != null && (
        <div className="border-b border-line px-4 py-3.5">
          <h3 className="mb-1 flex text-[12px] font-semibold text-ink-2">Raw model<span className="ml-auto font-normal text-muted">Approximate distribution</span></h3>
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
      <div className="flex flex-wrap gap-2 p-4">
        <SlipToggle leg={legFromPick(pick)} />
        <button className="btn flex-1" disabled={!validPrice(pick.price) || !inRange(pick.ev)} onClick={() => nav(`/cards?pick=${encodeURIComponent(pick.id)}`)}>Pick card</button>
        <button className="btn btn-primary flex-1" disabled={!canLog}
          onClick={() => {
            addBet({
              date: pick.day ?? todayET(), league: pick.league,
              desc: `${pick.player} ${pick.side} ${pick.line} ${pick.label}`, market: pick.label, book: pick.book,
              odds: pick.price!, stake: logStake, closeOdds: null, closeOppOdds: null,
              result: 'pending', modelP: pick.p, source: 'pick',
            })
            nav('/bankroll')
          }}>
          Add to tracker
        </button>
      </div>
      <p className="px-4 pb-4 text-[11.5px] text-muted">
        {stake != null ? 'Tracker amount ' + units(stake, 2).replace('+', '') + ' from your settings. ' : 'No stake estimate for this line. '}
        Model estimates can be wrong. <Link className="underline" to="/record">See the track record</Link>.
      </p>
    </aside>
  )
}
