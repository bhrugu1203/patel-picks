import { useSettings } from '../lib/settings'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { tipStyle } from '../lib/styles'
import { fitAlpha } from '../lib/parlayEngine'
import { validPrice } from '../lib/markets'
import { impliedProb, nbPmf } from '../lib/odds'
import { fmtOdds, pct } from '../lib/format'
import type { LineMarket } from '../lib/types'

/** Distribution of a count stat implied by the model: a negative binomial with the model's mean, its
 *  spread fitted so it reproduces the model's own over-chance at the posted line. */
export function Distribution({ proj, line, pOver, side, height = 120 }: {
  proj: number; line: number; pOver: number; side: 'over' | 'under'; height?: number
}) {
  const alpha = fitAlpha(proj, line, pOver) ?? 0.15
  const sd = Math.sqrt(proj + alpha * proj * proj)
  const kMax = Math.max(Math.ceil(line + 2), Math.ceil(proj + 3.2 * sd))
  const pmf = nbPmf(proj, alpha, kMax)
  const step = kMax > 60 ? Math.ceil(kMax / 45) : 1
  const data: { k: number; p: number; hit: boolean }[] = []
  for (let k = 0; k <= kMax; k += step) {
    let p = 0
    for (let j = k; j < Math.min(k + step, kMax + 1); j++) p += pmf[j]
    const mid = k + (step - 1) / 2
    data.push({ k, p, hit: side === 'over' ? mid > line : mid < line })
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 14, right: 4, bottom: 0, left: 4 }} barCategoryGap={1}>
        <XAxis dataKey="k" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
        <Tooltip cursor={{ fill: 'var(--surface-3)' }} contentStyle={tipStyle}
          formatter={(v) => [`${(Number(v) * 100).toFixed(1)}%`, 'Chance']}
          labelFormatter={(k) => (step > 1 ? `${k}–${Number(k) + step - 1}` : `Exactly ${k}`)} />
        <ReferenceLine x={data.reduce((b, d) => (Math.abs(d.k - line) < Math.abs(b - line) ? d.k : b), 0)}
          stroke="var(--text)" strokeDasharray="3 3"
          label={{ value: `Line ${line}`, position: 'top', fill: 'var(--text-2)', fontSize: 10 }} />
        <Bar dataKey="p" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.k} fill={d.hit ? 'var(--pos)' : 'var(--border-2)'} fillOpacity={d.hit ? 0.85 : 1} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Recent game log as bars against the line. */
export function LogBars({ log, line, side, height = 140 }: {
  log: [string, string | null, number | null][]; line: number | null; side?: 'over' | 'under'; height?: number
}) {
  const data = log.filter((e) => e[2] != null).map(([d, opp, v]) => ({ d: d.slice(5), opp, v: v as number }))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 2 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="d" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width="auto" allowDecimals={false} />
        <Tooltip cursor={{ fill: 'var(--surface-3)' }} contentStyle={tipStyle}
          formatter={(v) => [v, 'Result']} labelFormatter={(_l, p) => `${p?.[0]?.payload?.d ?? ''} vs ${p?.[0]?.payload?.opp ?? ''}`} />
        {line != null && <ReferenceLine y={line} ifOverflow="extendDomain" stroke="var(--text)" strokeDasharray="3 3" />}
        <Bar dataKey="v" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {data.map((d, i) => {
            const hit = line == null ? false : side === 'under' ? d.v < line : d.v > line
            return <Cell key={i} fill={hit ? 'var(--pos)' : 'var(--border-2)'} fillOpacity={hit ? 0.85 : 1} />
          })}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Plot moneylines on a continuous scale. A change from −101 to +101 is a small move. */
export function LineHistory({ m, kind, height = 120 }: { m: LineMarket; kind: 'spread' | 'total' | 'moneyline'; height?: number }) {
  const { odds } = useSettings()
  const usePrice = kind === 'moneyline'
  const pts: { t: string; v: number; price: number | null }[] = []
  function append(t: string, line: number | null, price: number | null) {
    const v = usePrice ? (validPrice(price) ? impliedProb(price) : null) : line
    if (v != null) pts.push({ t, v, price })
  }
  if (m.open) append('Open', m.open.line, m.open.price)
  for (const [t, line, price] of m.series) {
    append(new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: '2-digit' }), line, price)
  }
  if (pts.length < 2) return <p className="py-6 text-center text-[12px] text-muted">Not enough snapshots yet. History builds every 30 minutes.</p>
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: 2 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={30} />
        <YAxis tickLine={false} axisLine={false} width="auto" domain={['auto', 'auto']}
          tickFormatter={(v) => usePrice ? pct(v) : String(v)} />
        <Tooltip contentStyle={tipStyle} formatter={(v, _name, item) => [
          usePrice ? fmtOdds(item.payload?.price, odds) + ' · ' + pct(Number(v)) : v, kind,
        ]} />
        <Line type="stepAfter" dataKey="v" stroke="var(--brand)" strokeWidth={2} dot={{ r: 2.5, fill: 'var(--brand)' }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

/** Cumulative units over time. */
export function UnitsArea({ data, height = 200 }: { data: { x: string; u: number }[]; height?: number }) {
  const last = data.at(-1)?.u ?? 0
  const color = last >= 0 ? 'var(--pos)' : 'var(--neg)'
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 2 }}>
        <defs>
          <linearGradient id="ua" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.25} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="x" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={40} />
        <YAxis tickLine={false} axisLine={false} width="auto" tickFormatter={(v) => `${v}u`} />
        <ReferenceLine y={0} stroke="var(--border-2)" />
        <Tooltip contentStyle={tipStyle} formatter={(v) => [`${Number(v).toFixed(2)}u`, 'Cumulative']} />
        <Area type="monotone" dataKey="u" stroke={color} strokeWidth={2} fill="url(#ua)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
