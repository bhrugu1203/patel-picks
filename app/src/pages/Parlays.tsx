import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { PickGate } from '../components/Shell'
import { Book, Card, CardHead, cx, Empty, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData, useProps } from '../lib/data'
import { decimalToAmerican } from '../lib/odds'
import { fmtOdds, pct, signedPct, timeET, units } from '../lib/format'
import { buildSet, comboDecimal, comboEV, jointP, KTIERS, kalshiLegs, readSlate, TIERS, type Leg } from '../lib/parlayEngine'
import { useSettings } from '../lib/settings'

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
  const sets = useMemo(() => {
    if (!slate) return []
    const now = new Date()
    if (venue === 'kalshi') {
      if (!kalshi.data) return []
      const legs = kalshiLegs(slate, kalshi.data.markets, kalshi.data.calibration)
      return buildSet(legs, day, sport, now, KTIERS, slate.corr).map((legs, i) => ({ tier: KTIERS[i], legs }))
    }
    return buildSet(slate.legs.filter((l) => l.price != null), day, sport, now, TIERS, slate.corr).map((legs, i) => ({ tier: TIERS[i], legs }))
  }, [slate, kalshi.data, venue, day, sport])
  const pr = record.data?.parlays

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
          Parlays multiply the book's margin on every leg. Treat these as entertainment-sized bets. <Link className="underline" to="/record">Full record</Link>
        </div>
      )}

      <PickGate>
        {files.loading || (venue === 'kalshi' && kalshi.loading) ? <div className="card"><Loading /></div> : (
          <div className="grid gap-3 lg:grid-cols-3">
            {sets.map(({ tier, legs }) => <ParlayCard key={tier.name} name={tier.name} blurb={tier.blurb} legs={legs} corr={slate?.corr} teams={slate?.teams ?? {}} kalshi={venue === 'kalshi'} odds={s.odds} />)}
            {!sets.some((x) => x.legs.length) && (
              <Card className="lg:col-span-3"><Empty title={`No qualifying parlays for ${day}.`}>Parlays need enough legs that clear each tier's minimum chance, from different games, with games still more than 10 minutes away.</Empty></Card>
            )}
          </div>
        )}
      </PickGate>
      <p className="mt-3 text-[12px] text-muted">Analysis only. Check the price at a PA-licensed book (or Kalshi) before you bet; same-game parlays are often priced differently.</p>
    </>
  )
}

function ParlayCard({ name, blurb, legs, corr, teams, kalshi, odds }: {
  name: string; blurb: string; legs: Leg[]; corr: unknown; teams: Record<string, { abbr: string; color: string | null }>; kalshi: boolean; odds: ReturnType<typeof useSettings>['odds']
}) {
  if (!legs.length) return (
    <Card><CardHead title={name} /><Empty title="Not enough qualifying legs.">{blurb}</Empty></Card>
  )
  const p = jointP(legs, corr)
  const dec = kalshi ? 1 / legs.reduce((a, l) => a * (l.cost ?? 1), 1) : comboDecimal(legs)
  const ev = kalshi ? (dec ? p * dec - 1 : null) : comboEV(legs, corr)
  const price = dec ? decimalToAmerican(dec) : null
  return (
    <Card>
      <CardHead title={<span className="flex items-center gap-2">{name}<span className="text-[12px] font-normal text-muted">{legs.length} legs</span></span>}
        right={<span className={cx('num text-[12.5px] font-semibold', ev != null && ev > 0 ? 'text-pos' : 'text-neg')}>{ev == null ? '' : `${signedPct(ev)} EV`}</span>} />
      <p className="px-4 pt-2.5 text-[12px] text-muted">{blurb}</p>
      <ul className="divide-y divide-line">
        {legs.map((l) => (
          <li key={l.id} className="flex items-center gap-2.5 px-4 py-2.5">
            <TeamBadge team={teams[`${l.league}|${l.teamId}`] ?? { abbr: l.team.slice(0, 3).toUpperCase(), color: null }} size={22} />
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[13px] font-semibold">{l.player}</b>
              <small className="block truncate text-[11.5px] text-muted">{l.side === 'over' ? 'Over' : 'Under'} {l.line} {l.label} · {l.gameDate ? timeET(l.gameDate.toISOString()) : ''}</small>
            </div>
            <span className="text-right">
              <span className="num block text-[12.5px]">{pct(l.p, 0)}</span>
              <span className="num block text-[11px] text-muted">{kalshi ? `${Math.round((l.cost ?? 0) * 100)}¢` : fmtOdds(l.price, odds)}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-3 border-t border-line text-center">
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Joint chance</span><b className="num">{pct(p)}</b></div>
        <div className="border-x border-line px-2 py-2.5"><span className="block text-[11px] text-muted">{kalshi ? 'Payout' : 'Combined price'}</span><b className="num">{kalshi ? (dec ? `${dec.toFixed(2)}x` : '—') : fmtOdds(price, odds)}</b></div>
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Venue</span><Book name={kalshi ? 'Kalshi' : legs[0].book} /></div>
      </div>
    </Card>
  )
}
