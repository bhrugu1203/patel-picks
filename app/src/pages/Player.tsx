import { cx } from '../lib/styles'
import { Link, useParams, useSearchParams } from 'react-router'
import { Distribution, LogBars } from '../components/charts'
import { Card, CardHead, Empty, ErrorNote, Loading, PageHead, Stat, TeamBadge } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, evTone, fmtOdds, sideLabel, signedPct, LEAGUE_NAME, num, pct, pts, timeET, todayET } from '../lib/format'
import { bookName, eligiblePick, gameKey, hitRate, offersFor, playerPath, publishedEstimates, quoteStats, recentValues, samePlayer, selectedOffer, upcoming, validPrice } from '../lib/markets'
import { useNow } from '../lib/time'
import type { Offer } from '../lib/types'
import { useSettings } from '../lib/settings'

export default function Player() {
  const { league = 'nba', pid = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const s = useSettings()
  const file = useData(`props/${league}`)
  const slate = useData('slate')
  const now = useNow()
  const player = file.data?.players.find((p) => samePlayer(p, pid, league, sp.get('game')))
  const statKeys = player ? Object.keys(player.stats) : []
  const requested = sp.get('stat')
  const stat = requested && statKeys.includes(requested)
    ? requested : statKeys.find((k) => player && offersFor(player.stats[k].offers).length) ?? statKeys[0]

  if (file.error) return <ErrorNote error={file.error} />
  if (file.loading) return <div className="card"><Loading /></div>
  if (!player) return <Card><Empty title="Player not on today's board.">Player pages cover everyone with a projection on the current board. <Link className="text-brand" to="/props">Browse props</Link>.</Empty></Card>

  const sv = player.stats[stat]
  const tm = file.data?.team_meta[player.team_id]
  const gdate = file.data?.games.find((g) => g.game_id === player.game_id)?.date ?? null
  const game = gameKey(league, player.game_id)
  const picks = (slate.data?.picks ?? []).filter((p) =>
    p.player_id === pid && p.league === league && gameKey(p.league, p.game_id) === game && eligiblePick(p, now))
  const offers = offersFor(sv?.offers ?? [])
  const o = requested && requested !== stat ? undefined : selectedOffer(offers, sp)
  const side = sp.get('side') === 'under' ? 'under' : sp.get('side') === 'over' ? 'over' : o?.side ?? 'over'
  const { p: chance, pNv: market, ev } = o ? quoteStats(publishedEstimates(slate.data), league, player, stat, o, side)
    : { p: null, pNv: null, ev: null }
  const log = sv?.log ?? []
  const line = o?.line ?? null
  const hits = line == null ? null : hitRate(recentValues(log), line, side)
  const expired = !upcoming(gdate, now)
  function select(x: Offer, direction: 'over' | 'under') {
    const q = new URLSearchParams({ game, stat, book: x.book, line: String(x.line), side: direction })
    if (validPrice(x[direction])) q.set('price', String(x[direction]))
    setSp(q, { replace: true })
  }

  return (
    <>
      <PageHead
        title={player.name}
        sub={<span className="inline-flex items-center gap-2">
          <TeamBadge team={tm ? { abbr: tm.abbr, color: tm.color } : null} size={20} />
          {player.team}{player.pos ? ` · ${player.pos}` : ''} · vs {player.opp} · {dayLabel(gdate ? todayET(new Date(gdate)) : null)} {timeET(gdate)}{gdate && ' ET'} · {LEAGUE_NAME[league]}
          {player.status && player.status !== 'Active' && <span className="text-warn">· {player.status}</span>}
        </span>}
      />
      {expired && <p role="status" className="card mb-3 px-4 py-3 text-[13px] text-muted">No upcoming start. Any prices below are historical.</p>}
      {requested && !o && (sp.has('book') || requested !== stat) &&
        <p role="status" className="card mb-3 px-4 py-3 text-[13px] text-muted">The selected quote is no longer on this board. Choose a current line below.</p>}
      {!statKeys.length && <Card><Empty title="No projections for this game yet." /></Card>}
      {player.note && <p className="card mb-3 px-4 py-2.5 text-[12.5px] text-ink-2">{player.note}</p>}

      <div className="mb-3 flex items-center gap-2">
        {!!statKeys.length && <select className="input min-w-0 flex-1 sm:hidden" aria-label="Player stat" value={stat}
          onChange={(event) => setSp({ game, stat: event.target.value }, { replace: true })}>
          {statKeys.map((k) => <option key={k} value={k}>{player.stats[k].label}</option>)}
        </select>}
        <div className="hidden flex-wrap gap-1.5 sm:flex">
          {statKeys.map((k) => (
            <button key={k} className={cx('chip whitespace-nowrap', k === stat && 'chip-on')}
              aria-pressed={k === stat} onClick={() => setSp({ game, stat: k }, { replace: true })}>
              {player.stats[k].label}
            </button>
          ))}
        </div>
        <Link to="/props" className="btn ml-auto shrink-0">All props</Link>
      </div>

      {sv && (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
          <div className="grid gap-3">
            <Card>
              <CardHead title={sv.label} sub={o ? `${bookName(o.book)} · ${sideLabel(side)} ${o.line} · ${validPrice(o[side]) ? fmtOdds(o[side], s.odds) : 'No price'}` : 'No selected quote'} />
              <div className="grid grid-cols-6 max-md:grid-cols-3 [&>*]:border-line max-md:[&>*:nth-child(-n+3)]:border-b [&>*:not(:last-child)]:border-r">
                <Stat label="Projection" value={num(sv.proj)} />
                <Stat label="Median" value={num(sv.median)} />
                <Stat label="Last 5" value={num(sv.l5)} />
                <Stat label="Last 10" value={num(sv.l10)} />
                <Stat label="Season" value={num(sv.season)} />
                <Stat label={line == null ? 'Hit rate L10' : `${sideLabel(side)} ${line} L10`} value={hits ? `${hits.hit}/${hits.n}` : '—'} />
              </div>
              {o && <div className="grid grid-cols-4 border-t border-line bg-surface-2 [&>*:not(:last-child)]:border-r [&>*]:border-line max-sm:[&>*]:px-2 max-sm:[&>*]:py-2.5">
                <Stat label="Model" value={pct(chance)} />
                <Stat label="No-vig" value={pct(market)} />
                <Stat label="Edge (pp)" value={pts(market != null && chance != null ? chance - market : null)} />
                <Stat label="Est. EV" value={signedPct(ev)} tone={evTone(ev)} />
              </div>}
              {ev != null && ev > 0.06 && <p className="border-t border-line px-4 py-2.5 text-xs text-muted">
                Above the 6% EV cap. Estimates in this range lost money in the live sample.
              </p>}
            </Card>
            <Card>
              <CardHead title="Game log" sub={`last ${Math.min(log.length, 25)} games${line != null ? ' · dashed line = current line' : ''}`} />
              <div className="px-2 py-3">{log.length ? <LogBars log={log.slice(-25)} line={line} side={side} height={200} /> : <Empty title="No game log yet." />}</div>
            </Card>
            {(sv.vs_opp || sv.vs_key || sv.def_rank != null || !!sv.tags?.length) && (
              <Card>
                <CardHead title="Matchup" />
                <div className="grid gap-1.5 px-4 py-3 text-[12.5px] text-ink-2">
                  {sv.vs_opp && <p>Averages <b className="num text-ink">{num(sv.vs_opp.avg)}</b> in {sv.vs_opp.n} career games vs {player.opp}.</p>}
                  {sv.vs_key && <p>Averages <b className="num text-ink">{num(sv.vs_key.avg)}</b> in {sv.vs_key.n} games against {sv.vs_key.name}.</p>}
                  {sv.def_rank != null && <p>{player.opp} rank <b className="num text-ink">{sv.def_rank}</b>{sv.def_n ? ` of ${sv.def_n}` : ''} defending this stat{sv.def_pct != null ? ` (${sv.def_pct > 0 ? '+' : ''}${Math.round(sv.def_pct * 100)}% vs average)` : ''}.</p>}
                  {sv.tags?.length ? <div className="flex flex-wrap gap-1.5 pt-1">{sv.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div> : null}
                </div>
              </Card>
            )}
          </div>

          <div className="grid gap-3">
            <Card>
              <CardHead title="Compare lines" sub={offers.some((x) => validPrice(x.over) || validPrice(x.under)) ? 'Select a price to inspect it' : undefined} />
              {offers.length ? (
                <div className="overflow-x-auto">
                  <table className="tbl book-comparison">
                    <thead><tr><th>Book</th><th>Line</th><th>Over</th><th>Under</th></tr></thead>
                    <tbody>
                      {offers.map((x, i) => (
                        <tr key={i} className={cx(x === o && 'bg-surface-3')}>
                          <td className="text-[12px] font-medium">{bookName(x.book)}</td>
                          <td className="num">{x.line}</td>
                          {(['over', 'under'] as const).map((direction) => (
                            <td key={direction}>
                              <button className="num rounded-md border border-line px-2 py-1.5 hover:border-line-2 aria-pressed:bg-ink aria-pressed:text-bg disabled:opacity-50"
                                disabled={!validPrice(x[direction])} aria-pressed={x === o && side === direction}
                                aria-label={`${bookName(x.book)} ${direction} ${x.line} at ${fmtOdds(x[direction], s.odds)}`}
                                onClick={() => select(x, direction)}>
                                {fmtOdds(x[direction], s.odds)}
                              </button>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <Empty title="No line posted yet." />}
              {o && <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-3 py-2.5 text-xs">
                <span className="text-ink-2">{bookName(o.book)} · {sideLabel(side)} {o.line}</span>
                <span className={cx('num ml-auto', evTone(ev))}>{ev != null ? signedPct(ev) + ' EV' : 'EV unavailable'}</span>
              </div>}
            </Card>
            {o && sv.proj != null && sv.proj > 0 && o.p_model_raw != null && (
              <Card>
                <CardHead title="Raw model distribution" sub={`Approximation · ${side} ${line}`} />
                <div className="px-3 py-3"><Distribution proj={sv.proj} line={o.line} pOver={o.p_model_raw} side={side} height={150} /></div>
              </Card>
            )}
            {picks.length > 0 && (
              <Card>
                <CardHead title="On the board" />
                <ul className="divide-y divide-line">
                  {picks.map((p) => (
                    <li key={p.id}><Link to={playerPath(p)} className="flex items-center gap-2 px-4 py-2.5 text-[12.5px]">
                      <span>{p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label}</span>
                      <span className={cx('num ml-auto', evTone(p.ev))}>{signedPct(p.ev)} EV</span>
                    </Link></li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  )
}
