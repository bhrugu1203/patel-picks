import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { HitPill, SlipToggle } from '../components/edge'
import { Card, CardHead, Empty, ErrorNote, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useBoard, useData, useProps } from '../lib/data'
import { fmtOdds, LEAGUE_NAME, pct, posNeg, signedPct, timeET, units } from '../lib/format'
import { bookName, gameKey, hitRate, playerPath } from '../lib/markets'
import { decimalToAmerican } from '../lib/odds'
import { comboDecimal, comboEV, jointP, readSlate, type Leg, type ReadSlate } from '../lib/parlayEngine'
import { DISPLAY_TIERS, displayTickets, ticketPool } from '../lib/parlayTiers'
import { useSettings } from '../lib/settings'
import { addLegs, MAX_LEGS, mergedSlip, removeQuotes, sameQuote, type SlipLeg, useSlip } from '../lib/slip'
import { cx } from '../lib/styles'
import { useNow } from '../lib/time'

const LEAGUES = ['nba', 'nhl', 'nfl', 'mlb']
const NAMES = ['Two legs', 'Three legs', 'Four legs', 'Four legs · price focus', 'Five legs', 'Six legs', 'Four legs · plus money']

function toSlip(l: Leg, version?: string): SlipLeg {
  return {
    id: l.id, league: l.league, gameId: l.gameId, player: l.player, playerId: l.playerId, stat: l.stat, label: l.label,
    side: l.side, line: l.line, price: l.price, p: l.p, book: l.book, start: l.gameDate?.toISOString(), version,
  }
}

