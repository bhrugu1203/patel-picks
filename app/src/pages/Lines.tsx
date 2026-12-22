import { useNow } from '../lib/time'
import { useWideLayout } from '../lib/media'
import { Dialog } from '../components/Dialog'
import { IX } from '../components/icons'
import { upcoming } from '../lib/markets'
import { cx } from '../lib/styles'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LineHistory } from '../components/charts'
import { Card, CardHead, Empty, ErrorNote, LeagueTag, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData } from '../lib/data'
import { dayLabel, fmtOdds, pts, spread, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Game, LineMarket } from '../lib/types'

type Kind = 'spread' | 'total' | 'moneyline'

function fmtMove(k: Kind, m?: number) {
  if (m == null || m === 0) return '—'
  if (k === 'moneyline') return pts(m) + ' pp'
  return `${m > 0 ? '+' : ''}${m}`
}

function current(m: LineMarket | undefined, k: Kind) {
  const last = m?.series.at(-1)
  if (!last) return null
  return k === 'moneyline' ? last[2] : last[1]
}

function LineDetail({ game, market, kind, onClose }: {
  game: Game; market: LineMarket; kind: Kind; onClose?: () => void
}) {
  const { odds } = useSettings()
  const home = game.home.abbr
  const fmt = (value?: number | null) => kind === 'moneyline' ? fmtOdds(value, odds)
    : kind === 'spread' ? spread(value) : String(value ?? '—')
  return (
    <Card className="overflow-hidden">
      <CardHead title={<Link className="hover:underline" to={`/game/${game.id}`}>{game.away.short ?? game.away.name} @ {game.home.short ?? game.home.name}</Link>}
        right={onClose && <button className="btn h-9 w-9 p-0" onClick={onClose} aria-label="Close line history"><IX /></button>} />
      <p className="px-4 pt-3 text-xs text-muted">
        {kind === 'total' ? 'Game total' : home + ' ' + kind} · {dayLabel(game.day)} {timeET(game.start)} ET
      </p>
      <div className="mt-3 grid grid-cols-3 gap-1 px-4 text-xs text-muted">
        {[
          ['Open', fmt(kind === 'moneyline' ? market.open?.price : market.open?.line)],
          ['Now', fmt(current(market, kind))], ['Move', fmtMove(kind, market.move)],
        ].map(([key, value]) => <div key={key}>{key}<b className="num mt-0.5 block text-sm font-medium text-ink">{value}</b></div>)}
      </div>
      <div className="px-3 py-3"><LineHistory m={market} kind={kind} height={210} /></div>
      <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">
        {kind === 'moneyline' ? 'The chart shows home win probability implied by the price, including vig. Moves are in percentage points (pp).'
          : kind === 'total' ? 'Move is the change in the full-game total.' : 'Spreads are shown from the home team’s perspective.'}
        {' '}Large moves begin at {kind === 'spread' ? '1.5 points' : kind === 'total' ? '2 points' : '4 percentage points'}.
      </p>
      <Link to={`/game/${game.id}`} className="btn mx-4 mb-4">Game details</Link>
    </Card>
  )
}

export default function LinesPage() {
  const s = useSettings()
  const now = useNow()
  const slate = useData('slate')
  const lines = useData('lines')
  const [kind, setKind] = useState<Kind>('spread')
  const [movedOnly, setMovedOnly] = useState(false)
  const wide = useWideLayout()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sel, setSel] = useState<string | null>(null)

  const byId = useMemo(() => new Map((slate.data?.games ?? []).map((g) => [g.id, g])), [slate.data])
  const rows = useMemo(() => {
    const out: { g: Game; m: LineMarket; flagged: boolean }[] = []
    for (const [id, v] of Object.entries(lines.data ?? {})) {
      const g = byId.get(id)
      const m = v.markets[kind]
      if (!g || !m || g.status === 'final' || !upcoming(g.start, now)) continue
      if (s.league !== 'all' && g.league !== s.league) continue
      const flagged = v.flags.some((f) => f.market === kind)
      if (movedOnly && !m.move) continue
      out.push({ g, m, flagged })
    }
    return out.sort((a, b) => Math.abs(b.m.move ?? 0) - Math.abs(a.m.move ?? 0))
  }, [lines.data, byId, kind, movedOnly, s.league, now])

  if (lines.error || slate.error) return <ErrorNote error={lines.error ?? slate.error} />
  const selected = rows.find((r) => r.g.id === sel) ?? (wide ? rows[0] : undefined)
  const flags = rows.filter((r) => r.flagged).length

  return (
    <>
      <PageHead title="Line Movement" sub="Opening and latest prices for upcoming games. ESPN · DraftKings · all times ET." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'spread', label: 'Spread' }, { value: 'total', label: 'Total' }, { value: 'moneyline', label: 'Moneyline' }]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={movedOnly} onChange={(e) => setMovedOnly(e.target.checked)} /> Moved only
        </label>
        {flags > 0 && <span className="chip ml-auto text-warn">{flags} big move{flags > 1 ? 's' : ''}</span>}
      </div>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_390px] [&>*]:min-w-0">
        <Card>
          <CardHead title={lines.loading || slate.loading ? 'Games' : `${rows.length} games`}
            sub={kind === 'moneyline' ? 'Home odds · moves in percentage points' : kind === 'spread' ? 'Home spread · largest moves first' : 'Game total · largest moves first'} />
          {lines.loading || slate.loading ? <Loading /> : !rows.length ? <Empty title="No line data for this filter yet." /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Game</th><th className="max-md:hidden">Start</th><th>Open</th><th>Now</th><th>Move</th></tr></thead>
                <tbody>
                  {rows.map(({ g, m, flagged }) => {
                    const fmt = (v: number | null | undefined) => (kind === 'moneyline' ? fmtOdds(v, s.odds) : kind === 'spread' ? spread(v) : v ?? '—')
                    const open = kind === 'moneyline' ? m.open?.price : m.open?.line
                    return (
                      <tr key={g.id} className={cx('row-link', selected?.g.id === g.id && 'row-sel')} onClick={() => { setSel(g.id); setMobileOpen(!wide) }}>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className="hidden gap-1 md:flex"><TeamBadge team={g.away} size={20} /><TeamBadge team={g.home} size={20} /></span>
                            <button aria-pressed={wide ? selected?.g.id === g.id : undefined} aria-haspopup={wide ? undefined : 'dialog'}
                              className="text-left font-medium hover:underline">{g.away.abbr ?? g.away.short} @ {g.home.abbr ?? g.home.short}</button>
                            <span className="max-md:hidden"><LeagueTag league={g.league} /></span>
                          </div>
                          <span className="block whitespace-normal text-[10.5px] text-muted md:hidden">{g.league.toUpperCase()} · {dayLabel(g.day)} {timeET(g.start)}</span>
                        </td>
                        <td className="num text-muted max-md:hidden"><small className="block">{dayLabel(g.day)}</small>{timeET(g.start)}</td>
                        <td className="num text-muted">{fmt(open)}</td>
                        <td className="num">{fmt(current(m, kind))}</td>
                        <td className={cx('num', flagged && 'font-semibold text-warn')}>{fmtMove(kind, m.move)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {selected && (wide ? (
          <div className="sticky top-[108px]">
            <LineDetail game={selected.g} market={selected.m} kind={kind} />
          </div>
        ) : mobileOpen && (
          <Dialog label="Line history" onClose={() => setMobileOpen(false)} className="w-[min(95vw,480px)]">
            <LineDetail game={selected.g} market={selected.m} kind={kind} onClose={() => setMobileOpen(false)} />
          </Dialog>
        ))}
      </div>
    </>
  )
}
