import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useProps } from '../lib/data'
import { fmtOdds, LEAGUE_NAME, pct, signedPct, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import { clearSlip, quote, removeLeg, type SlipLeg, toggleLeg, useSlip } from '../lib/slip'
import type { Pick } from '../lib/types'
import { IX } from './icons'
import { Book, cx, Grade, PlayerLink, TeamBadge } from './ui'

const LOG_LEAGUES = ['nba', 'nhl', 'nfl', 'mlb']

/** Last games per `league|player|stat`, from the published prop files (already cached by the Parlays page). */
export function useLogs(): Map<string, number[]> {
  const files = useProps(LOG_LEAGUES)
  return useMemo(() => {
    const m = new Map<string, number[]>()
    for (const f of files.data) {
      for (const pl of f.players) {
        for (const [stat, sv] of Object.entries(pl.stats)) {
          const v = (sv.log ?? []).map((e) => e[2]).filter((x): x is number => x != null)
          if (v.length) m.set(`${f.league}|${pl.player_id}|${stat}`, v.slice(-10))
        }
      }
    }
    return m
  }, [files.data])
}

/** Share of recent games that cleared the line on this side. */
export function hitRate(values: number[] | undefined, line: number, side: 'over' | 'under') {
  if (!values?.length) return null
  const hit = values.filter((x) => (side === 'over' ? x > line : x < line)).length
  return { hit, n: values.length, rate: hit / values.length }
}

/** Glowing hit-rate pill: green at 60%+, coral at 40% or less. */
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
          <i key={i} className={cx('block h-[9px] w-[4px] rounded-[1px] transition-colors', i < on ? (value >= 60 ? 'bg-pos' : 'bg-brand') : 'bg-line-2')} />
        ))}
      </span>
      <span className="num text-[10.5px] text-muted">{Math.round(value)}</span>
    </span>
  )
}

/** Mini game-log bars against the line: green cleared it on this side, coral did not. */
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
          fill={good ? 'var(--pos)' : 'var(--neg)'} fillOpacity={good ? 0.85 : 0.6} />
      })}
      <line x1={0} x2={w} y1={y(line)} y2={y(line)} stroke="var(--text-2)" strokeDasharray="3 2" strokeWidth={1} />
    </svg>
  )
}

export function legFromPick(p: Pick): SlipLeg {
  return {
    id: p.id, league: p.league, gameId: p.game_id, player: p.player, playerId: p.player_id, stat: p.stat, label: p.label,
    side: p.side, line: p.line, price: p.price, p: p.p, book: p.book,
  }
}

export function SlipToggle({ leg, compact }: { leg: SlipLeg; compact?: boolean }) {
  const slip = useSlip()
  const on = slip.some((l) => l.id === leg.id)
  return (
    <button type="button" aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleLeg(leg) }}
      className={cx('btn btn-slip', on && 'on')} title={on ? 'Remove from your slip' : 'Add to your slip'}>
      {on ? '✓ On slip' : compact ? '+ Slip' : '+ Add to slip'}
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
  const active = slip.some((l) => l.id === pick.id)
  const hr = hitRate(log, pick.line, pick.side)
  const l10 = hr ?? (pick.hit_l10 && pick.hit_l10.n
    ? { rate: (pick.side === 'over' ? pick.hit_l10.over : pick.hit_l10.n - pick.hit_l10.over) / pick.hit_l10.n, n: pick.hit_l10.n, hit: 0 }
    : null)
  const t = teams.get(`${pick.league}|${pick.team_id}`) ?? { abbr: pick.team.slice(0, 3).toUpperCase(), color: null }
  const edge = pick.p_nv != null ? pick.p - pick.p_nv : null
  return (
    <article onClick={onSelect}
      className={cx('card card-hover rise-in relative cursor-pointer overflow-hidden p-3.5', active && 'card-active', selected && !active && 'border-brand/50')}>
      <div className="flex items-start gap-2.5">
        <TeamBadge team={t} size={30} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <b className="truncate text-[13.5px] font-semibold"><PlayerLink league={pick.league} id={pick.player_id}>{pick.player}</PlayerLink></b>
            <span className="num rounded-[3px] bg-surface-3 px-1 text-[9.5px] font-semibold tracking-[0.06em] text-muted">{LEAGUE_NAME[pick.league] ?? pick.league}</span>
          </div>
          <p className="truncate text-[12px] text-ink-2">
            <span className={cx('font-semibold', pick.side === 'over' ? 'text-pos' : 'text-brand')}>{pick.side === 'over' ? 'OVER' : 'UNDER'}</span>
            {' '}<span className="num">{pick.line}</span> {pick.label}
          </p>
          <p className="truncate text-[11px] text-muted">vs {pick.opp.split(' ').slice(-1)[0]} · {timeET(pick.start)}</p>
        </div>
        <div className="text-right">
          <span className={cx('num block text-[17px] font-semibold leading-none tracking-[-0.02em]', (pick.ev ?? 0) > 0 ? 'text-pos' : 'text-muted')}>{signedPct(pick.ev)}</span>
          <span className="num mt-1 block text-[9.5px] uppercase tracking-[0.08em] text-muted">EV</span>
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <LogSpark values={log} line={pick.line} side={pick.side} w={132} h={30} />
        <div className="grid justify-items-end gap-1">
          <HitPill rate={l10?.rate ?? null} n={l10?.n ?? 0} />
          <ConfMeter value={pick.conf} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 border-y border-line py-2 text-center">
        <span><span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">Model</span><b className="num text-[12.5px]">{pct(pick.p, 0)}</b></span>
        <span className="border-x border-line"><span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">Book</span><b className="num text-[12.5px] text-ink-2">{pct(pick.p_nv, 0)}</b></span>
        <span><span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">Edge</span><b className={cx('num text-[12.5px]', edge != null && edge > 0 ? 'text-pos' : 'text-muted')}>{edge == null ? '—' : `${edge > 0 ? '+' : ''}${(edge * 100).toFixed(1)}`}</b></span>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <Book name={pick.book} />
        <span className="num text-[13px] font-semibold">{fmtOdds(pick.price, s.odds)}</span>
        <Grade g={pick.grade} />
        <span className="ml-auto"><SlipToggle leg={legFromPick(pick)} /></span>
      </div>
    </article>
  )
}

