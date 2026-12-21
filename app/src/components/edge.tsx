import { cx } from '../lib/styles'
import { useState } from 'react'
import { Link } from 'react-router'
import { useBoard } from '../lib/data'
import { useNow } from '../lib/time'
import { bookAbbr, bookName, hitRate, validPrice } from '../lib/markets'
import { FormBar, MarketPill } from './Market'
import { evTone, fmtOdds, LEAGUE_NAME, pct, signedPct, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import { clearSlip, legFromPick, MAX_LEGS, mergedSlip, quote, removeLeg, sameQuote, staleLeg, type SlipLeg, toggleLeg, useSlip } from '../lib/slip'
import type { Pick } from '../lib/types'
import { IX } from './icons'
import { Grade, PlayerLink, TeamBadge } from './ui'

/** Recent hit-rate pill: green at 60%+, coral at 40% or less. */
export function HitPill({ rate, n, label = 'HIT' }: { rate: number | null; n: number; label?: string }) {
  if (rate == null) return null
  const tone = rate >= 0.6 ? 'pill-pos' : rate <= 0.4 ? 'pill-neg' : 'pill-mid'
  return (
    <span className={cx('num inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.04em]', tone)}
      title={`Cleared this line in ${Math.round(rate * n)} of the last ${n} games`}>
      {Math.round(rate * 100)}%<span className="font-medium opacity-70">L{n} {label}</span>
    </span>
  )
}

/** Segmented confidence meter, 0–100. */
export function ConfMeter({ value }: { value: number | null }) {
  if (value == null) return null
  const on = Math.round(value / 20)
  return (
    <span className="inline-flex items-center gap-1.5" title={`Model confidence ${Math.round(value)}/100: how much data and agreement sits behind this number`}>
      <span className="flex gap-[2px]">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} className={cx('block h-[9px] w-[4px] rounded-[1px] transition-colors', i < on ? 'bg-ink-2' : 'bg-line-2')} />
        ))}
      </span>
      <span className="num text-[10.5px] text-muted">{Math.round(value)}</span>
    </span>
  )
}

