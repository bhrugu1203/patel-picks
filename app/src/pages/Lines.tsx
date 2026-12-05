import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LineHistory } from '../components/charts'
import { Card, CardHead, cx, Empty, ErrorNote, LeagueTag, Loading, PageHead, Segmented, TeamBadge } from '../components/ui'
import { useData } from '../lib/data'
import { fmtOdds, LEAGUE_NAME, spread, timeET } from '../lib/format'
import { setSettings, useSettings } from '../lib/settings'
import type { Game, LineMarket } from '../lib/types'

type Kind = 'spread' | 'total' | 'moneyline'

function fmtMove(k: Kind, m?: number) {
  if (m == null || m === 0) return '—'
  if (k === 'moneyline') return `${m > 0 ? '+' : ''}${(m * 100).toFixed(1)} pts`
  return `${m > 0 ? '+' : ''}${m}`
}

function current(m: LineMarket | undefined, k: Kind) {
  const last = m?.series.at(-1)
  if (!last) return null
  return k === 'moneyline' ? last[2] : last[1]
}

export default function LinesPage() {
  const s = useSettings()
  const slate = useData('slate')
  const lines = useData('lines')
  const [kind, setKind] = useState<Kind>('spread')
  const [movedOnly, setMovedOnly] = useState(false)
  const [sel, setSel] = useState<string | null>(null)

  const byId = useMemo(() => new Map((slate.data?.games ?? []).map((g) => [g.id, g])), [slate.data])
  const rows = useMemo(() => {
    const out: { g: Game; m: LineMarket; flagged: boolean }[] = []
    for (const [id, v] of Object.entries(lines.data ?? {})) {
      const g = byId.get(id)
      const m = v.markets[kind]
      if (!g || !m || g.status === 'final') continue
      if (s.league !== 'all' && g.league !== s.league) continue
      const flagged = v.flags.some((f) => f.market === kind)
      if (movedOnly && !m.move) continue
      out.push({ g, m, flagged })
    }
    return out.sort((a, b) => Math.abs(b.m.move ?? 0) - Math.abs(a.m.move ?? 0))
  }, [lines.data, byId, kind, movedOnly, s.league])

  if (lines.error) return <ErrorNote error={lines.error} />
  const selected = rows.find((r) => r.g.id === sel) ?? rows[0]
  const flags = rows.filter((r) => r.flagged).length

  return (
    <>
      <PageHead title="Line Movement" sub="Where each line opened and where it is now. Snapshots every 30 minutes from the free ESPN feed (DraftKings)." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'spread', label: 'Spread' }, { value: 'total', label: 'Total' }, { value: 'moneyline', label: 'Moneyline' }]} />
        <Segmented value={s.league} onChange={(v) => setSettings({ league: v })}
          options={[{ value: 'all', label: 'All' }, ...Object.keys(LEAGUE_NAME).map((l) => ({ value: l, label: LEAGUE_NAME[l] }))]} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={movedOnly} onChange={(e) => setMovedOnly(e.target.checked)} /> Moved only
        </label>
        {flags > 0 && <span className="chip ml-auto text-warn">{flags} big move{flags > 1 ? 's' : ''}</span>}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_420px] [&>*]:min-w-0">
        <Card>
          <CardHead title={`${rows.length} games`} sub="sorted by size of move" />
          {lines.loading || slate.loading ? <Loading /> : !rows.length ? <Empty title="No line data for this filter yet." /> : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Game</th><th>Start</th><th>Open</th><th>Now</th><th>Move</th></tr></thead>
                <tbody>
                  {rows.map(({ g, m, flagged }) => {
                    const fmt = (v: number | null | undefined) => (kind === 'moneyline' ? fmtOdds(v, s.odds) : kind === 'spread' ? spread(v) : v ?? '—')
                    const open = kind === 'moneyline' ? m.open?.price : m.open?.line
                    return (
                      <tr key={g.id} className={cx('row-link', selected?.g.id === g.id && 'row-sel')} onClick={() => setSel(g.id)}>
                        <td>
                          <div className="flex items-center gap-2">
                            <TeamBadge team={g.away} size={20} /><TeamBadge team={g.home} size={20} />
                            <span className="font-medium">{g.away.abbr} @ {g.home.abbr}</span>
                            <LeagueTag league={g.league} />
                          </div>
                        </td>
                        <td className="num text-muted">{timeET(g.start)}</td>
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
        <div className="sticky top-[68px]">
          <Card>
            {selected ? (
              <>
                <CardHead title={<Link className="hover:text-brand" to={`/game/${selected.g.id}`}>{selected.g.away.short} @ {selected.g.home.short}</Link>}
                  sub={kind === 'spread' ? `${selected.g.home.abbr} spread` : kind} />
                <div className="px-3 py-3"><LineHistory m={selected.m} kind={kind} height={220} /></div>
                <p className="border-t border-line px-4 py-2.5 text-[12px] text-muted">
                  {kind === 'moneyline' ? 'Moneyline move shown as change in the home side\'s no-vig win chance.' : 'Spread is from the home team\'s side.'}
                  {' '}Big moves: spread ≥ 1.5, total ≥ 2, moneyline ≥ 4 pts.
                </p>
              </>
            ) : <Empty title="Pick a game." />}
          </Card>
        </div>
      </div>
    </>
  )
}
