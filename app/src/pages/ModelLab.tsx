import { useState } from 'react'
import { Link } from 'react-router'
import { Card, CardHead, Empty, ErrorNote, Loading, PageHead, Segmented, Stat } from '../components/ui'
import { useData } from '../lib/data'
import { pct, posNeg, pts, signedPct, units } from '../lib/format'

const names: Record<string, string> = {
  posted: 'As posted', side: 'Side calibration', workload: 'Workload', boost: 'Boosted trees', ensemble: 'Ensemble',
}
const workloads: Record<string, string> = {
  nba: 'minutes', nhl: 'ice time or shots faced', nfl: 'attempts, targets or touches',
}
function interval(lo: number | null, hi: number | null) {
  return lo == null || hi == null ? 'Insufficient dates' : pct(lo) + ' to ' + pct(hi)
}

export default function ModelLab() {
  const { data, error, loading } = useData('lab')
  const [league, setLeague] = useState('nba')
  const [mode, setMode] = useState<'replay' | 'forward'>('replay')
  const [model, setModel] = useState('posted')
  if (loading) return <Loading />
  if (!data || error) return <ErrorNote error={error} />
  const group = data[mode][league]
  const selected = group?.models[model]
  const history = mode === 'replay'
  return (
    <>
      <PageHead title="Model Lab" sub="Shadow forecasts only. These comparisons never change the published picks."
        actions={<Link className="btn" to="/health">Model health</Link>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented value={league} onChange={setLeague} options={['nba', 'nhl', 'nfl'].map(value => ({ value, label: value.toUpperCase() }))} />
        <Segmented value={mode} onChange={setMode} options={[{ value: 'replay', label: 'Replay' }, { value: 'forward', label: 'Forward' }]} />
      </div>
      <Card>
        <CardHead title={history ? 'Historical replay' : 'Forward test'} sub={history ?
          data.since + ' through ' + new Date(Date.parse(data.until) - 1).toISOString().slice(0, 10) + ' UTC · exploratory' :
          data.captured + ' forecasts captured across all sports'} />
        {!selected ? <Empty title="No settled forecasts yet.">Only quotes saved before the start count. New results appear after grading.</Empty> :
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Model</th><th>Brier ↓</th><th className="max-sm:hidden">Log loss ↓</th><th>Plays</th><th>ROI</th><th className="max-md:hidden">95% range</th></tr></thead>
                <tbody>
                  {Object.entries(group.models).map(([key, score]) => score && (
                    <tr key={key} className={'row-link ' + (key === model ? 'row-sel' : '')} onClick={() => setModel(key)}>
                      <td className="max-sm:whitespace-normal"><button className="text-left font-medium hover:underline" aria-pressed={model === key}>{names[key]}</button></td>
                      <td className="num">{score.brier.toFixed(4)}</td>
                      <td className="num max-sm:hidden">{score.log_loss.toFixed(4)}</td>
                      <td className="num">{score.bets}</td>
                      <td className={'num ' + posNeg(score.roi)}>{signedPct(score.roi)}</td>
                      <td className="num max-md:hidden">{interval(score.lo, score.hi)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">
              Lower Brier and log loss indicate better probabilities across all {selected.n} settled quotes. Returns use one unit on each selected side with estimated EV above 0% through 6%. Select a model for details.
            </p>
          </>}
      </Card>
      {selected && <div className="mt-4 grid items-start gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHead title={names[model]} sub={selected.days + ' game dates with selections'} />
          <div className="grid grid-cols-2 [&>*]:border-b [&>*]:border-line [&>*:nth-child(odd)]:border-r">
            <Stat label="Net result" value={units(selected.units, 2)} tone={posNeg(selected.units)} />
            <Stat label="95% ROI range" value={interval(selected.lo, selected.hi)} />
            <Stat label="Log loss" value={selected.log_loss.toFixed(4)} />
            <Stat label="Forecast minus hit rate" value={pts(selected.bias) + ' pp'} />
            {(['over', 'under'] as const).map((side) => {
              const stats = selected.sides[side]
              return <Stat key={side} label={side === 'over' ? 'Over bias' : 'Under bias'}
                value={stats ? pts(stats.bias) + ' pp' : '—'} sub={(stats?.n ?? 0) + ' forecasts'} />
            })}
          </div>
          <p className="px-4 py-3 text-xs leading-relaxed text-muted">Positive bias means overconfidence. Compared with the posted rule, the change in return per available quote is {signedPct(selected.delta, 2)}. The 95% range is {interval(selected.delta_interval[0], selected.delta_interval[1])}.</p>
        </Card>
        <Card>
          <CardHead title="Market comparison" sub={group.market_n + ' matched two-sided quotes'} />
          {group.market_n ? <div className="grid grid-cols-2">
            <Stat label="No-vig market Brier" value={group.market_brier?.toFixed(4)} />
            <Stat label="Matched model Brier" value={group.paired_brier[model]?.toFixed(4)} />
            <Stat label="Mean closing value" value={signedPct(selected.mean_clv)} sub={selected.clv_n + ' same-line observations in the last hour'} />
          </div> : <p className="px-4 py-4 text-[13px] text-muted">No matched market benchmark. Historical single-sided prices cannot establish the fair market probability. Missing odds are never filled with assumed prices here.</p>}
        </Card>
      </div>}
      <div className="mt-4 grid gap-2 text-xs leading-relaxed text-muted">
        <p>Each league trains separately using results graded before the forecast day. Workload adds recent {workloads[league]} to side calibration. The ensemble averages all four forecasts. Models can match the baseline when history is limited.</p>
        <p>Only previously published sides are compared. The replay uses reconstructed box scores with a 24-hour delay. Ranges resample whole game dates and can be unreliable on short samples. No model has been promoted.</p>
        <p className="num">{data.version} · {data.generated.slice(0, 10)}</p>
      </div>
    </>
  )
}
