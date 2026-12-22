import { cx, tipStyle } from '../lib/styles'
import { useState } from 'react'
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { Card, CardHead, Empty, ErrorNote, Kpi, Loading, PageHead, Segmented } from '../components/ui'
import { useData } from '../lib/data'
import { LEAGUE_NAME, pct, posNeg, units } from '../lib/format'
import type { HealthEntry, Verdict } from '../lib/types'

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  edge: { label: 'Edge', cls: 'bg-pos-soft text-pos' },
  promising: { label: 'Promising', cls: 'bg-brand-soft text-brand' },
  calibrated: { label: 'Calibrated', cls: 'bg-surface-3 text-ink-2' },
  no_edge: { label: 'No edge', cls: 'bg-neg-soft text-neg' },
  insufficient: { label: 'Too little data', cls: 'bg-warn-soft text-warn' },
  assumed: { label: 'Assumed prices', cls: 'bg-warn-soft text-warn' },
}

export function VerdictTag({ v }: { v: Verdict }) {
  return <span className={cx('rounded px-1.5 py-px text-[11px] font-semibold', VERDICT[v].cls)}>{VERDICT[v].label}</span>
}

function label(key: string) {
  const [lg, m] = key.split('|')
  return `${LEAGUE_NAME[lg] ?? lg} ${m ?? 'props'}`
}

