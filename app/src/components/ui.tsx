import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { bookAbbr, fmtOdds, LEAGUE_NAME } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Pick, TeamRef } from '../lib/types'
import { IInfo } from './icons'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-[-0.025em]">{title}</h1>
        {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('card', className)}>{children}</section>
}

export function CardHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
      <h2 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h2>
      {sub && <span className="text-[12px] text-muted">{sub}</span>}
      {right && <div className="ml-auto flex flex-wrap items-center gap-1.5">{right}</div>}
    </div>
  )
}

export function Kpi({ label, value, tone, foot, hint, spark }: {
  label: string; value: ReactNode; tone?: 'pos' | 'neg' | null; foot?: ReactNode; hint?: string; spark?: ReactNode
}) {
  return (
    <div className="card grid grid-cols-[1fr_auto] items-end gap-x-3 px-4 py-3.5">
      <span className="col-span-2 flex items-center gap-1.5 text-[12px] font-medium text-muted">
        {label}
        {hint && <span title={hint} className="text-muted"><IInfo width={13} height={13} /></span>}
      </span>
      <span className={cx('num col-start-1 whitespace-nowrap text-[22px] font-semibold tracking-[-0.02em] max-sm:text-[18px]', tone === 'pos' && 'text-pos', tone === 'neg' && 'text-neg')}>
        {value}
      </span>
      {spark && <span className="col-start-2 row-span-2 row-start-2 max-sm:hidden">{spark}</span>}
      {foot && <span className="col-start-1 text-[12px] text-muted">{foot}</span>}
    </div>
  )
}

const GRADE_STYLE: Record<string, string> = {
  A: 'text-pos bg-pos-soft',
  B: 'text-brand bg-brand-soft',
  C: 'text-ink-2 bg-surface-3',
  '?': 'text-warn bg-warn-soft',
}

export function Grade({ g, big }: { g: string; big?: boolean }) {
  return (
    <span className={cx('inline-flex items-center rounded font-semibold', big ? 'px-2 py-0.5 text-[12px]' : 'px-1.5 py-px text-[11px]', GRADE_STYLE[g] ?? 'bg-surface-3 text-ink-2')}
      title={g === '?' ? 'More than 6% away from the market. Edges that big lost money live: the market usually knows something.' : undefined}>
      {big ? (g === '?' ? 'Check the news' : `Grade ${g}`) : g}
    </span>
  )
}

export function Book({ name }: { name: string | null | undefined }) {
  return (
    <span title={name ?? ''} className="rounded-[3px] bg-surface-3 px-1 py-px text-[9.5px] font-bold tracking-[0.02em] text-ink-2">
      {bookAbbr(name)}
    </span>
  )
}

export function LeagueTag({ league }: { league: string }) {
  return <span className="rounded-[3px] bg-surface-3 px-1.5 py-px text-[10px] font-bold tracking-[0.04em] text-ink-2">{LEAGUE_NAME[league] ?? league}</span>
}

export function Odds({ a }: { a: number | null | undefined }) {
  const { odds } = useSettings()
  return <span className="num">{fmtOdds(a, odds)}</span>
}

/** Team badge: abbreviation on the team's colour (no logos, so nothing to license or hotlink). */
export function TeamBadge({ team, size = 28 }: { team: Pick | TeamRef | { abbr?: string | null; color?: string | null } | null; size?: number }) {
  const abbr = (team as TeamRef)?.abbr ?? ''
  const raw = (team as TeamRef)?.color
  const color = raw ? `#${raw.replace('#', '')}` : '#3b3f46'
  const dark = isDark(color)
  return (
    <span
      className="inline-grid flex-none place-items-center font-bold tracking-[-0.02em]"
      style={{
        width: size, height: size, borderRadius: Math.round(size / 4), background: color,
        color: dark ? '#fff' : '#111', fontSize: size <= 24 ? 8.5 : size >= 40 ? 12 : 10,
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)',
      }}
    >
      {(abbr || '').slice(0, 4)}
    </span>
  )
}

function isDark(hex: string) {
  const h = hex.replace('#', '')
  if (h.length < 6) return true
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b < 170
}

export function Segmented<T extends string>({ value, options, onChange, className }: {
  value: T; options: { value: T; label: ReactNode; count?: number; disabled?: boolean }[]; onChange: (v: T) => void; className?: string
}) {
  return (
    <div className={cx('flex w-max max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-[3px] [scrollbar-width:none]', className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx('whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors disabled:opacity-40',
            o.value === value ? 'bg-surface-3 text-ink shadow-[inset_0_0_0_1px_var(--border-2)]' : 'text-ink-2 hover:text-ink')}>
          {o.label}
          {o.count != null && <span className="num ml-1.5 text-[11px] text-muted">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-medium text-ink-2">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-[12.5px] text-muted">{children}</div>}
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid gap-3 p-4" aria-busy="true" aria-label={label}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-9 animate-pulse rounded-md bg-surface-3" style={{ opacity: 1 - i * 0.2 }} />
      ))}
    </div>
  )
}

export function ErrorNote({ error }: { error?: string }) {
  return (
    <div className="card border-warn/30 bg-warn-soft px-4 py-3 text-[12.5px] text-warn">
      Could not load this data{error ? ` (${error})` : ''}. The last saved board will show again on the next refresh.
    </div>
  )
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: string; sub?: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <span className="block text-[11px] text-muted">{label}</span>
      <span className={cx('num block text-[15px] font-semibold', tone)}>{value}</span>
      {sub && <span className="block text-[11px] text-muted">{sub}</span>}
    </div>
  )
}

export function PlayerLink({ league, id, children }: { league: string; id: string; children: ReactNode }) {
  return <Link className="hover:text-brand" to={`/player/${league}/${id}`} onClick={(e) => e.stopPropagation()}>{children}</Link>
}

export function Sparkline({ values, w = 88, h = 34 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return null
  const mn = Math.min(...values), mx = Math.max(...values), r = mx - mn || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - mn) / r) * (h - 6)])
  const d = `M${pts.map((p) => p.join(',')).join('L')}`
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={`${d}L${w},${h}L0,${h}Z`} fill="var(--brand-soft)" />
      <path d={d} fill="none" stroke="var(--brand)" strokeWidth={1.6} />
    </svg>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cx('relative h-[17px] w-[30px] flex-none rounded-full transition-colors', on ? 'bg-brand' : 'bg-line-2')}>
      <span className={cx('absolute top-[2px] h-[13px] w-[13px] rounded-full bg-white transition-all', on ? 'left-[15px]' : 'left-[2px]')} />
    </button>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="grid gap-1">
      <span className="text-[12px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-muted">{hint}</span>}
    </label>
  )
}
