import { useSearchParams } from 'react-router'
import { useNow } from '../lib/time'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Card, CardHead, Field, PageHead, Segmented } from '../components/ui'
import { replaceBets, useBets } from '../lib/bets'
import { DEFAULTS, onBreak, setSettings, useSettings } from '../lib/settings'

function Row({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="min-w-0 flex-[1_1_145px]">
        <b className="block text-[13px] font-medium">{title}</b>
        {sub && <span className="block text-[12px] text-muted">{sub}</span>}
      </div>
      {children}
    </div>
  )
}

function NumberInput({ label, value, onChange, suffix, min = 0, max, allowEmpty }: {
  label: string; value: number | null; onChange: (v: number | null) => void
  suffix?: string; min?: number; max?: number; allowEmpty?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const formatted = value == null ? '' : String(Number(value.toFixed(4)))
  return (
    <div className="grid gap-1">
      <span className="inline-flex items-center gap-1.5">
        <input className="input num w-24 text-right" aria-label={label} inputMode="decimal"
          value={draft ?? formatted} aria-invalid={!!error} placeholder={allowEmpty ? 'off' : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { setDraft(null); setError('') }
          }}
          onChange={(e) => { setDraft(e.target.value); setError('') }}
          onBlur={() => {
            if (draft == null) return
            setDraft(null)
            const text = draft.trim()
            if (allowEmpty && !text) return onChange(null)
            const n = Number(text)
            if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text) || !Number.isFinite(n) || n < min || (max != null && n > max)) {
              setError(max == null ? 'Enter at least ' + min + '.' : 'Enter ' + min + ' to ' + max + '.')
              return
            }
            onChange(n)
          }} />
        {suffix && <span className="text-[12px] text-muted">{suffix}</span>}
      </span>
      {error && <span role="alert" className="text-[12px] text-neg">{error} Value unchanged.</span>}
    </div>
  )
}

const BREAKS: [string, number][] = [['24 hours', 1], ['3 days', 3], ['1 week', 7], ['30 days', 30]]

export default function SettingsPage() {
  const s = useSettings()
  const bets = useBets()
  const breaking = onBreak(s, useNow())
  const [params] = useSearchParams()
  const limits = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (params.get('section') === 'limits') {
      limits.current?.focus({ preventScroll: true })
      limits.current?.scrollIntoView({ block: 'start' })
    }
  }, [params])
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
          <Row title="Minimum EV to show a pick" sub="0–6% on the slate. The default is 3%.">
            <NumberInput label="Minimum EV (%)" max={6} value={s.evMin * 100} suffix="%" onChange={(v) => setSettings({ evMin: (v ?? 3) / 100 })} />
          </Row>
        </Card>

        <Card>
          <CardHead title="Staking" />
          <Row title="Stake sizing" sub="Kelly uses the estimated edge. Flat uses a fixed amount.">
            <Segmented value={s.stakeMode} onChange={(v) => setSettings({ stakeMode: v })} options={[{ value: 'kelly', label: 'Fractional Kelly' }, { value: 'flat', label: 'Flat' }]} />
          </Row>
          {s.stakeMode === 'kelly' ? (
            <>
              <Row title="Kelly fraction" sub="¼ Kelly is the default. Full Kelly is far too volatile with model error.">
                <Segmented value={String(s.kellyFraction)} onChange={(v) => setSettings({ kellyFraction: Number(v) })}
                  options={[{ value: '0.1', label: '⅒' }, { value: '0.25', label: '¼' }, { value: '0.5', label: '½' }]} />
              </Row>
              <Row title="Cap per bet" sub="No single bet above this share of bankroll.">
                <NumberInput label="Cap per bet (%)" max={10} value={s.maxBetPct * 100} suffix="% of bankroll" onChange={(v) => setSettings({ maxBetPct: Math.min(10, v ?? 2) / 100 })} />
              </Row>
            </>
          ) : (
            <Row title="Flat stake"><NumberInput label="Flat stake (units)" min={0.01} value={s.flatUnits} suffix="units" onChange={(v) => setSettings({ flatUnits: v ?? 1 })} /></Row>
          )}
          <Row title="Bankroll"><NumberInput label="Bankroll ($)" min={0.01} value={s.bankroll} suffix="$" onChange={(v) => setSettings({ bankroll: v ?? 1000 })} /></Row>
          <Row title="One unit" sub={`= $${(s.bankroll * s.unitPct).toFixed(2)}`}>
            <NumberInput label="One unit (%)" min={0.01} max={10} value={s.unitPct * 100} suffix="% of bankroll" onChange={(v) => setSettings({ unitPct: Math.min(10, v ?? 1) / 100 })} />
          </Row>
        </Card>

        <div ref={limits} tabIndex={-1} className="scroll-mt-20 rounded-xl">
        <Card>
          <CardHead title="Responsible gambling" />
          <Row title="Daily loss limit" sub="Hides picks based on net losses logged today, Eastern time. Clear to disable.">
            <NumberInput label="Daily loss limit (units)" min={0.01} allowEmpty value={s.dailyLossLimit} suffix="units" onChange={(v) => setSettings({ dailyLossLimit: v })} />
          </Row>
          <Row title="Weekly loss limit" sub="Net losses from Monday to Sunday, Eastern time. Clear to disable.">
            <NumberInput label="Weekly loss limit (units)" min={0.01} allowEmpty value={s.weeklyLossLimit} suffix="units" onChange={(v) => setSettings({ weeklyLossLimit: v })} />
          </Row>
          <Row title="Take a break" sub={breaking ? `On a break until ${new Date(s.breakUntil!).toLocaleString()}.` : 'Hides all picks and parlays until the time is up. Cannot be shortened.'}>
            {breaking ? <span role="status" className="chip">On a break</span> : (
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
        </div>

        <Card>
          <CardHead title="Data" />
          <Row title="Bet log" sub={`${bets.length} bets stored in this browser.`}>
            <button className="btn" disabled={!bets.length} onClick={() => { if (confirm('Delete every bet in your log? Export a CSV first if you want a copy.')) replaceBets([]) }}>Clear bets</button>
          </Row>
          <Row title="Reset settings" sub="Keeps your break and loss limits.">
            <button className="btn" onClick={() => setSettings({ ...DEFAULTS, breakUntil: s.breakUntil, dailyLossLimit: s.dailyLossLimit, weeklyLossLimit: s.weeklyLossLimit })}>Reset</button>
          </Row>
          <div className="px-4 py-3 text-[12px] leading-relaxed text-muted">
            <Field label="About">
              <span>
                Patel Picks is free analysis. It never places bets and has no sportsbook accounts. Odds come from published feeds.
                Only PA-licensed sportsbooks are shown. You must be 21+ and in a legal state to bet.
              </span>
            </Field>
          </div>
        </Card>
      </div>
    </>
  )
}