export default function HealthPage() {
  const health = useData('health')
  const [kind, setKind] = useState<'props' | 'games'>('props')
  const h = health.data
  const [sel, setSel] = useState<string | null>(null)
  if (health.error) return <ErrorNote error={health.error} />
  if (health.loading || !h) return <div className="card"><Loading /></div>
  const entries = Object.entries(kind === 'props' ? h.props : h.games)
  const key = sel && entries.some(([k]) => k === sel) ? sel : entries[0]?.[0]
  const e = entries.find(([k]) => k === key)?.[1]

  return (
    <>
      <PageHead title="Model Health" sub={`Walk-forward tests use games held out of training. Report file dated ${h.updated?.slice(0, 10) ?? '—'}.`} />
      <div className="card mb-4 px-4 py-3 text-[12.5px] text-ink-2">
        <b className="text-ink">Evidence standard</b> · Promotion requires improved Brier score and log loss versus the market, positive closing value, and positive lower ROI bounds in both replay and forward tests at real pregame prices. Estimates on the board can appear before a model passes this test.
        {(Object.keys(VERDICT) as Verdict[]).map((v) => {
          const names = [...Object.entries(h.props).filter(([, x]) => x.verdict === v).map(([k]) => `${LEAGUE_NAME[k] ?? k} props`),
            ...Object.entries(h.games).filter(([, x]) => x.verdict === v).map(([k]) => label(k))]
          return names.length ? <span key={v} className="mt-1.5 flex flex-wrap items-center gap-1.5"><VerdictTag v={v} />{names.join(', ')}</span> : null
        })}
      </div>

      <div className="mb-4 grid grid-cols-4 gap-3 max-xl:grid-cols-2">
        <Kpi label="Live best bets" value={units(h.live.overall.units)} tone={(h.live.overall.units ?? 0) >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(h.live.overall.roi)} · {((h.live.overall.wins ?? 0) + (h.live.overall.losses ?? 0)).toLocaleString()} decisions</>} />
        <Kpi label="Beat the close" value={pct(h.live.overall.clv_beat)} tone={(h.live.overall.clv_beat ?? 0) > 0.5 ? 'pos' : null} foot="Best bets" />
        <Kpi label="All priced plays" value={units(h.live.plays.units)} tone={(h.live.plays.units ?? 0) >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(h.live.plays.roi)}</>} />
        <Kpi label="Posted parlays" value={units(h.live.parlays.units)} tone={(h.live.parlays.units ?? 0) >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(h.live.parlays.roi)}</>} />
      </div>

      <div className="mb-3"><Segmented value={kind} onChange={(v) => { setKind(v); setSel(null) }} options={[{ value: 'props', label: 'Player props' }, { value: 'games', label: 'Game lines' }]} /></div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] [&>*]:min-w-0">
        <Card>
          <CardHead title="Backtests" sub="Select a model for details" />
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Model</th><th>Tests</th><th>Brier vs market</th><th>Verdict</th></tr></thead>
            <tbody>
              {entries.map(([k, x]) => {
                const better = x.brier_blend != null && x.brier_market != null ? x.brier_market - x.brier_blend : null
                return (
                  <tr key={k} className={cx('row-link', k === key && 'row-sel')} onClick={() => setSel(k)}>
                    <td><button aria-pressed={key === k} className="text-left font-medium hover:underline">{kind === 'props' ? `${LEAGUE_NAME[k] ?? k} props` : label(k)}</button></td>
                    <td className="num text-muted">{x.n.toLocaleString()}</td>
                    <td className={cx('num', posNeg(better))}>{better == null ? '—' : better === 0 ? 'Equal' : `${better > 0 ? 'better' : 'worse'} ${Math.abs(better).toFixed(4)}`}</td>
                    <td><VerdictTag v={x.verdict} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        </Card>
        {e && key ? <Detail name={kind === 'props' ? `${LEAGUE_NAME[key] ?? key} props` : label(key)} e={e} /> : <Card><Empty title="No backtests yet." /></Card>}
      </div>

      <Card className="mt-3">
        <CardHead title="Live record by grade" sub="All priced plays" />
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Grade</th><th>Picks</th><th>Hit</th><th>Units</th><th>ROI</th></tr></thead>
          <tbody>
            {Object.entries(h.live.by_grade).map(([g, r]) => (
              <tr key={g}><td className="font-medium">{g}</td><td className="num">{r.n}</td><td className="num">{pct(r.hit)}</td>
                <td className={cx('num', posNeg(r.units))}>{units(r.units)}</td><td className={cx('num', posNeg(r.roi))}>{pct(r.roi)}</td></tr>
            ))}
          </tbody>
        </table></div>
      </Card>
    </>
  )
}

function Detail({ name, e }: { name: string; e: HealthEntry }) {
  const cal = e.likely.map((b) => ({ x: b.predicted, y: b.hit, n: b.bets, bucket: b.bucket }))
  return (
    <Card>
      <CardHead title={name} right={<VerdictTag v={e.verdict} />} />
      <p className="border-b border-line px-4 py-2.5 text-[12.5px] text-ink-2">
        {e.verdict_text}{e.first_test ? ` Tested since ${e.first_test}.` : ''}{e.assumed_prices ? ' This test assumed −110 prices.' : ''}
      </p>
      <div className="grid grid-cols-3 border-b border-line text-center [&>*:not(:last-child)]:border-r [&>*]:border-line">
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Brier: market</span><b className="num">{e.brier_market?.toFixed(4) ?? '—'}</b></div>
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Brier: raw model</span><b className="num">{e.brier_raw_model?.toFixed(4) ?? '—'}</b></div>
        <div className="px-2 py-2.5"><span className="block text-[11px] text-muted">Brier: blend</span><b className="num">{e.brier_blend?.toFixed(4) ?? '—'}</b></div>
      </div>
      {e.bets.length > 0 && (
        <p className="border-b border-line px-4 py-2 text-[11.5px] text-muted">
          {e.bets_basis === 'pregame'
            ? <>Bets priced <b className="text-ink-2">before the game started</b> only (stricter){(() => {
                const a = e.bets_all?.find((b) => b.min_ev === 0.02), p = e.bets.find((b) => b.min_ev === 0.02)
                return a?.roi != null && p?.roi != null ? `. At 2%+ EV, ROI is ${pct(p.roi)} before the game and ${pct(a.roi)} across all timestamps` : ''
              })()}.</>
            : 'All backtest bets.'}
        </p>
      )}
      {e.bets.length > 0 && (
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Min EV</th><th>Bets</th><th>Hit</th><th>ROI</th><th>95% range</th></tr></thead>
          <tbody>
            {e.bets.map((b) => (
              <tr key={b.min_ev}>
                <td className="num">≥ {pct(b.min_ev, 0)}</td><td className="num">{b.bets.toLocaleString()}</td><td className="num">{pct(b.hit)}</td>
                <td className={cx('num', posNeg(b.roi))}>{pct(b.roi)}</td>
                <td className="num text-muted">{b.roi_lo != null ? `${pct(b.roi_lo)} to ${pct(b.roi_hi)}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {cal.length > 1 && (
        <div className="border-t border-line px-2 py-3">
          <h3 className="px-2 text-[12px] font-semibold text-ink-2">Predicted vs actual hit rate</h3>
          <ResponsiveContainer width="100%" height={200}>
            <ScatterChart margin={{ top: 8, right: 12, bottom: 0, left: -10 }}>
              <CartesianGrid />
              <XAxis type="number" dataKey="x" domain={[0.45, 0.95]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tickLine={false} />
              <YAxis type="number" dataKey="y" domain={[0.45, 0.95]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tickLine={false} width={46} />
              <ZAxis dataKey="n" range={[30, 220]} />
              <ReferenceLine segment={[{ x: 0.45, y: 0.45 }, { x: 0.95, y: 0.95 }]} stroke="var(--border-2)" strokeDasharray="3 3" />
              <Tooltip contentStyle={tipStyle} formatter={(v, n) => [n === 'n' ? Number(v).toLocaleString() : `${(Number(v) * 100).toFixed(1)}%`, n === 'x' ? 'Predicted' : n === 'y' ? 'Actual' : 'Bets']} />
              <Scatter data={cal} fill="var(--brand)" isAnimationActive={false} />
            </ScatterChart>
          </ResponsiveContainer>
          <p className="px-2 text-[11.5px] text-muted">Dots below the dashed line indicate overconfidence.</p>
        </div>
      )}
    </Card>
  )
}
