import { type ReactNode, useState } from 'react'
import { Card, CardHead, Field, PageHead, Segmented, Toggle } from '../components/ui'
import { replaceBets, useBets } from '../lib/bets'
import { DEFAULTS, onBreak, setSettings, useSettings } from '../lib/settings'

function Row({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <b className="block text-[13px] font-medium">{title}</b>
        {sub && <span className="block text-[12px] text-muted">{sub}</span>}
      </div>
      {children}
    </div>
  )
}

function NumberInput({ value, onChange, suffix, step = 1, min = 0, allowEmpty }: {
  value: number | null; onChange: (v: number | null) => void; suffix?: string; step?: number; min?: number; allowEmpty?: boolean
}) {
  const [text, setText] = useState(value == null ? '' : String(value))
  return (
    <span className="inline-flex items-center gap-1.5">
      <input className="input num w-24 text-right" inputMode="decimal" value={text} step={step}
        placeholder={allowEmpty ? 'off' : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (allowEmpty && text.trim() === '') return onChange(null)
          const v = Number(text)
          if (Number.isFinite(v) && v >= min) onChange(v)
          else setText(value == null ? '' : String(value))
        }} />
      {suffix && <span className="text-[12px] text-muted">{suffix}</span>}
    </span>
  )
}

const BREAKS: [string, number][] = [['24 hours', 1], ['3 days', 3], ['1 week', 7], ['30 days', 30]]

export default function SettingsPage() {
  const s = useSettings()
  const bets = useBets()
  const breaking = onBreak(s)
  return (
    <>
      <PageHead title="Settings" sub="Saved in this browser only." />
      <div className="grid items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHead title="Display" />
          <Row title="Theme"><Segmented value={s.theme} onChange={(v) => setSettings({ theme: v })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} /></Row>
          <Row title="Odds format">
            <Segmented value={s.odds} onChange={(v) => setSettings({ odds: v })} options={[{ value: 'american', label: '-110' }, { value: 'decimal', label: '1.91' }, { value: 'implied', label: '52.4%' }]} />
          </Row>
          <Row title="Minimum EV to show a pick" sub="Default 3%. Lower shows more, thinner edges.">
            <NumberInput value={Math.round(s.evMin * 1000) / 10} step={0.5} suffix="%" onChange={(v) => setSettings({ evMin: (v ?? 3) / 100 })} />
          </Row>
        </Card>

        <Card>
          <CardHead title="Staking" />
          <Row title="Stake sizing" sub="Kelly sizes bets by edge; flat bets the same every time.">
            <Segmented value={s.stakeMode} onChange={(v) => setSettings({ stakeMode: v })} options={[{ value: 'kelly', label: 'Fractional Kelly' }, { value: 'flat', label: 'Flat' }]} />
          </Row>
          {s.stakeMode === 'kelly' ? (
            <>
              <Row title="Kelly fraction" sub="¼ Kelly is the default. Full Kelly is far too volatile with model error.">
                <Segmented value={String(s.kellyFraction)} onChange={(v) => setSettings({ kellyFraction: Number(v) })}
                  options={[{ value: '0.1', label: '⅒' }, { value: '0.25', label: '¼' }, { value: '0.5', label: '½' }]} />
              </Row>
              <Row title="Cap per bet" sub="No single bet above this share of bankroll.">
                <NumberInput value={Math.round(s.maxBetPct * 1000) / 10} step={0.5} suffix="% of bankroll" onChange={(v) => setSettings({ maxBetPct: Math.min(10, v ?? 2) / 100 })} />
              </Row>
            </>
          ) : (
            <Row title="Flat stake"><NumberInput value={s.flatUnits} step={0.5} suffix="units" onChange={(v) => setSettings({ flatUnits: v ?? 1 })} /></Row>
          )}
          <Row title="Bankroll"><NumberInput value={s.bankroll} step={50} suffix="$" onChange={(v) => setSettings({ bankroll: v ?? 1000 })} /></Row>
          <Row title="One unit" sub={`= $${(s.bankroll * s.unitPct).toFixed(2)}`}>
            <NumberInput value={Math.round(s.unitPct * 1000) / 10} step={0.5} suffix="% of bankroll" onChange={(v) => setSettings({ unitPct: Math.min(10, v ?? 1) / 100 })} />
          </Row>
        </Card>

        <Card>
          <CardHead title="Responsible gambling" />
          <Row title="Daily loss limit" sub="Picks hide for the rest of the day once your logged losses reach this.">
            <NumberInput allowEmpty value={s.dailyLossLimit} suffix="units" onChange={(v) => setSettings({ dailyLossLimit: v })} />
          </Row>
          <Row title="Weekly loss limit" sub="Monday to Sunday.">
            <NumberInput allowEmpty value={s.weeklyLossLimit} suffix="units" onChange={(v) => setSettings({ weeklyLossLimit: v })} />
          </Row>
          <Row title="Take a break" sub={breaking ? `On a break until ${new Date(s.breakUntil!).toLocaleString()}.` : 'Hides all picks and parlays until the time is up. Cannot be shortened.'}>
            {breaking ? <Toggle on label="On a break" onChange={() => {}} /> : (
              <div className="flex flex-wrap gap-1.5">
                {BREAKS.map(([l, d]) => (
                  <button key={l} className="chip" onClick={() => {
                    if (confirm(`Hide all picks for ${l}? You won't be able to undo this early.`)) setSettings({ breakUntil: new Date(Date.now() + d * 86400000).toISOString() })
                  }}>{l}</button>
                ))}
              </div>
            )}
          </Row>
          <p className="px-4 py-3 text-[12px] text-muted">
            If gambling stops being fun, call or text <b className="text-ink-2">1-800-GAMBLER</b> (free, confidential, 24/7). Pennsylvania players can also self-exclude through the PA Gaming Control Board.
          </p>
        </Card>

        <Card>
          <CardHead title="Data" />
          <Row title="Bet log" sub={`${bets.length} bets stored in this browser.`}>
            <button className="btn" disabled={!bets.length} onClick={() => { if (confirm('Delete every bet in your log? Export a CSV first if you want a copy.')) replaceBets([]) }}>Clear bets</button>
          </Row>
          <Row title="Reset settings" sub="Back to the defaults. A break in progress stays on.">
            <button className="btn" onClick={() => setSettings({ ...DEFAULTS, breakUntil: s.breakUntil })}>Reset</button>
          </Row>
          <div className="px-4 py-3 text-[12px] leading-relaxed text-muted">
            <Field label="About">
              <span>
                Patel Picks is free analysis. It never places bets and has no sportsbook accounts. Odds come from free public feeds;
                only PA-licensed books (DraftKings, FanDuel, BetMGM, Caesars, BetRivers, Fanatics) and Kalshi are shown. You must be 21+ and in a legal state to bet.
              </span>
            </Field>
          </div>
        </Card>
      </div>
    </>
  )
}
