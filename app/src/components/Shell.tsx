import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { lossSince, useBets } from '../lib/bets'
import { useData } from '../lib/data'
import { ago, LEAGUE_NAME, timeET, todayET } from '../lib/format'
import { onBreak, setSettings, useSettings } from '../lib/settings'
import {
  IChart, ICheck, IGrid, IImage, ILayers, IMoon, IPulse, ISearch, ISettings, IShield, ISun, IUser, IWallet,
} from './icons'
import { SlipDock } from './edge'
import { cx } from './ui'

const NAV = [
  { group: 'Markets', items: [
    { to: '/', label: "Today's Slate", icon: IGrid, end: true },
    { to: '/props', label: 'Prop Explorer', icon: IUser },
    { to: '/games', label: 'Game Simulations', icon: IChart },
    { to: '/lines', label: 'Line Movement', icon: IPulse },
    { to: '/parlays', label: 'Parlay Builder', icon: ILayers },
  ] },
  { group: 'Performance', items: [
    { to: '/record', label: 'Track Record', icon: ICheck },
    { to: '/bankroll', label: 'Bankroll', icon: IWallet },
    { to: '/health', label: 'Model Health', icon: IShield },
  ] },
  { group: 'Share', items: [
    { to: '/cards', label: 'Pick Cards', icon: IImage },
    { to: '/settings', label: 'Settings', icon: ISettings },
  ] },
]

const TITLES: Record<string, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.to, i.label])))

function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="relative grid h-7 w-7 place-items-center rounded-[7px] border border-pos/40 bg-pos-soft font-mono text-[11px] font-bold tracking-[-0.04em] text-pos shadow-[0_0_18px_-6px_var(--pos)]">PP</span>
      <span className="display text-[15px] font-semibold tracking-[-0.03em]">Patel Picks</span>
      {!compact && <span className="num rounded border border-brand/30 px-1.5 py-px text-[9px] font-bold tracking-[0.14em] text-brand">PRO</span>}
    </Link>
  )
}

