import { Dialog } from '../components/Dialog'
import { BOOK_NAMES, bookName, validPrice } from '../lib/markets'
import { cx, tipStyle } from '../lib/styles'
import { useToday, weekStart } from '../lib/time'
import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { UnitsArea } from '../components/charts'
import { Card, CardHead, Empty, Field, Kpi, PageHead } from '../components/ui'
import { addBet, betClv, betStats, type Bet, type BetResult, calendarDate, fromCsv, getBets, lossSince, newEntries, numeric, removeBet, replaceBets, simulateVariance, toCsv, updateBet, useBets } from '../lib/bets'
import { fmtOdds, LEAGUE_NAME, pct, posNeg, signedPct, todayET, units } from '../lib/format'
import { americanToDecimal, profitUnits } from '../lib/odds'
import { useSettings } from '../lib/settings'

const RESULTS: BetResult[] = ['pending', 'win', 'loss', 'push', 'void']

export default function Bankroll() {
  const s = useSettings()
  const bets = useBets()
  const st = useMemo(() => betStats(bets), [bets])
  const today = useToday()
  const unit$ = s.bankroll * s.unitPct
  const lostToday = lossSince(bets, today, today)
  const lostWeek = lossSince(bets, weekStart(today), today)
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const [editing, setEditing] = useState<string | null>(null)
  const selected = bets.find((b) => b.id === editing)

  const exportCsv = () => {
    const blob = new Blob([toCsv(bets)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `patel-picks-bets-${today}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const importCsv = async (f: File) => {
    try {
      const { bets: incoming, skipped } = fromCsv(await f.text())
      if (!incoming.length) {
        setMsg('No valid entries. Check the date, desc, odds and stake columns. Your log is unchanged.')
        return
      }
      const current = getBets()
      const extra = newEntries(incoming, current)
      if (extra.length) replaceBets([...extra, ...current])
      setMsg(`Imported ${extra.length} · ${incoming.length - extra.length} already logged · ${skipped} invalid`)
    } catch {
      setMsg('This CSV couldn’t be read. Your log is unchanged.')
    }
  }

  return (
    <>
      <PageHead title="Bankroll" sub="Personal log stored in this browser. Export a CSV for a backup."
        actions={<>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import CSV</button>
          <button className="btn" onClick={exportCsv} disabled={!bets.length}>Export CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = '' }} />
        </>} />
      {msg && <p role="status" className="card mb-3 px-4 py-2.5 text-[12.5px] text-ink-2">{msg}</p>}

      <div className="mb-4 grid grid-cols-4 gap-3 max-xl:grid-cols-2">
        <Kpi label="Bankroll" value={`$${(s.bankroll + st.profit * unit$).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
          foot={<>Start ${s.bankroll.toLocaleString()} · 1u = ${unit$.toFixed(2)}</>} />
        <Kpi label="Profit" value={units(st.profit, 2)} tone={st.profit >= 0 ? 'pos' : 'neg'} foot={<>ROI {pct(st.roi)} · {st.wins}–{st.losses}{st.pushes ? `–${st.pushes}` : ''}</>} />
        <Kpi label="Avg closing-line value" value={signedPct(st.avgClv)} tone={st.avgClv == null ? null : st.avgClv > 0 ? 'pos' : 'neg'}
          hint="Your price compared with the closing implied probability. Vig is removed only when both closing prices are entered."
          foot={<>Beat close {pct(st.clvBeat, 0)} of bets with a close</>} />
        <Kpi label="Max drawdown" value={`${st.maxDrawdown.toFixed(2)}u`} foot={<>Longest losing run {st.longestLoss}</>} />
      </div>

      {(s.dailyLossLimit != null || s.weeklyLossLimit != null) && (
        <div className="card mb-4 flex flex-wrap gap-x-6 gap-y-1 px-4 py-2.5 text-[12.5px] text-ink-2">
          {s.dailyLossLimit != null && <span>Today · lost <b className="num">{lostToday.toFixed(2)}u</b> of your {s.dailyLossLimit}u limit</span>}
          {s.weeklyLossLimit != null && <span>This week · lost <b className="num">{lostWeek.toFixed(2)}u</b> of your {s.weeklyLossLimit}u limit</span>}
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
              <thead><tr><th>Entry</th><th className="max-md:hidden">Price</th><th className="max-md:hidden">Stake</th><th>Result</th><th className="max-md:hidden">Close</th><th className="max-md:hidden">CLV</th><th>P/L</th></tr></thead>
              <tbody>
                {bets.map((b) => {
                  const clv = betClv(b)
                  const pl = b.result === 'pending' ? null : profitUnits(b.result, b.odds, b.stake)
                  return (
                    <tr className="row-link" key={b.id} onClick={() => setEditing(b.id)}>
                      <td className="max-w-72 whitespace-normal [overflow-wrap:anywhere]">
                        <button className="text-left font-medium hover:underline" aria-label={'Edit ' + b.desc}>{b.desc}</button>
                        <small className="block text-[11px] text-muted">{b.date} · {LEAGUE_NAME[b.league] ?? b.league} · {bookName(b.book) ?? 'Other'}</small>
                        <small className="num text-[11px] text-muted md:hidden">{fmtOdds(b.odds, s.odds)} · {b.stake}u</small>
                      </td>
                      <td className="num max-md:hidden">{fmtOdds(b.odds, s.odds)}</td>
                      <td className="num max-md:hidden">{b.stake}u</td>
                      <td>
                        <select className="input h-8 w-auto py-0 text-[12px]" value={b.result} onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateBet(b.id, { result: e.target.value as BetResult })} aria-label={'Result for ' + b.desc}>
                          {RESULTS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </td>
                      <td className="num max-md:hidden">{fmtOdds(b.closeOdds, s.odds)}</td>
                      <td className={cx('num max-md:hidden', posNeg(clv))}>{signedPct(clv)}</td>
                      <td className={cx('num', posNeg(pl))}>{pl == null ? '—' : units(pl, 2)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Select an entry to edit its stake, add closing prices or remove it.</p>
          </div>
        )}
      </Card>
      {selected && <EditEntry key={selected.id} entry={selected} close={() => setEditing(null)} />}

      <Variance />
    </>
  )
}

function EditEntry({ entry, close }: { entry: Bet; close: () => void }) {
  const [draft, setDraft] = useState({
    odds: String(entry.odds), stake: String(entry.stake), date: entry.date, desc: entry.desc,
    close: String(entry.closeOdds ?? ''), opposite: String(entry.closeOppOdds ?? ''),
  })
  const [removing, setRemoving] = useState(false)
  const odds = numeric(draft.odds), stake = numeric(draft.stake)
  const closeOdds = numeric(draft.close), closeOppOdds = numeric(draft.opposite)
  const valid = validPrice(odds) && stake != null && stake > 0 && Number.isFinite(profitUnits('win', odds, stake))
    && calendarDate(draft.date) && !!draft.desc.trim() &&
    (!draft.close.trim() || validPrice(closeOdds)) && (!draft.opposite.trim() || (validPrice(closeOdds) && validPrice(closeOppOdds)))
  return (
    <Dialog label="Edit entry" onClose={close} className="w-[min(92vw,430px)] p-4">
      <h2 className="text-lg font-semibold">Edit entry</h2>
      <form className="mt-3 grid gap-3" onSubmit={(e) => {
        e.preventDefault()
        if (!valid || odds == null || stake == null) return
        updateBet(entry.id, { desc: draft.desc.trim(), date: draft.date, stake, odds, closeOdds, closeOppOdds })
        close()
      }}>
        <Field label="Description"><input className="input" value={draft.desc} onChange={(e) => setDraft({ ...draft, desc: e.target.value })} /></Field>
        <Field label="Date (ET)"><input type="date" className="input" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Odds (American)"><input className="input num" value={draft.odds} onChange={(e) => setDraft({ ...draft, odds: e.target.value })} /></Field>
          <Field label="Stake (units)"><input className="input num" inputMode="decimal" value={draft.stake} onChange={(e) => setDraft({ ...draft, stake: e.target.value })} /></Field>
          <Field label="Closing odds"><input className="input num" placeholder="Optional" value={draft.close} onChange={(e) => setDraft({ ...draft, close: e.target.value })} /></Field>
          <Field label="Opposite close"><input className="input num" placeholder="Optional" value={draft.opposite} onChange={(e) => setDraft({ ...draft, opposite: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-muted">Use American odds for the same line. Enter both closing prices to remove vig from the CLV comparison.</p>
        {!valid && <p role="alert" className="text-xs text-neg">Check the date, description and stake. American odds must be −100 or lower, or +100 or higher.</p>}
        {removing ? (
          <div role="group" aria-label="Confirm removal" className="grid gap-2">
            <p>Remove this entry from your log?</p>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={() => setRemoving(false)}>Keep entry</button>
              <button type="button" className="btn text-neg" onClick={() => { removeBet(entry.id); close() }}>Confirm removal</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn mr-auto" onClick={() => setRemoving(true)}>Remove</button>
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!valid}>Save</button>
          </div>
        )}
      </form>
    </Dialog>
  )
}

function AddBet() {
  const [f, setF] = useState({ desc: '', league: 'nba', book: 'DraftKings', odds: '-110', stake: '1', date: todayET() })
  const odds = numeric(f.odds), stake = numeric(f.stake)
  const ok = !!f.desc.trim() && calendarDate(f.date) && validPrice(odds) && stake != null &&
    stake > 0 && Number.isFinite(profitUnits('win', odds, stake))
  return (
    <Card>
      <CardHead title="Log a bet" />
      <form className="grid gap-2.5 p-4" onSubmit={(e) => {
        e.preventDefault()
        if (!ok || odds == null || stake == null) return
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
              {BOOK_NAMES.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Odds (American)"><input className="input num" value={f.odds} onChange={(e) => setF({ ...f, odds: e.target.value })} /></Field>
          <Field label="Stake (units)"><input className="input num" inputMode="decimal" value={f.stake} onChange={(e) => setF({ ...f, stake: e.target.value })} /></Field>
        </div>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                {!!f.desc.trim() && !ok && <p role="alert" className="text-xs text-neg">Enter a valid date, a positive stake and American odds of −100 or lower, or +100 or higher.</p>}
        <button className="btn btn-primary" disabled={!ok}>Add to log</button>
        <p className="text-[11.5px] text-muted">PA-licensed books only. This app never places bets.</p>
      </form>
    </Card>
  )
}

function Variance() {
  const [n, setN] = useState(500)
  const [p, setP] = useState(0.54)
  const [odds, setOdds] = useState(-110)
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const count = useDeferredValue(n), probability = useDeferredValue(p)
  const res = useMemo(() => simulateVariance(count, probability, odds, 1), [count, probability, odds])
  const be = 1 / americanToDecimal(odds)
  return (
    <Card>
      <CardHead title="Variance simulator" sub="2,000 simulated runs of flat 1u bets" />
      <div className="grid gap-4 p-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <Field label={`${n} bets`}><input type="range" min={50} max={2000} step={50} value={n} onChange={(e) => setN(Number(e.target.value))} /></Field>
          <Field label={`Assumed win rate · ${pct(p)}`} hint={`Break-even at ${fmtOdds(odds)} is ${pct(be)}.`}>
            <input type="range" min={0.45} max={0.65} step={0.005} value={p} onChange={(e) => setP(Number(e.target.value))} />
          </Field>
          <Field label="Simulated odds (American)">
            <input className="input num" value={draft ?? String(odds)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
              onChange={(e) => { setDraft(e.target.value); setError(false) }}
              onBlur={() => {
                if (draft == null) return
                const value = numeric(draft)
                if (validPrice(value)) setOdds(value)
                else setError(true)
                setDraft(null)
              }} />
          </Field>
          {error && <p role="alert" className="text-xs text-neg">Enter −100 or lower, or +100 or higher. Odds unchanged.</p>}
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
