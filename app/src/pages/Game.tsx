import { cx } from '../lib/styles'
import { Link, useNavigate, useParams } from 'react-router'
import { LineHistory } from '../components/charts'
import { winHome, playerPath, eligiblePick } from '../lib/markets'
import { useNow } from '../lib/time'
import { PickTable } from '../components/PickTable'
import { Card, CardHead, Empty, ErrorNote, LeagueTag, Loading, PageHead, Stat, TeamBadge } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, num, pct, pts, signedPct, spread, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Game } from '../lib/types'

const VERDICT_TEXT: Record<string, string> = {
  edge: 'Beats the market in backtests', promising: 'Promising in backtests', calibrated: 'Calibrated, no proven edge',
  no_edge: 'No edge vs the market in backtests', insufficient: 'Not enough backtest data', assumed: 'Backtest used assumed prices',
}

export default function GamePage() {
  const { gid = '' } = useParams()
  const s = useSettings()
  const nav = useNavigate()
  const now = useNow()
  const slate = useData('slate')
  const lines = useData('lines')
  const health = useData('health')
  if (slate.error) return <ErrorNote error={slate.error} />
  if (slate.loading) return <div className="card"><Loading /></div>
  const g = slate.data?.games.find((x) => x.id === gid)
  if (!g) return <Card><Empty title="Game not found.">It may have dropped off the board. <Link className="text-brand" to="/games">All games</Link></Empty></Card>
  const ph = winHome(g)
  const lm = lines.data?.[g.id]
  const picks = (slate.data?.picks ?? []).filter((p) => p.game_id === g.id && eligiblePick(p, now))
  const v = (m: string) => health.data?.games[`${g.league}|${m}`]

  return (
    <>
      <PageHead title={`${g.away.short ?? g.away.name} at ${g.home.short ?? g.home.name}`}
        sub={<span className="inline-flex items-center gap-2"><LeagueTag league={g.league} />{dayLabel(g.day)} · {timeET(g.start)} ET · {g.modeled ? 'Model + market' : 'Market only'}</span>}
        actions={<Link to="/games" className="btn">All games</Link>} />

      <Card className="mb-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 px-5 py-5 max-sm:gap-2 max-sm:px-3">
          <TeamSide g={g} side="away" p={ph == null ? null : 1 - ph} />
          <div className="text-center">
            {g.status === 'scheduled' ? (
              <>
                <span className="block text-[11px] text-muted">Projected</span>
                <span className="num whitespace-nowrap text-[22px] font-semibold max-sm:text-[16px]">{g.proj?.away != null ? `${num(g.proj.away)} – ${num(g.proj.home)}` : 'vs'}</span>
              </>
            ) : (
              <>
                <span className={cx('block text-[11px]', g.status === 'live' ? 'font-semibold text-neg' : 'text-muted')}>{g.status === 'live' ? 'Live' : 'Final'}</span>
                <span className="num text-[26px] font-semibold">{g.score?.away ?? 0} – {g.score?.home ?? 0}</span>
              </>
            )}
          </div>
          <TeamSide g={g} side="home" p={ph} />
        </div>
        <div className="flex h-2 gap-0.5 overflow-hidden">
          <i style={{ flex: ph == null ? 1 : 1 - ph, background: g.away.color ? `#${g.away.color}` : 'var(--border-2)' }} />
          <i style={{ flex: ph == null ? 1 : ph, background: g.home.color ? `#${g.home.color}` : 'var(--border-2)' }} />
        </div>
        <div className="grid grid-cols-4 border-t border-line max-md:grid-cols-2 [&>*]:border-line [&>*:not(:last-child)]:border-r">
          <Stat label="Model home win" value={pct(g.win.home_model)} />
          <Stat label="Market home win (no-vig)" value={pct(g.win.home_market)} />
          <Stat label={`Spread ${g.home.abbr}`} value={spread(g.lines.spread_home)} sub={g.lines.spread_home_open != null ? `opened ${spread(g.lines.spread_home_open)}` : undefined} />
          <Stat label="Total" value={g.lines.total ?? '—'} sub={g.lines.total_open != null ? `opened ${g.lines.total_open}` : undefined} />
        </div>
      </Card>

      <div className="grid items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHead title="Markets" sub="DraftKings via the free ESPN feed" />
          {g.markets.length ? (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Market</th><th>Side</th><th>Price</th><th>No-vig</th><th>Model</th><th>EV</th></tr></thead>
                <tbody>
                  {g.markets.flatMap((m) => [
                    { m, side: m.a, price: m.price_a, nv: m.nv_a, model: m.model_a },
                    { m, side: m.b, price: m.price_b, nv: m.nv_a == null ? null : 1 - m.nv_a, model: m.model_a == null ? null : 1 - m.model_a },
                  ]).map(({ m, side, price, nv, model }, i) => {
                    const isPick = m.pick === side
                    return (
                      <tr key={i} className={cx(i % 2 === 1 && 'border-b-line-2')}>
                        <td className="capitalize text-muted">{i % 2 === 0 ? m.market : ''}</td>
                        <td>{side}</td>
                        <td className="num">{fmtOdds(price, s.odds)}</td>
                        <td className="num text-muted">{pct(nv)}</td>
                        <td className="num">{pct(model)}</td>
                        <td className={cx('num', isPick && m.ev != null ? (m.ev > 0 ? 'text-pos' : 'text-neg') : 'text-muted')}>{isPick ? signedPct(m.ev) : ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No market lines yet." />}
          <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2.5 text-[11.5px] text-muted">
            {(['moneyline', 'spread', 'total'] as const).map((m) => v(m) && (
              <span key={m} className="chip">{m}: {VERDICT_TEXT[v(m)!.verdict]}</span>
            ))}
          </div>
        </Card>

        <Card>
          <CardHead title="Line movement" sub="open → now, one point per change" />
          {lm ? (
            <div className="grid gap-1 px-3 py-3">
              {(['spread', 'total', 'moneyline'] as const).map((k) => lm.markets[k] && (
                <div key={k}>
                  <h3 className="flex px-1 text-[12px] font-semibold capitalize text-ink-2">{k === 'moneyline' ? 'Home implied probability' : k}
                    {lm.markets[k]!.move != null && lm.markets[k]!.move !== 0 && (
                      <span className="num ml-auto font-normal text-muted">moved {k === 'moneyline' ? pts(lm.markets[k]!.move) + ' pp' : `${lm.markets[k]!.move! > 0 ? '+' : ''}${lm.markets[k]!.move}`}</span>
                    )}
                  </h3>
                  <LineHistory m={lm.markets[k]!} kind={k} height={100} />
                </div>
              ))}
            </div>
          ) : <Empty title="No line history for this game yet." />}
        </Card>

        {(g.summary.length > 0 || g.script.length > 0) && (
          <Card>
            <CardHead title="Simulation summary" />
            <ul className="grid gap-1.5 px-4 py-3 text-[12.5px] text-ink-2">
              {[...g.summary, ...g.script].map((t) => <li key={t} className="flex gap-2"><span className="text-muted">•</span>{t}</li>)}
            </ul>
            {g.ruled_out.length > 0 && <p className="border-t border-line px-4 py-2.5 text-[12px] text-warn">Ruled out: {g.ruled_out.join(', ')}</p>}
          </Card>
        )}

        {g.h2h.length > 0 && (
          <Card>
            <CardHead title="Recent meetings" />
            <table className="tbl">
              <thead><tr><th>Date</th><th>Matchup</th><th>Score</th><th>ATS</th><th>O/U</th></tr></thead>
              <tbody>
                {g.h2h.map((h, i) => (
                  <tr key={i}><td className="num text-muted">{h.date}</td><td>{h.away} @ {h.home}</td><td className="num">{h.score}</td><td>{h.ats ?? '—'}</td><td>{h.ou ?? '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {picks.length > 0 && (
        <Card className="mt-3">
          <CardHead title="Player props in this game" sub={`${picks.length} on the board`} />
          <PickTable picks={picks} onSelect={(p) => nav(playerPath(p))} />
        </Card>
      )}
      <p className="mt-3 text-[12px] text-muted">{LEAGUE_NAME[g.league]} lines from DraftKings via ESPN. Model figures are the v1 simulation.</p>
    </>
  )
}

function TeamSide({ g, side, p }: { g: Game; side: 'home' | 'away'; p: number | null }) {
  const t = g[side]
  return (
    <div className={cx('flex min-w-0 items-center gap-3 max-sm:flex-col max-sm:gap-1.5 max-sm:text-center', side === 'home' && 'flex-row-reverse text-right')}>
      <TeamBadge team={t} size={48} />
      <div className="min-w-0">
        <b className="block truncate text-[16px] font-semibold max-sm:text-[13px]"><span className="max-sm:hidden">{t.name}</span><span className="sm:hidden">{t.short ?? t.abbr}</span></b>
        <span className="num block text-[12px] text-muted">{t.record ?? ''}{side === 'home' ? ' · home' : ' · away'}</span>
        <span className="num block text-[18px] font-semibold">{p == null ? '—' : pct(p, 0)}</span>
      </div>
    </div>
  )
}