/** Mini game-log bars against the line: brighter bars cleared the line. */
export function LogSpark({ values, line, side, w = 120, h = 34 }: { values: number[] | undefined; line: number; side: 'over' | 'under'; w?: number; h?: number }) {
  if (!values?.length) return <span className="block text-[10.5px] text-muted" style={{ width: w }}>no game log yet</span>
  const mx = Math.max(line * 1.5, ...values, 1)
  const bw = w / values.length
  const y = (v: number) => h - (v / mx) * (h - 2)
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Last ${values.length} games: ${values.join(', ')}; line ${line}`}>
      {values.map((v, i) => {
        const good = side === 'over' ? v > line : v < line
        return <rect key={i} x={i * bw + 1} y={y(v)} width={Math.max(bw - 2, 1)} height={Math.max(h - y(v), 1)} rx={1}
          fill={good ? 'var(--text-2)' : 'var(--muted)'} fillOpacity={good ? 0.9 : 0.32} />
      })}
      <line x1={0} x2={w} y1={y(line)} y2={y(line)} stroke="var(--text-2)" strokeDasharray="3 2" strokeWidth={1} />
    </svg>
  )
}

export function SlipToggle({ leg, compact }: { leg: SlipLeg; compact?: boolean }) {
  const slip = useSlip()
  const { meta } = useBoard()
  const current = { ...leg, version: leg.version ?? meta?.generated }
  const on = slip.some((l) => sameQuote(l, current))
  const full = mergedSlip(slip, [current]).length > MAX_LEGS
  const unpriced = !bookName(leg.book) || !validPrice(leg.price)
  const label = full ? 'Slip full' : unpriced ? 'No price' : on ? 'Remove from slip' : 'Add to slip'
  return (
    <button type="button" aria-pressed={on} aria-label={label + ' · ' + leg.player + ' ' + leg.label} disabled={full || unpriced} onClick={(e) => { e.stopPropagation(); toggleLeg(current) }}
      className={cx('btn btn-slip', on && 'on')} title={label}>
      {full || unpriced ? label : on ? '✓ On slip' : compact ? '+ Slip' : '+ Add to slip'}
    </button>
  )
}

/** A single prop as a terminal "edge card". */
export function EdgeCard({ pick, log, selected, onSelect, teams }: {
  pick: Pick; log: number[] | undefined; selected?: boolean; onSelect?: () => void
  teams: Map<string, { abbr: string | null; color: string | null }>
}) {
  const s = useSettings()
  const slip = useSlip()
  const { meta } = useBoard()
  const selectedLeg = { ...legFromPick(pick), version: meta?.generated }
  const active = slip.some((l) => sameQuote(l, selectedLeg))
  const hr = hitRate(log, pick.line, pick.side)
  const l10 = hr ?? (pick.hit_l10 && pick.hit_l10.n
    ? { rate: (pick.side === 'over' ? pick.hit_l10.over : pick.hit_l10.n - pick.hit_l10.over) / pick.hit_l10.n, n: pick.hit_l10.n, hit: 0 }
    : null)
  const t = teams.get(`${pick.league}|${pick.team_id}`) ?? { abbr: pick.team.slice(0, 3).toUpperCase(), color: null }
  const edge = pick.p_nv != null ? pick.p - pick.p_nv : null
  return (
    <article onClick={onSelect}
      className={cx('card card-hover rise-in relative min-w-0 cursor-pointer p-3', active && 'card-active', selected && !active && 'border-brand/40')}>
      <div className="flex items-center gap-2.5">
        <TeamBadge team={t} size={32} />
        <div className="min-w-0 flex-1">
          <b className="block truncate font-semibold"><PlayerLink pick={pick}>{pick.player}</PlayerLink></b>
          <p className="truncate text-[11px] text-muted">{LEAGUE_NAME[pick.league]} · vs {pick.opp.split(' ').slice(-1)[0]} · {timeET(pick.start)}</p>
        </div>
        <div className="text-right">
          <span className={cx('num block text-[15px] font-semibold', evTone(pick.ev))}>{signedPct(pick.ev)}</span>
          <span className="num block text-[10px] text-muted">EV</span>
        </div>
      </div>
      <div className="my-3 flex flex-wrap items-center justify-between gap-2">
        <button onClick={(event) => { event.stopPropagation(); onSelect?.() }} aria-label={`Inspect ${pick.player} ${pick.label}`}>
          <MarketPill {...pick} odds={fmtOdds(pick.price, s.odds)} />
        </button>
        <Grade g={pick.grade} />
      </div>
      <div className="grid grid-cols-3 border-y border-line py-2 text-center">
        <span><span className="block text-[11px] text-muted">Model</span><b className="num text-xs">{pct(pick.p)}</b></span>
        <span className="border-x border-line"><span className="block text-[11px] text-muted">No-vig</span><b className="num text-xs">{pct(pick.p_nv)}</b></span>
        <span><span className="block text-[11px] text-muted">Edge (pp)</span><b className="num text-xs">{edge == null ? '—' : `${edge > 0 ? '+' : ''}${(edge * 100).toFixed(1)}`}</b></span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <FormBar rate={l10?.rate} n={l10?.n} />
        <ConfMeter value={pick.conf} />
        <SlipToggle leg={selectedLeg} compact />
      </div>
    </article>
  )
}

/** Sticky glass slip: bottom-right dock on desktop, collapsible bottom drawer on phones. */
export function SlipDock() {
  const slip = useSlip()
  const s = useSettings()
  const [open, setOpen] = useState(false)
  const [stake, setStake] = useState('10')
  const { meta } = useBoard()
  const now = useNow()
  if (!slip.length) return null
  const q = quote(slip, now, meta?.generated)
  const payout = q.decimal && Number(stake) > 0 && Number.isFinite(Number(stake) * q.decimal) ? Number(stake) * q.decimal : null
  return (
    <div className={cx('glass fixed z-40 overflow-hidden rounded-xl transition-[max-height,transform] duration-300 ease-out',
      'right-5 bottom-5 w-[340px] max-lg:inset-x-2 max-lg:bottom-[calc(64px+env(safe-area-inset-bottom))] max-lg:w-auto',
      open ? 'max-h-[min(75dvh,calc(100dvh-100px))]' : 'max-h-[54px]')}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); e.currentTarget.querySelector('button')?.focus() } }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex h-[54px] w-full items-center gap-2.5 px-4 text-left">
        <span className="grid size-4 place-items-center text-muted">∑</span>
        <span className="display text-[13.5px] font-semibold">Your slip</span>
        <span key={slip.length} className="num tick-in rounded-full bg-surface-3 px-1.5 text-[11px] font-semibold text-ink">{slip.length}</span>
        <span key={q.american ?? 0} className="num tick-in ml-auto text-[14px] font-semibold">{q.american != null ? fmtOdds(Math.round(q.american), s.odds) : '—'}</span>
        <span className={cx('text-[11px] text-muted transition-transform', open ? 'rotate-180' : '')}>▲</span>
      </button>
      <div hidden={!open} className="max-h-[min(calc(75dvh-54px),calc(100dvh-154px))] overflow-y-auto overscroll-contain border-t border-line">
        <ul className="divide-y divide-line">
          {slip.map((l) => (
            <li key={l.id} className="rise-in flex items-center gap-2 px-4 py-2">
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[12.5px] font-semibold">{l.player}</b>
                <small className="block text-[10px] text-muted">{bookAbbr(l.book)}{staleLeg(l, now, meta?.generated) && ' · Old quote'}</small>
                <span className="block truncate text-[11px] text-muted">{l.side === 'over' ? 'Over' : 'Under'} {l.line} {l.label}</span>
              </div>
              <span className="num text-[11.5px] text-muted">{pct(l.p, 0)}</span>
              <span className="num w-12 text-right text-[12px]">{fmtOdds(l.price, s.odds)}</span>
              <button type="button" onClick={() => removeLeg(l.id)} aria-label={`Remove ${l.player}`} className="grid h-8 w-8 place-items-center rounded text-muted hover:bg-surface-3 hover:text-neg"><IX width={12} height={12} /></button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-3 border-y border-line text-center">
          <Cell label="Implied" value={pct(q.implied)} />
          <Cell label="Model chance" value={pct(q.model)} className="border-x border-line" />
          <Cell label="EV" value={signedPct(q.ev)} tone={q.ev != null ? (q.ev > 0 ? 'text-pos' : 'text-neg') : ''} />
        </div>
        <div className="flex items-center gap-2 px-4 py-3">
          <label className="flex items-center gap-1.5 text-[12px] text-muted">Test stake $
            <input type="number" min={0.01} step="0.01" inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className="input num h-7 w-16 px-2" />
          </label>
          <span className="ml-auto text-right">
            <span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">Est. return</span>
            <b key={payout ?? 0} className="num tick-in text-[15px]">{payout == null ? '—' : `$${payout.toFixed(2)}`}</b>
          </span>
        </div>
        {q.decimal == null && <div role="status" className="px-4 pb-3 text-xs text-muted">
          {q.stale && <p>Remove old quotes or replace them from the current board.</p>}
          {q.mixedBooks && <p>These prices come from different sportsbooks.</p>}
          {q.sameGame && <p>A same-game parlay needs a separate quoted price.</p>}
          {!q.stale && !q.mixedBooks && !q.sameGame && <p>One or more prices are unavailable.</p>}
        </div>}
        <div className="flex items-center gap-2 px-4 pb-3">
          <button type="button" className="btn h-7 text-[11.5px]" onClick={clearSlip}>Clear</button>
          <Link to="/bankroll" onClick={() => setOpen(false)} className="btn h-7 text-[11.5px]">Log a bet</Link>
          <span className="ml-auto text-[10.5px] text-muted">Estimates assume independent legs.</span>
        </div>
      </div>
    </div>
  )
}

function Cell({ label, value, tone, className }: { label: string; value: string; tone?: string; className?: string }) {
  return (
    <div className={cx('px-2 py-2', className)}>
      <span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">{label}</span>
      <b key={value} className={cx('num tick-in text-[13px]', tone)}>{value}</b>
    </div>
  )
}
