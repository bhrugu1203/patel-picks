import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PickGate } from '../components/Shell'
import { Book, Card, CardHead, cx, Empty, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData, useProps } from '../lib/data'
import { decimalToAmerican } from '../lib/odds'
import { fmtOdds, pct, signedPct, timeET, units } from '../lib/format'
import { buildSet, comboDecimal, comboEV, jointP, KTIERS, kalshiLegs, readSlate, TIERS, type Leg, type Tier } from '../lib/parlayEngine'
import { buildRisky, KALSHI_RISKY, RISKY_TIERS } from '../lib/parlayTiers'
import { useSettings } from '../lib/settings'
import { addLegs, removeLeg, type SlipLeg, useSlip } from '../lib/slip'
import { HitPill, hitRate, LogSpark, SlipToggle } from '../components/edge'

const toSlip = (l: Leg): SlipLeg => ({
  id: l.id, league: l.league, gameId: l.gameId, player: l.player, playerId: l.playerId, stat: l.stat, label: l.label,
  side: l.side, line: l.line, price: l.price, p: l.p, book: l.book,
})

function recent(logs: Record<string, Record<string, number>> | undefined, l: Leg): number[] {
  const m = logs?.[`${l.playerId}|${l.stat}`]
  return m ? Object.entries(m).sort(([a], [b]) => a.localeCompare(b)).slice(-10).map(([, v]) => v) : []
}

const LEAGUES = ['nba', 'nhl', 'nfl']

