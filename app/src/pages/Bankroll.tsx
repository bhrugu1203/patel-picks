import { useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { tipStyle, UnitsArea } from '../components/charts'
import { Card, CardHead, cx, Empty, Field, Kpi, PageHead } from '../components/ui'
import { addBet, betClv, betStats, type BetResult, fromCsv, lossSince, removeBet, replaceBets, simulateVariance, toCsv, updateBet, useBets } from '../lib/bets'
import { fmtOdds, LEAGUE_NAME, pct, posNeg, signedPct, todayET, units } from '../lib/format'
import { americanToDecimal, profitUnits } from '../lib/odds'
import { useSettings } from '../lib/settings'

const RESULTS: BetResult[] = ['pending', 'win', 'loss', 'push', 'void']

function weekStart(day: string) {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

export default function Bankroll() {
  const s = useSettings()
  const bets = useBets()
  const st = useMemo(() => betStats(bets), [bets])
  const today = todayET()
  const unit$ = s.bankroll * s.unitPct
  const lostToday = lossSince(bets, today)
  const lostWeek = lossSince(bets, weekStart(today))
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const exportCsv = () => {
    const blob = new Blob([toCsv(bets)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `patel-picks-bets-${today}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const importCsv = async (f: File) => {
    const { bets: incoming, skipped } = fromCsv(await f.text())
    replaceBets([...incoming, ...bets])
    setMsg(`Imported ${incoming.length} bet${incoming.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} unreadable row${skipped === 1 ? '' : 's'}` : ''}.`)
  }

  return (
    <>
      <PageHead title="Bankroll" sub="Your own bet log, stored only in this browser. Nothing is uploaded; export a CSV to back it up."
        actions={<>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import CSV</button>
          <button className="btn" onClick={exportCsv} disabled={!bets.length}>Export CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = '' }} />
        </>} />
      {msg && <p className="card mb-3 px-4 py-2.5 text-[12.5px] text-ink-2">{msg}</p>}

      <div className="mb-4 grid grid-cols-4 gap-3 max-xl:grid-cols-2">
        <Kpi label="Bankroll" value={`$${(s.bankroll + st.profit * unit$).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
          foot={<>Start ${s.bankroll.toLocaleString()} · 1u = ${unit$.toFixed(2)}</>} />
        <Kpi label="Profit" value={units(st.profit, 2)} tone={st.profit >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(st.roi)} · {st.wins}–{st.losses}{st.pushes ? `–${st.pushes}` : ''}</>} />
        <Kpi label="Avg closing-line value" value={signedPct(st.avgClv)} tone={st.avgClv == null ? null : st.avgClv > 0 ? 'pos' : 'neg'}
          hint="Your price compared with the no-vig closing price. Positive CLV over many bets is the best early sign of real skill."
          foot={<>Beat close {pct(st.clvBeat, 0)} of bets with a close</>} />
        <Kpi label="Max drawdown" value={`${st.maxDrawdown.toFixed(2)}u`} foot={<>Longest losing run {st.longestLoss}</>} />
      </div>

      {(s.dailyLossLimit != null || s.weeklyLossLimit != null) && (
        <div className="card mb-4 flex flex-wrap gap-x-6 gap-y-1 px-4 py-2.5 text-[12.5px] text-ink-2">
          {s.dailyLossLimit != null && <span>Today: lost <b className="num">{lostToday.toFixed(2)}u</b> of your {s.dailyLossLimit}u limit</span>}
          {s.weeklyLossLimit != null && <span>This week: lost <b className="num">{lostWeek.toFixed(2)}u</b> of your {s.weeklyLossLimit}u limit</span>}
        </div>
      )}

      <div className="mb-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_360px] [&>*]:min-w-0">
        <Card>
          <CardHead title="Equity" sub="cumulative units, settled bets in date order" />
          <div className="px-2 py-3">{st.equity.length > 2 ? <UnitsArea data={st.equity.map((e) => ({ x: e.date.slice(5), u: e.units }))} height={220} /> : <Empty title="Settle a few bets to see your curve." />}</div>
        </Card>
        <AddBet />
      </div>

      <Card className="mb-3">
        <CardHead title="Bets" sub={`${st.n} logged · ${st.pending} pending`} />
        {!bets.length ? <Empty title="No bets yet.">Use “Add to tracker” on any pick, or log one by hand above.</Empty> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Bet</th><th>Odds</th><th>Stake</th><th>Result</th><th className="max-md:hidden">Close</th><th className="max-md:hidden">CLV</th><th>P/L</th><th /></tr></thead>
              <tbody>
                {bets.map((b) => {
                  const clv = betClv(b)
                  const pl = b.result === 'pending' ? null : profitUnits(b.result, b.odds, b.stake)
                  return (
                    <tr key={b.id}>
                      <td className="num text-muted">{b.date.slice(5)}</td>
                      <td className="max-md:whitespace-normal"><b className="font-medium">{b.desc}</b><small className="block text-[11.5px] text-muted">{LEAGUE_NAME[b.league] ?? b.league} · {b.book}</small></td>
                      <td className="num">{fmtOdds(b.odds, s.odds)}</td>
                      <td className="num">{b.stake}u</td>
                      <td>
                        <select className="input h-7 w-auto py-0 text-[12px]" value={b.result} onChange={(e) => updateBet(b.id, { result: e.target.value as BetResult })} aria-label="Result">
                          {RESULTS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </td>
                      <td className="max-md:hidden">
                        <input className="input num h-7 w-20 py-0 text-[12px]" placeholder="close" defaultValue={b.closeOdds ?? ''} aria-label="Closing odds"
                          onBlur={(e) => { const v = Number(e.target.value); updateBet(b.id, { closeOdds: e.target.value && Number.isFinite(v) && Math.abs(v) >= 100 ? v : null }) }} />
                      </td>
                      <td className={cx('num max-md:hidden', posNeg(clv))}>{signedPct(clv)}</td>
                      <td className={cx('num', posNeg(pl))}>{pl == null ? '—' : units(pl, 2)}</td>
                      <td><button className="text-[12px] text-muted hover:text-neg" onClick={() => removeBet(b.id)} aria-label="Delete bet">Delete</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Variance />
    </>
  )
}

function AddBet() {
  const [f, setF] = useState({ desc: '', league: 'nba', book: 'DraftKings', odds: '-110', stake: '1', date: todayET() })
  const odds = Number(f.odds), stake = Number(f.stake)
  const ok = f.desc.trim() && Number.isFinite(odds) && Math.abs(odds) >= 100 && stake > 0
  return (
    <Card>
      <CardHead title="Log a bet" />
      <form className="grid gap-2.5 p-4" onSubmit={(e) => {
        e.preventDefault()
        if (!ok) return
        addBet({ date: f.date, league: f.league, desc: f.desc.trim(), market: '', book: f.book, odds, stake, closeOdds: null, closeOppOdds: null, result: 'pending', modelP: null, source: 'manual' })
        setF({ ...f, desc: '' })
      }}>
        <Field label="Bet"><input className="input" placeholder="e.g. Knicks -3.5" value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="League">
            <select className="input" value={f.league} onChange={(e) => setF({ ...f, league: e.target.value })}>
              {Object.entries(LEAGUE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Book">
            <select className="input" value={f.book} onChange={(e) => setF({ ...f, book: e.target.value })}>
              {['DraftKings', 'FanDuel', 'BetMGM', 'Caesars', 'BetRivers', 'Fanatics', 'Kalshi'].map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Odds (American)"><input className="input num" inputMode="numeric" value={f.odds} onChange={(e) => setF({ ...f, odds: e.target.value })} /></Field>
          <Field label="Stake (units)"><input className="input num" inputMode="decimal" value={f.stake} onChange={(e) => setF({ ...f, stake: e.target.value })} /></Field>
        </div>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <button className="btn btn-primary" disabled={!ok}>Add bet</button>
        <p className="text-[11.5px] text-muted">PA-licensed books only. This app never places bets.</p>
      </form>
    </Card>
  )
}

function Variance() {
  const [n, setN] = useState(500)
  const [p, setP] = useState(0.54)
  const [odds, setOdds] = useState(-110)
  const res = useMemo(() => simulateVariance(n, p, odds, 1), [n, p, odds])
  const be = 1 / americanToDecimal(odds)
  return (
    <Card>
      <CardHead title="Variance simulator" sub="2,000 simulated runs of flat 1u bets" />
      <div className="grid gap-4 p-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <Field label={`Bets: ${n}`}><input type="range" min={50} max={2000} step={50} value={n} onChange={(e) => setN(Number(e.target.value))} /></Field>
          <Field label={`True win chance: ${pct(p)}`} hint={`Break-even at ${fmtOdds(odds)} is ${pct(be)}.`}>
            <input type="range" min={0.45} max={0.65} step={0.005} value={p} onChange={(e) => setP(Number(e.target.value))} />
          </Field>
          <Field label="Odds"><input className="input num" value={odds} onChange={(e) => { const v = Number(e.target.value); if (Math.abs(v) >= 100) setOdds(v) }} /></Field>
          <dl className="grid grid-cols-2 gap-y-1 text-[12.5px]">
            <dt className="text-muted">Expected</dt><dd className={cx('num text-right', posNeg(res.expected))}>{units(res.expected)}</dd>
            <dt className="text-muted">Chance of profit</dt><dd className="num text-right">{pct(res.pProfit, 0)}</dd>
            <dt className="text-muted">Median drawdown</dt><dd className="num text-right">{res.medianDrawdown.toFixed(1)}u</dd>
            <dt className="text-muted">Bad-luck drawdown (95th)</dt><dd className="num text-right">{res.p95Drawdown.toFixed(1)}u</dd>
          </dl>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={res.bands.map((b) => ({ ...b, outer: [b.p5, b.p95], inner: [b.p25, b.p75] }))} margin={{ top: 8, right: 8, bottom: 0, left: -6 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="step" tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis tickLine={false} axisLine={false} width={50} tickFormatter={(v) => `${v}u`} />
            <ReferenceLine y={0} stroke="var(--border-2)" />
            <Tooltip contentStyle={tipStyle} formatter={(v) => [Array.isArray(v) ? v.map((x) => `${Number(x).toFixed(1)}u`).join(' to ') : `${Number(v).toFixed(1)}u`]} labelFormatter={(l) => `After ${l} bets`} />
            <Area dataKey="outer" stroke="none" fill="var(--brand)" fillOpacity={0.1} isAnimationActive={false} name="5th–95th" />
            <Area dataKey="inner" stroke="none" fill="var(--brand)" fillOpacity={0.2} isAnimationActive={false} name="25th–75th" />
            <Line dataKey="p50" stroke="var(--brand)" strokeWidth={2} dot={false} isAnimationActive={false} name="Median" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}