/** Sticky glass slip: bottom-right dock on desktop, collapsible bottom drawer on phones. */
export function SlipDock() {
  const slip = useSlip()
  const s = useSettings()
  const [open, setOpen] = useState(false)
  const [stake, setStake] = useState(10)
  if (!slip.length) return null
  const q = quote(slip)
  const payout = q.decimal ? stake * q.decimal : null
  return (
    <div className={cx('glass fixed z-40 overflow-hidden rounded-xl transition-[max-height,transform] duration-300 ease-out',
      'right-5 bottom-5 w-[340px] max-lg:inset-x-2 max-lg:bottom-[calc(64px+env(safe-area-inset-bottom))] max-lg:w-auto',
      open ? 'max-h-[75vh]' : 'max-h-[54px]')}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex h-[54px] w-full items-center gap-2.5 px-4 text-left">
        <span className="live-dot" />
        <span className="display text-[13.5px] font-semibold">Your slip</span>
        <span key={slip.length} className="num tick-in rounded-full bg-pos-soft px-1.5 text-[11px] font-semibold text-pos">{slip.length}</span>
        <span key={q.american ?? 0} className="num tick-in ml-auto text-[14px] font-semibold">{q.american != null ? fmtOdds(Math.round(q.american), s.odds) : '—'}</span>
        <span className={cx('text-[11px] text-muted transition-transform', open ? 'rotate-180' : '')}>▲</span>
      </button>
      <div className="max-h-[calc(75vh-54px)] overflow-y-auto border-t border-line">
        <ul className="divide-y divide-line">
          {slip.map((l) => (
            <li key={l.id} className="rise-in flex items-center gap-2 px-4 py-2">
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[12.5px] font-semibold">{l.player}</b>
                <span className="block truncate text-[11px] text-muted">{l.side === 'over' ? 'Over' : 'Under'} {l.line} {l.label}</span>
              </div>
              <span className="num text-[11.5px] text-muted">{pct(l.p, 0)}</span>
              <span className="num w-12 text-right text-[12px]">{fmtOdds(l.price, s.odds)}</span>
              <button type="button" onClick={() => removeLeg(l.id)} aria-label={`Remove ${l.player}`} className="grid h-6 w-6 place-items-center rounded text-muted hover:bg-surface-3 hover:text-neg"><IX width={12} height={12} /></button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-3 border-y border-line text-center">
          <Cell label="Book chance" value={pct(q.implied)} />
          <Cell label="Model chance" value={pct(q.model)} className="border-x border-line" />
          <Cell label="EV" value={signedPct(q.ev)} tone={q.ev != null ? (q.ev > 0 ? 'text-pos' : 'text-neg') : ''} />
        </div>
        <div className="flex items-center gap-2 px-4 py-3">
          <label className="flex items-center gap-1.5 text-[12px] text-muted">Stake $
            <input type="number" min={1} value={stake} onChange={(e) => setStake(Math.max(0, Number(e.target.value) || 0))} className="input num h-7 w-16 px-2" />
          </label>
          <span className="ml-auto text-right">
            <span className="num block text-[9.5px] uppercase tracking-[0.08em] text-muted">Pays</span>
            <b key={payout ?? 0} className="num tick-in text-[15px] text-pos">{payout == null ? '—' : `$${payout.toFixed(2)}`}</b>
          </span>
        </div>
        {q.sameGame && <p className="px-4 pb-2 text-[11px] text-warn">Two legs from the same game: books price that as a same-game parlay, so the real price will differ.</p>}
        <div className="flex items-center gap-2 px-4 pb-3">
          <button type="button" className="btn h-7 text-[11.5px]" onClick={clearSlip}>Clear</button>
          <Link to="/bankroll" className="btn h-7 text-[11.5px]">Log a bet</Link>
          <span className="ml-auto text-[10.5px] text-muted">Model chance treats legs as independent</span>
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