export default function Parlays() {
  const s = useSettings()
  const files = useProps(LEAGUES)
  const kalshi = useData('kalshi')
  const record = useData('record')
  const [venue, setVenue] = useState<'books' | 'kalshi'>('books')
  const [day, setDay] = useState<'today' | 'tomorrow'>('today')
  const [sport, setSport] = useState<'mix' | 'nba'>('mix')

  const slate = useMemo(() => (files.data.length ? readSlate({ leagues: files.data, boards: {} }) : null), [files.data])
  const { sets, risky } = useMemo(() => {
    const none = { sets: [] as { tier: Tier; legs: Leg[] }[], risky: [] as { tier: Tier; legs: Leg[] }[] }
    if (!slate) return none
    const now = new Date()
    const isK = venue === 'kalshi'
    if (isK && !kalshi.data) return none
    const legs = isK ? kalshiLegs(slate, kalshi.data!.markets, kalshi.data!.calibration) : slate.legs.filter((l) => l.price != null)
    const std = isK ? KTIERS : TIERS
    const riskyTiers = isK ? KALSHI_RISKY : RISKY_TIERS
    const a = buildSet(legs, day, sport, now, std, slate.corr)
    const b = buildRisky(legs, day, sport, now, riskyTiers, slate.corr, a)
    return { sets: a.map((l, i) => ({ tier: std[i], legs: l })), risky: b.map((l, i) => ({ tier: riskyTiers[i], legs: l })) }
  }, [slate, kalshi.data, venue, day, sport])
  const pr = record.data?.parlays
  const byName = Object.entries(record.data?.parlays_by_name ?? {}).filter(([, r]) => (r.wins ?? 0) + (r.losses ?? 0) > 0)

  return (
    <>
      <PageHead title="Parlay Builder" sub="Correlation-aware parlays built from the model's props. The joint chance accounts for legs that move together." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented value={venue} onChange={setVenue} options={[{ value: 'books', label: 'Sportsbooks' }, { value: 'kalshi', label: 'Kalshi' }]} />
        <Segmented value={day} onChange={setDay} options={[{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }]} />
        <Segmented value={sport} onChange={setSport} options={[{ value: 'mix', label: 'All sports' }, { value: 'nba', label: 'NBA only' }]} />
      </div>

      {pr && (
        <div className="card mb-4 border-warn/30 bg-warn-soft px-4 py-3 text-[12.5px] text-warn">
          Honest record: posted parlays are <b className="num">{pr.wins}–{pr.losses}</b> for <b className="num">{units(pr.units)}</b> ({pct(pr.roi)} ROI).
          Two-leg parlays of the surest legs have made money; longer ones hit less often than the model predicted.
          Since Dec 2, every leg must be a good bet on its own (0–6% EV) and no parlay below 0% EV is shown. <Link className="underline" to="/record">Full record</Link>
          {byName.length > 0 && (
            <div className="mt-2 grid gap-x-4 gap-y-0.5 text-[12px] sm:grid-cols-2">
              {byName.map(([k, r]) => (
                <span key={k} className="num">
                  {k}: {r.wins}–{r.losses}, {pct(r.roi)} ROI{r.pred != null && r.hit != null ? ` · hit ${pct(r.hit, 0)} vs ${pct(r.pred, 0)} predicted` : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <PickGate>
        {files.loading || (venue === 'kalshi' && kalshi.loading) ? <div className="card"><Loading /></div> : (
          <>
            <div className="grid gap-3 lg:grid-cols-3">
              {sets.map(({ tier, legs }) => <ParlayCard key={tier.name} name={tier.name} blurb={tier.blurb} legs={legs} corr={slate?.corr} logs={slate?.logs} teams={slate?.teams ?? {}} kalshi={venue === 'kalshi'} odds={s.odds} />)}
              {!sets.some((x) => x.legs.length) && (
                <Card className="lg:col-span-3"><Empty title={`No qualifying parlays for ${day}.`}>Parlays need enough legs that clear each tier's minimum chance, from different games, with games still more than 10 minutes away.</Empty></Card>
              )}
            </div>
            {risky.some((x) => x.legs.length) && (
              <>
                <div className="mb-2 mt-7 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-[14px] font-semibold">Bigger payouts</h2>
                  <span className="text-[12px] text-muted">More legs and better-priced legs. Every leg is still a bet the model likes, but these lose most of the time.</span>
                </div>
                <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-4">
                  {risky.map(({ tier, legs }) => <ParlayCard key={tier.name} name={tier.name} blurb={tier.blurb} legs={legs} corr={slate?.corr} logs={slate?.logs} teams={slate?.teams ?? {}} kalshi={venue === 'kalshi'} odds={s.odds} risky />)}
                </div>
              </>
            )}
          </>
        )}
      </PickGate>
      <p className="mt-3 text-[12px] text-muted">Analysis only. Check the price at a PA-licensed book (or Kalshi) before you bet; same-game parlays are often priced differently.</p>
    </>
  )
}

function ParlayCard({ name, blurb, legs, corr, logs, teams, kalshi, odds, risky }: {
  name: string; blurb: string; legs: Leg[]; corr: unknown; logs?: Record<string, Record<string, number>>; teams: Record<string, { abbr: string; color: string | null }>; kalshi: boolean; odds: ReturnType<typeof useSettings>['odds']; risky?: boolean
}) {
  const slip = useSlip()
  if (!legs.length) return (
    <Card><CardHead title={name} /><Empty title="Not enough qualifying legs.">{blurb}</Empty></Card>
  )
  const p = jointP(legs, corr)
  const dec = kalshi ? 1 / legs.reduce((a, l) => a * (l.cost ?? 1), 1) : comboDecimal(legs)
  const ev = kalshi ? (dec ? p * dec - 1 : null) : comboEV(legs, corr)
  const price = dec && dec > 1 ? decimalToAmerican(dec) : null
  const onSlip = !kalshi && legs.every((l) => slip.some((x) => x.id === l.id))
  return (
    <Card className={cx('card-hover rise-in', onSlip && 'card-active')}>
      <CardHead title={<span className="display flex items-center gap-2 uppercase tracking-[0.02em]">{name}<span className="num text-[11px] font-normal normal-case text-muted">{legs.length} legs</span>{risky && <span className="num rounded pill-neg px-1.5 py-px text-[9.5px] font-semibold tracking-[0.08em]">HIGH RISK</span>}</span>}
        right={<span className={cx('num rounded-full px-2 py-0.5 text-[11.5px] font-semibold', ev != null && ev > 0 ? 'pill-pos' : 'pill-neg')}>{ev == null ? '' : `${signedPct(ev)} EV`}</span>} />
      <p className="px-4 pt-2.5 text-[12px] text-muted">{blurb}</p>
      <ul className="divide-y divide-line">
        {legs.map((l) => (
          <li key={l.id} className="flex items-center gap-2.5 px-4 py-2.5">
            <TeamBadge team={teams[`${l.league}|${l.teamId}`] ?? { abbr: l.team.slice(0, 3).toUpperCase(), color: null }} size={22} />
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[13px] font-semibold">{l.player}</b>
              <small className="block truncate text-[11.5px] text-muted">{l.side === 'over' ? 'Over' : 'Under'} {l.line} {l.label} · {l.gameDate ? timeET(l.gameDate.toISOString()) : ''}</small>
            </div>
            <span className="flex-none max-sm:hidden"><LogSpark values={recent(logs, l)} line={l.line} side={l.side} w={60} h={22} /></span>
            <span className="text-right">
              <span className="num block text-[12.5px]">{pct(l.p, 0)}</span>
              <span className="num block text-[11px] text-muted">{kalshi ? `${Math.round((l.cost ?? 0) * 100)}¢` : fmtOdds(l.price, odds)}</span>
            </span>
            {!kalshi && <SlipToggle leg={toSlip(l)} compact />}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-3 border-t border-line text-center">
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Joint chance</span><b className="num text-pos">{pct(p)}</b>
          {p > 0 && p < 0.5 && <span className="num block text-[10.5px] text-muted">about 1 in {Math.round(1 / p)}</span>}</div>
        <div className="border-x border-line px-2 py-2.5"><span className="block text-[11px] text-muted">{kalshi ? 'Payout' : 'Combined price'}</span><b className="num">{kalshi ? (dec ? `${dec.toFixed(2)}x` : '—') : fmtOdds(price, odds)}</b>
          {dec != null && <span className="num block text-[10.5px] text-muted">$10 pays ${(10 * dec).toFixed(0)}</span>}</div>
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Venue</span><Book name={kalshi ? 'Kalshi' : legs[0].book} /></div>
      </div>
      {!kalshi && (
        <div className="flex items-center gap-2 border-t border-line px-4 py-2.5">
          {(() => { const h = legs.map((l) => hitRate(recent(logs, l), l.line, l.side)).filter((x) => x != null); const n = h.reduce((a, x) => a + x.n, 0)
            return n ? <HitPill rate={h.reduce((a, x) => a + x.hit, 0) / n} n={Math.round(n / h.length)} label="LEG HIT" /> : null })()}
          <button type="button" className={cx('btn btn-slip ml-auto', onSlip && 'on')}
            onClick={() => (onSlip ? legs.forEach((l) => removeLeg(l.id)) : addLegs(legs.map(toSlip)))}>
            {onSlip ? '✓ Parlay on slip' : '+ Add parlay to slip'}
          </button>
        </div>
      )}
    </Card>
  )
}
