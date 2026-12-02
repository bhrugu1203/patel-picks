import { useMemo, useState } from 'react'
import { UnitsArea } from '../components/charts'
import { Book, Card, CardHead, cx, Empty, ErrorNote, Grade, Kpi, LeagueTag, Loading, PageHead, Segmented } from '../components/ui'
import { useData } from '../lib/data'
import { fmtOdds, LEAGUE_NAME, pct, posNeg, units } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Rec } from '../lib/types'

const wl = (r?: Rec) => (r ? `${r.wins ?? 0}–${r.losses ?? 0}${r.pushes ? `–${r.pushes}` : ''}` : '—')

function Breakdown({ title, rows, label = (k: string) => k }: { title: string; rows: Record<string, Rec>; label?: (k: string) => string }) {
  const list = Object.entries(rows).filter(([, r]) => (r.wins ?? 0) + (r.losses ?? 0) > 0).sort((a, b) => b[1].n - a[1].n)
  return (
    <Card>
      <CardHead title={title} />
      {!list.length ? <Empty title="Nothing graded yet." /> : (
        <table className="tbl">
          <thead><tr><th>{title.replace('By ', '')}</th><th>Record</th><th>Hit</th><th>Units</th><th>ROI</th></tr></thead>
          <tbody>
            {list.map(([k, r]) => (
              <tr key={k}>
                <td className="font-medium">{label(k)}</td>
                <td className="num">{wl(r)}</td>
                <td className="num">{pct(r.hit)}</td>
                <td className={cx('num', posNeg(r.units))}>{units(r.units)}</td>
                <td className={cx('num', posNeg(r.roi))}>{pct(r.roi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}

export default function RecordPage() {
  const s = useSettings()
  const record = useData('record')
  const [src, setSrc] = useState<'all' | 'best' | 'play' | 'lean'>('best')
  const [res, setRes] = useState<'all' | 'win' | 'loss' | 'pending'>('all')
  const r = record.data
  const curve = useMemo(() => {
    const days = [...(r?.by_day ?? [])].sort((a, b) => a.day.localeCompare(b.day))
    return days.reduce<{ x: string; u: number }[]>((acc, d) => [...acc, { x: d.day.slice(5), u: Math.round(((acc.at(-1)?.u ?? 0) + (d.units ?? 0)) * 100) / 100 }], [])
  }, [r])
  if (record.error) return <ErrorNote error={record.error} />
  if (record.loading || !r) return <div className="card"><Loading /></div>
  const recent = r.recent.filter((x) => (src === 'all' || x.src === src) && (res === 'all' || (res === 'pending' ? !x.result : x.result === res))).slice(0, 200)
  const ov = r.overall

  return (
    <>
      <PageHead title="Track Record" sub="Every posted pick, graded automatically from box scores. Append-only: picks are never edited or removed after posting." />
      <div className={cx('card mb-4 px-4 py-3 text-[12.5px]', (ov.units ?? 0) < 0 ? 'border-warn/30 bg-warn-soft text-warn' : 'text-ink-2')}>
        {(ov.units ?? 0) < 0
          ? <>The live best-bet record is <b>down {units(Math.abs(ov.units ?? 0)).replace('+', '')}</b> ({pct(ov.roi)} ROI over {ov.n.toLocaleString()} picks). It beats the closing line {pct(ov.clv_beat, 0)} of the time, which usually precedes profit, but it has not turned into profit yet. We show this as it is.</>
          : <>The live best-bet record is up {units(ov.units)} ({pct(ov.roi)} ROI). Small samples swing; judge it by closing-line value too.</>}
      </div>
      <div className="mb-4 grid grid-cols-4 gap-3 max-xl:grid-cols-2">
        <Kpi label="Best bets" value={wl(ov)} foot={<>Hit {pct(ov.hit)} · {ov.pending} pending</>} />
        <Kpi label="Best bets · units" value={units(ov.units)} tone={(ov.units ?? 0) >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(ov.roi)} · 1u flat</>} />
        <Kpi label="Beat the closing line" value={pct(ov.clv_beat)} tone={(ov.clv_beat ?? 0) > 0.5 ? 'pos' : null}
          hint={r.definitions.clv_beat} foot="Share of best bets" />
        <Kpi label="All priced plays" value={units(r.plays.units)} tone={(r.plays.units ?? 0) >= 0 ? 'pos' : 'neg'} foot={<>{wl(r.plays)} · ROI {pct(r.plays.roi)}</>} />
      </div>

      <Card className="mb-3">
        <CardHead title="Best bets · cumulative units" sub="1 unit per pick, by day" />
        <div className="px-2 py-3">{curve.length > 1 ? <UnitsArea data={curve} height={240} /> : <Empty title="Not enough days yet." />}</div>
      </Card>

      <div className="mb-3 grid gap-3 lg:grid-cols-2">
        <Breakdown title="By grade" rows={r.by_grade} label={(k) => `Grade ${k}`} />
        <Breakdown title="By league" rows={r.by_league} label={(k) => LEAGUE_NAME[k] ?? k} />
        <Breakdown title="By side" rows={r.by_side} label={(k) => (k === 'over' ? 'Overs' : k === 'under' ? 'Unders' : k)} />
        <Breakdown title="By stat" rows={r.by_stat} />
      </div>

      <Card className="mb-3">
        <CardHead title="Pick log" sub={`${recent.length} shown`}
          right={<>
            <Segmented value={src} onChange={setSrc} options={[{ value: 'best', label: 'Best bets' }, { value: 'play', label: 'Plays' }, { value: 'lean', label: 'Leans' }, { value: 'all', label: 'All' }]} />
            <Segmented value={res} onChange={setRes} options={[{ value: 'all', label: 'Any' }, { value: 'win', label: 'Wins' }, { value: 'loss', label: 'Losses' }, { value: 'pending', label: 'Pending' }]} />
          </>} />
        {!recent.length ? <Empty title="No picks for this filter." /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Posted</th><th>Pick</th><th>Price</th><th className="max-md:hidden">Close</th><th className="max-md:hidden">Actual</th><th>Result</th><th>Units</th><th className="max-sm:hidden">Grade</th></tr></thead>
              <tbody>
                {recent.map((x, i) => (
                  <tr key={i}>
                    <td className="num text-muted">{x.posted.slice(5, 10)}</td>
                    <td className="max-md:whitespace-normal">
                      <span className="inline-flex items-center gap-2"><LeagueTag league={x.league} /><b className="font-semibold">{x.player}</b></span>
                      <small className="block text-[11.5px] text-muted">{x.side === 'over' ? 'Over' : 'Under'} {x.line} {x.label}</small>
                    </td>
                    <td><span className="inline-flex items-center gap-1.5"><Book name={x.book} /><span className="num">{fmtOdds(x.price, s.odds)}</span></span></td>
                    <td className="num text-muted max-md:hidden">{x.close_line ?? '—'} {x.close_price != null ? `(${fmtOdds(x.close_price, s.odds)})` : ''}</td>
                    <td className="num max-md:hidden">{x.actual ?? '—'}</td>
                    <td><ResultTag r={x.result} /></td>
                    <td className={cx('num', posNeg(x.profit))}>{x.profit == null ? '—' : units(x.profit, 2)}</td>
                    <td className="max-sm:hidden">{x.grade ? <Grade g={x.grade} /> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {r.parlay_recent.length > 0 && (
        <Card className="mb-3">
          <CardHead title="Parlays" sub={`${wl(r.parlays)} · ${units(r.parlays.units)} · ROI ${pct(r.parlays.roi)}`} />
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Posted</th><th>Parlay</th><th>Price</th><th>Chance</th><th>Result</th><th>Units</th></tr></thead>
              <tbody>
                {r.parlay_recent.slice(0, 60).map((x, i) => (
                  <tr key={i}>
                    <td className="num text-muted">{x.posted.slice(5, 10)}</td>
                    <td>{x.name}</td>
                    <td className="num">{fmtOdds(x.price, s.odds)}</td>
                    <td className="num">{pct(x.p)}</td>
                    <td><ResultTag r={x.result as 'win' | null} /></td>
                    <td className={cx('num', posNeg(x.profit))}>{x.profit == null ? '—' : units(x.profit, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <CardHead title="Definitions" />
        <dl className="grid gap-1.5 px-4 py-3 text-[12.5px]">
          {Object.entries(r.definitions).map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="w-24 flex-none font-medium text-ink-2">{k === 'clv_beat' ? 'Beat close' : k[0].toUpperCase() + k.slice(1)}</dt><dd className="text-muted">{v}</dd></div>
          ))}
        </dl>
      </Card>
    </>
  )
}

function ResultTag({ r }: { r: string | null }) {
  if (!r) return <span className="text-[12px] text-muted">Pending</span>
  const cls = r === 'win' ? 'bg-pos-soft text-pos' : r === 'loss' ? 'bg-neg-soft text-neg' : 'bg-surface-3 text-ink-2'
  return <span className={cx('rounded px-1.5 py-px text-[11px] font-semibold capitalize', cls)}>{r}</span>
}