export default function Parlays() {
  const files = useProps(LEAGUES)
  const record = useData('record')
  const now = useNow()
  const [day, setDay] = useState<'today' | 'tomorrow'>('today')
  const [sport, setSport] = useState('mix')
  const slate = useMemo(() => readSlate({ leagues: files.data, boards: {} }), [files.data])
  const pool = useMemo(() => ticketPool(slate.legs, day, sport, new Date(now)), [slate, now, day, sport])
  const tickets = useMemo(() => displayTickets(pool, DISPLAY_TIERS, slate.corr)
    .map((legs, i) => ({ name: NAMES[i], legs })).filter((t) => t.legs.length > 0), [pool, slate.corr])
  const games = new Set(pool.map((l) => gameKey(l.league, l.gameId))).size
  const pr = record.data?.parlays
  const byName = Object.entries(record.data?.parlays_by_name ?? {})
    .filter(([, r]) => (r.wins ?? 0) + (r.losses ?? 0) > 0)
    .sort(([a], [b]) => a.localeCompare(b))

  return (
    <>
      <PageHead title="Parlay Builder" sub="One sportsbook per ticket. Each leg must be in a different game and show positive estimated EV of 6% or less." />
      {pr && <Link to="/record" className="desk-strip">
        <span className="font-medium text-ink">Posted parlays</span>
        <span>Record <b>{pr.wins ?? 0}–{pr.losses ?? 0}</b></span>
        <span>Units <b className={posNeg(pr.units)}>{units(pr.units)}</b></span>
        <span>ROI <b className={posNeg(pr.roi)}>{signedPct(pr.roi)}</b></span>
        <span>Hit rate <b>{pct(pr.hit)}</b></span>
      </Link>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={day} onChange={setDay} options={[{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }]} />
        <select className="input w-auto" value={sport} onChange={(e) => setSport(e.target.value)} aria-label="Sport">
          <option value="mix">All sports</option>
          {LEAGUES.map((k) => <option key={k} value={k}>{LEAGUE_NAME[k]}</option>)}
        </select>
        {!files.loading && <span className="num ml-auto text-xs text-muted">{games} eligible {games === 1 ? 'game' : 'games'} · ET</span>}
      </div>
      {files.error && <ErrorNote error={files.error} />}
      {files.loading ? <Card><Loading /></Card> : tickets.length ? (
        <div className="grid items-start gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))]">
          {tickets.map(({ name, legs }) => <ParlayCard key={name} name={name} legs={legs} slate={slate} />)}
        </div>
      ) : (!files.error || files.data.length > 0) && (
        <Card>
          <Empty title={`No qualifying parlays for ${day}`}>
            {games === 1 ? 'Only one game has qualifying legs. A same-game parlay needs its own quoted price.' :
              games === 0 ? 'No eligible prices for games starting more than 10 minutes from now.' :
                'No single book has a combination that meets the probability and price filters.'}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button className="btn" onClick={() => setDay(day === 'today' ? 'tomorrow' : 'today')}>View {day === 'today' ? 'tomorrow' : 'today'}</button>
              <Link to="/props" className="btn">Explore props</Link>
            </div>
          </Empty>
        </Card>
      )}
      <p className="my-4 text-xs text-muted">Combined prices multiply individual odds. They are estimates. The model has no proven advantage on these tickets.</p>
      {record.error && <ErrorNote error={record.error} />}
      {pr && <Card>
        <CardHead title="Posted parlay results" right={<Link className="btn" to="/record">Track record</Link>} />
        {byName.length > 0 && <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Posted type</th><th>Record</th><th>Hit rate</th><th>Predicted</th><th>ROI</th></tr></thead>
            <tbody>
              {byName.map(([k, r]) => <tr key={k}>
                <td>{k}</td><td className="num">{r.wins}–{r.losses}</td><td className="num">{pct(r.hit)}</td>
                <td className="num text-muted">{pct(r.pred)}</td><td className={cx('num', posNeg(r.roi))}>{signedPct(r.roi)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
        <p className="border-t border-line px-4 py-3 text-xs text-muted">These results cover previously published tickets. Combinations built in your browser have no separate tracked record.</p>
      </Card>}
    </>
  )
}

function ParlayCard({ name, legs, slate }: { name: string; legs: Leg[]; slate: ReadSlate }) {
  const { meta } = useBoard()
  const { odds } = useSettings()
  const slip = useSlip()
  const p = jointP(legs, slate.corr)
  const dec = comboDecimal(legs)
  const ev = comboEV(legs, slate.corr)
  const selected = legs.map((l) => toSlip(l, meta?.generated))
  const onSlip = selected.every((l) => slip.some((x) => sameQuote(x, l)))
  const full = mergedSlip(slip, selected).length > MAX_LEGS
  return (
    <Card className={cx('card-hover rise-in', onSlip && 'card-active')}>
      <CardHead title={name} sub={bookName(legs[0].book)}
        right={<span className="num text-xs font-semibold text-pos">{signedPct(ev)} est. EV</span>} />
      <ul className="divide-y divide-line">
        {legs.map((l, i) => {
          const history = slate.logs[l.playerId + '|' + l.stat] ?? {}
          const form = hitRate(Object.entries(history).sort(([a], [b]) => a.localeCompare(b)).slice(-10).map(([, x]) => x), l.line, l.side)
          return (
            <li key={l.id} className="flex items-center gap-2.5 px-3 py-3">
              <TeamBadge team={slate.teams[l.league + '|' + l.teamId] ?? { abbr: l.team.slice(0, 3).toUpperCase() }} size={26} />
              <div className="min-w-0 flex-1">
                <Link className="block truncate text-[13px] font-semibold hover:underline" to={playerPath({ ...l, player_id: l.playerId, game_id: l.gameId })}>{l.player}</Link>
                <small className="block text-[11.5px] text-muted">{l.side === 'over' ? 'Over' : 'Under'} {l.line} {l.label} · {timeET(l.gameDate?.toISOString())}</small>
                {form && <HitPill rate={form.rate} n={form.n} />}
              </div>
              <span className="num text-right text-xs">{pct(l.p, 0)}<span className="block text-muted">{fmtOdds(l.price, odds)}</span></span>
              <SlipToggle leg={selected[i]} compact />
            </li>
          )
        })}
      </ul>
      <div className="grid grid-cols-2 border-y border-line text-center">
        <div className="border-r border-line py-2.5"><span className="block text-[11px] text-muted">Model chance</span><b className="num">{pct(p)}</b></div>
        <div className="py-2.5"><span className="block text-[11px] text-muted">Est. combined odds</span><b className="num">{fmtOdds(dec && dec > 1 ? decimalToAmerican(dec) : null, odds)}</b></div>
      </div>
      <div className="flex justify-end p-3">
        <button type="button" aria-pressed={onSlip} disabled={full} className={cx('btn btn-slip', onSlip && 'on')}
          onClick={() => onSlip ? removeQuotes(selected) : addLegs(selected)}>
          {full ? '12-leg limit' : onSlip ? 'Remove parlay from slip' : '+ Add parlay to slip'}
        </button>
      </div>
    </Card>
  )
}
