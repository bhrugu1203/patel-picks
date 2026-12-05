import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Distribution, LogBars } from '../components/charts'
import { Book, Card, CardHead, cx, Empty, ErrorNote, Loading, PageHead, Stat, TeamBadge } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, num, pct, pts, timeET, todayET } from '../lib/format'
import { devig } from '../lib/odds'
import { useSettings } from '../lib/settings'

export default function Player() {
  const { league = 'nba', pid = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const s = useSettings()
  const file = useData(`props/${league}`)
  const slate = useData('slate')
  const player = useMemo(() => file.data?.players.find((p) => p.player_id === pid), [file.data, pid])
  const statKeys = player ? Object.keys(player.stats) : []
  const [statSel, setStatSel] = useState<string | null>(null)
  const stat = statSel ?? sp.get('stat') ?? statKeys.find((k) => player?.stats[k].offers.length) ?? statKeys[0]

  if (file.error) return <ErrorNote error={file.error} />
  if (file.loading) return <div className="card"><Loading /></div>
  if (!player) return <Card><Empty title="Player not on today's board.">Player pages cover everyone with a projection on the current board. <Link className="text-brand" to="/props">Browse props</Link>.</Empty></Card>

  const sv = player.stats[stat]
  const tm = file.data?.team_meta[player.team_id]
  const gdate = file.data?.games.find((g) => g.game_id === player.game_id)?.date ?? null
  const picks = (slate.data?.picks ?? []).filter((p) => p.player_id === pid && p.league === league)
  const o = sv?.offers[0]
  const nvOver = o?.over != null && o?.under != null ? devig([o.over, o.under])[0] : null
  const log = sv?.log ?? []
  const line = o?.line ?? null
  const hits = (n: number) => {
    const v = log.slice(-n).map((e) => e[2]).filter((x): x is number => x != null)
    return line == null || !v.length ? null : `${v.filter((x) => x > line).length}/${v.length}`
  }

  return (
    <>
      <PageHead
        title={player.name}
        sub={<span className="inline-flex flex-wrap items-center gap-2">
          <TeamBadge team={tm ? { abbr: tm.abbr, color: tm.color } : null} size={20} />
          {player.team}{player.pos ? ` · ${player.pos}` : ''} · vs {player.opp} · {dayLabel(gdate ? todayET(new Date(gdate)) : null)} {timeET(gdate)} · {LEAGUE_NAME[league]}
          {player.status && <span className="text-warn">· {player.status}</span>}
        </span>}
        actions={<Link to="/props" className="btn">All props</Link>}
      />
      {player.note && <p className="card mb-3 px-4 py-2.5 text-[12.5px] text-ink-2">{player.note}</p>}

      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {statKeys.map((k) => (
          <button key={k} className={cx('chip whitespace-nowrap', k === stat && 'chip-on')}
            onClick={() => { setStatSel(k); setSp({ stat: k }, { replace: true }) }}>
            {player.stats[k].label}{player.stats[k].offers[0] ? ` ${player.stats[k].offers[0].line}` : ''}
          </button>
        ))}
      </div>

      {sv && (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px] [&>*]:min-w-0">
          <div className="grid gap-3">
            <Card>
              <CardHead title={sv.label} sub={line != null ? `line ${line}` : 'no posted line'} />
              <div className="grid grid-cols-6 max-md:grid-cols-3 [&>*]:border-line max-md:[&>*:nth-child(-n+3)]:border-b [&>*:not(:last-child)]:border-r">
                <Stat label="Projection" value={num(sv.proj)} />
                <Stat label="Median" value={num(sv.median)} />
                <Stat label="Last 5" value={num(sv.l5)} />
                <Stat label="Last 10" value={num(sv.l10)} />
                <Stat label="Season" value={num(sv.season)} />
                <Stat label={`Over ${line ?? ''} L10`} value={hits(10) ?? '—'} />
              </div>
            </Card>
            <Card>
              <CardHead title="Game log" sub={`last ${Math.min(log.length, 25)} games${line != null ? ' · dashed line = current line' : ''}`} />
              <div className="px-2 py-3">{log.length ? <LogBars log={log.slice(-25)} line={line} height={200} /> : <Empty title="No game log yet." />}</div>
            </Card>
            {(sv.vs_opp || sv.vs_key || sv.def_rank != null || sv.tags?.length) && (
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
            {o && sv.proj != null && sv.proj > 0 && o.p_model_raw != null && (
              <Card>
                <CardHead title="Model distribution" sub="green = over the line" />
                <div className="px-3 py-3"><Distribution proj={sv.proj} line={o.line} pOver={o.p_model_raw} side="over" height={150} /></div>
              </Card>
            )}
            <Card>
              <CardHead title="Lines" sub="PA-licensed books in the feed" />
              {sv.offers.length ? (
                <table className="tbl">
                  <thead><tr><th>Book</th><th>Line</th><th>Over</th><th>Under</th><th>Model over</th></tr></thead>
                  <tbody>
                    {sv.offers.map((x, i) => (
                      <tr key={i}>
                        <td><Book name={x.book} /></td>
                        <td className="num">{x.line}{x.open_line != null && x.open_line !== x.line ? <small className="text-muted"> (opened {x.open_line})</small> : null}</td>
                        <td className="num">{fmtOdds(x.over, s.odds)}</td>
                        <td className="num">{fmtOdds(x.under, s.odds)}</td>
                        <td className="num">{pct(x.p_over)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Empty title="No line posted yet." />}
              {nvOver != null && o?.p_over != null && (
                <p className="border-t border-line px-4 py-2.5 text-[12px] text-muted">
                  Market no-vig over {pct(nvOver)} · model {pct(o.p_over)} · edge on the over <span className={o.p_over - nvOver > 0 ? 'text-pos' : 'text-neg'}>{pts(o.p_over - nvOver)}</span>
                </p>
              )}
            </Card>
            {picks.length > 0 && (
              <Card>
                <CardHead title="On today's board" />
                <ul className="divide-y divide-line">
                  {picks.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 px-4 py-2.5 text-[12.5px]">
                      <span>{p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label}</span>
                      <span className="num ml-auto text-pos">{pct(p.ev)} EV</span>
                    </li>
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