function Status() {
  const meta = useData('meta')
  const s = useSettings()
  const m = meta.data
  const fresh = m ? Date.now() - new Date(m.generated).getTime() < 3 * 3600 * 1000 : false
  return (
    <div className="grid gap-2.5 border-t border-line p-3">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <span className={cx('live-dot', !fresh && 'stale')} />
        {m ? `Updated ${ago(m.generated)}` : meta.error ? 'Data unavailable' : 'Loading…'}
      </div>
      <div className="text-[11.5px] leading-snug text-muted">
        {m?.books_enabled ? 'Multi-book prices on' : 'Prices: DraftKings (free feed)'}
      </div>
      <div className="flex items-center justify-between text-[12px] text-ink-2">
        <span>Take a break</span>
        <Link to="/settings#break" className="text-[11.5px] text-brand">{onBreak(s) ? 'On' : 'Set'}</Link>
      </div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="sticky top-0 flex h-screen w-[232px] flex-none flex-col border-r border-line bg-[color-mix(in_srgb,var(--surface)_80%,transparent)] backdrop-blur-md max-lg:hidden">
      <div className="px-[18px] pb-3.5 pt-[18px]"><Logo /></div>
      <nav className="flex-1 overflow-y-auto px-2.5 py-1.5">
        {NAV.map((g) => (
          <div key={g.group}>
            <h6 className="num mx-2 mb-1.5 mt-4 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted">{g.group}</h6>
            {g.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cx('group flex items-center gap-2.5 rounded-md px-2.5 py-[7px] font-medium transition-colors',
                  isActive ? 'bg-surface-3 text-ink shadow-[inset_2px_0_0_var(--brand)] [&_svg]:text-brand' : 'text-ink-2 hover:bg-surface-3 hover:text-ink')}>
                <Icon className="flex-none text-muted" />
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <Status />
    </aside>
  )
}

function Search() {
  const slate = useData('slate')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s.length < 2 || !slate.data) return []
    const out: { key: string; label: string; sub: string; to: string }[] = []
    const seen = new Set<string>()
    for (const p of [...slate.data.picks, ...slate.data.likely]) {
      const k = `${p.league}|${p.player_id}`
      if (seen.has(k) || !p.player.toLowerCase().includes(s)) continue
      seen.add(k)
      out.push({ key: k, label: p.player, sub: `${LEAGUE_NAME[p.league]} · ${p.team}`, to: `/player/${p.league}/${p.player_id}` })
    }
    for (const g of slate.data.games) {
      const names = `${g.home.name} ${g.away.name} ${g.home.abbr} ${g.away.abbr}`.toLowerCase()
      if (!names.includes(s)) continue
      out.push({ key: g.id, label: `${g.away.short ?? g.away.name} @ ${g.home.short ?? g.home.name}`, sub: `${LEAGUE_NAME[g.league]} · game`, to: `/game/${g.id}` })
    }
    return out.slice(0, 8)
  }, [q, slate.data])
  return (
    <div className="relative ml-auto w-[300px] max-md:hidden">
      <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-muted focus-within:border-brand">
        <ISearch width={14} height={14} />
        <input ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder="Search players, teams"
          className="h-8 min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted"
          onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { nav(results[0].to); setQ(''); ref.current?.blur() } }} />
        <span className="rounded border border-line-2 px-1 text-[10.5px]">⌘K</span>
      </div>
      {open && results.length > 0 && (
        <div className="card absolute inset-x-0 top-10 z-30 overflow-hidden shadow-xl">
          {results.map((r) => (
            <button key={r.key} onMouseDown={() => { nav(r.to); setQ('') }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-surface-3">
              <span className="truncate font-medium">{r.label}</span>
              <span className="flex-none text-[11.5px] text-muted">{r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Topbar() {
  const s = useSettings()
  const loc = useLocation()
  const base = '/' + (loc.pathname.split('/')[1] ?? '')
  const title = TITLES[base === '/' ? '/' : base] ?? (base === '/player' ? 'Player' : base === '/game' ? 'Game' : '')
  return (
    <div className="sticky top-0 z-20 border-b border-line bg-[color-mix(in_srgb,var(--bg)_80%,transparent)] backdrop-blur-md">
    <div className="flex items-center gap-3.5 px-7 py-2.5 max-md:px-4">
      <div className="lg:hidden"><Logo compact /></div>
      <div className="num text-[11px] uppercase tracking-[0.1em] text-muted max-lg:hidden">PP / <b className="font-semibold text-ink">{title}</b></div>
      <Search />
      <button className="btn h-8 w-8 p-0 max-md:ml-auto" title="Toggle theme" aria-label="Toggle theme"
        onClick={() => setSettings({ theme: s.theme === 'dark' ? 'light' : 'dark' })}>
        {s.theme === 'dark' ? <IMoon /> : <ISun />}
      </button>
      <Link to="/settings" className="btn h-8 w-8 p-0" title="Settings" aria-label="Settings"><ISettings /></Link>
    </div>
    <Telemetry />
    </div>
  )
}

/** Telemetry strip: sport filters with live edge counts and the model's status. */
function Telemetry() {
  const s = useSettings()
  const slate = useData('slate')
  const meta = useData('meta')
  const today = todayET()
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const p of slate.data?.picks ?? []) {
      if ((p.ev ?? 0) < s.evMin || p.grade === '?' || (p.day ?? '') < today) continue
      c[p.league] = (c[p.league] ?? 0) + 1
    }
    return c
  }, [slate.data, s.evMin, today])
  const leagues = (meta.data?.leagues ?? []).filter((l) => l.modeled || l.games > 0)
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const m = meta.data
  const fresh = m ? Date.now() - new Date(m.generated).getTime() < 3 * 3600 * 1000 : false
  const pill = (key: string, label: string, n: number | undefined) => {
    const on = s.league === key
    return (
      <button key={key} onClick={() => setSettings({ league: key })} aria-pressed={on}
        className={cx('num flex flex-none items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-[0.06em] transition-all',
          on ? 'border-brand/50 bg-brand-soft text-brand shadow-[0_0_14px_-4px_var(--brand)]' : 'border-transparent text-ink-2 hover:border-line hover:text-ink')}>
        <span className={cx('h-1.5 w-1.5 rounded-full', on ? 'bg-brand shadow-[0_0_6px_var(--brand)]' : n ? 'bg-pos/70' : 'bg-line-2')} />
        {label}
        <span className={cx('tabular-nums', n ? 'text-pos' : 'text-muted')}>{n ?? 0}</span>
      </button>
    )
  }
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-line px-7 py-1.5 [scrollbar-width:none] max-md:px-3">
      {pill('all', 'ALL', total)}
      {leagues.map((l) => pill(l.key, l.name.toUpperCase(), counts[l.key]))}
      <div className="num ml-auto flex flex-none items-center gap-3 pl-4 text-[10.5px] tracking-[0.06em] text-muted max-md:hidden">
        <span className="flex items-center gap-1.5"><span className={cx('live-dot', !fresh && 'stale')} />{fresh ? 'MODEL LIVE' : 'BOARD STALE'}</span>
        <span>EDGES <b className="text-pos">{total}</b></span>
        {m && <span>SYNC {timeET(m.generated)} ET</span>}
      </div>
    </div>
  )
}

function TabBar() {
  const items = [
    { to: '/', label: 'Slate', icon: IGrid, end: true },
    { to: '/props', label: 'Props', icon: IUser },
    { to: '/parlays', label: 'Parlays', icon: ILayers },
    { to: '/record', label: 'Record', icon: ICheck },
    { to: '/bankroll', label: 'Bankroll', icon: IWallet },
  ]
  return (
    <nav className="glass fixed inset-x-0 bottom-0 z-30 flex justify-around rounded-none border-x-0 border-b-0 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 lg:hidden">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end}
          className={({ isActive }) => cx('grid justify-items-center gap-0.5 px-2 text-[10.5px]', isActive ? 'text-brand' : 'text-muted')}>
          <Icon width={20} height={20} />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

function Footer() {
  return (
    <footer className="mt-8 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-4 text-[11.5px] text-muted">
      <span>Analysis only. Patel Picks never places bets, and nothing here is guaranteed.</span>
      <span>21+ · Gambling problem? Call 1-800-GAMBLER</span>
      <span className="ml-auto max-md:ml-0">PA-licensed sportsbooks only · <Link className="hover:text-ink" to="/health">How the model is tested</Link></span>
    </footer>
  )
}

/** Hides picks during a self-imposed break or after a loss limit is hit. */
export function PickGate({ children }: { children: ReactNode }) {
  const s = useSettings()
  const bets = useBets()
  const today = todayET()
  const weekStart = (() => {
    const d = new Date(`${today}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
    return d.toISOString().slice(0, 10)
  })()
  const dayLoss = lossSince(bets, today), weekLoss = lossSince(bets, weekStart)
  const limit = s.dailyLossLimit != null && dayLoss >= s.dailyLossLimit ? 'daily'
    : s.weeklyLossLimit != null && weekLoss >= s.weeklyLossLimit ? 'weekly' : null
  if (!onBreak(s) && !limit) return <>{children}</>
  return (
    <div className="card mx-auto my-10 max-w-lg px-6 py-10 text-center">
      <p className="text-[16px] font-semibold">{limit ? `You've reached your ${limit} loss limit` : 'You are taking a break'}</p>
      <p className="mt-2 text-[13px] text-muted">
        {limit
          ? `Picks are hidden for the rest of the ${limit === 'daily' ? 'day' : 'week'}. Your record and bankroll pages are still available.`
          : `Picks are hidden until ${new Date(s.breakUntil!).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`}
      </p>
      <p className="mt-4 text-[12.5px] text-muted">Need to talk to someone? Call or text 1-800-GAMBLER, any time.</p>
      <Link to="/settings#break" className="btn mt-5">Break and limit settings</Link>
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1 pb-20 lg:pb-0">
        <Topbar />
        <div className="mx-auto max-w-[1440px] px-7 pb-10 pt-6 max-md:px-4 max-md:pt-4">
          {children}
          <Footer />
        </div>
      </main>
      <TabBar />
      <SlipDock />
    </div>
  )
}
