import { cx } from '../lib/styles'
import { PageBoundary } from './PageBoundary'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router'
import { playerPath, bookName, upcoming } from '../lib/markets'
import { useRestriction } from '../lib/limits'
import { useStorageWarning } from '../lib/local'
import { useNow } from '../lib/time'
import { Dialog } from './Dialog'
import { useBoard, useData } from '../lib/data'
import { ago, LEAGUE_NAME, timeET } from '../lib/format'
import { onBreak, setSettings, useSettings } from '../lib/settings'
import {
  IChart, ICheck, IGrid, IImage, ILayers, IMoon, IPulse, ISearch, ISettings, IShield, ISun, IUser, IWallet, IX,
} from './icons'
import { SlipDock } from './edge'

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
      <svg aria-hidden viewBox="0 0 32 32" width="29" height="29" fill="currentColor">
        <path d="M2 27V5h13a7 7 0 0 1 0 14H9v-5h6a2 2 0 1 0 0-4H7v17z" />
        <path d="M11 27v-6h5a9 9 0 0 0 8-13 8 8 0 0 1-1 16h-7v3z" opacity=".55" />
      </svg>
      <span className="display text-[15px] font-semibold tracking-[-0.03em]">Patel Picks</span>
      {!compact && <span className="num rounded border border-brand/30 px-1.5 py-px text-[9px] font-bold tracking-[0.14em] text-brand">PRO</span>}
    </Link>
  )
}

function Status() {
  const meta = useData('meta')
  const s = useSettings()
  const m = meta.data
  const now = useNow()
  const generated = m?.board_generated ?? m?.generated
  const fresh = !!generated && now - Date.parse(generated) < 3 * 3600 * 1000
  return (
    <div className="grid gap-2.5 border-t border-line p-3">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <span className={cx('live-dot', !fresh && 'stale')} />
        {m ? `Updated ${ago(generated, now)}` : meta.error ? 'Data unavailable' : 'Loading…'}
      </div>
      <div className="text-[11.5px] leading-snug text-muted">
        {m ? m.books_enabled ? 'Multi-book prices' : 'DraftKings · free feed' : 'Prices unavailable'}
      </div>
      <div className="flex items-center justify-between text-[12px] text-ink-2">
        <span>Take a break</span>
        <Link to="/settings?section=limits" className="text-[11.5px] text-brand">{onBreak(s, now) ? 'On' : 'Set'}</Link>
      </div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="sticky top-0 flex h-screen w-[206px] flex-none flex-col border-r border-line bg-bg backdrop-blur-md max-lg:hidden">
      <div className="px-[18px] pb-3.5 pt-[18px]"><Logo /></div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2.5 py-1.5">
        {NAV.map((g) => (
          <div key={g.group}>
            <h6 className="num mx-2 mb-1.5 mt-4 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted">{g.group}</h6>
            {g.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cx('group flex items-center gap-2.5 rounded-md px-2.5 py-[9px] text-[13px] font-medium transition-colors',
                  isActive ? 'bg-brand-soft text-ink [&_svg]:text-brand' : 'text-ink-2 hover:bg-surface-3 hover:text-ink')}>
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
  const now = useNow()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const nav = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!document.querySelector('dialog[open]') && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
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
      if (!bookName(p.book) || !upcoming(p.start, now) || seen.has(k) || !p.player.toLowerCase().includes(s)) continue
      seen.add(k)
      out.push({ key: k, label: p.player, sub: `${LEAGUE_NAME[p.league]} · ${p.team}`, to: playerPath(p) })
    }
    for (const g of slate.data.games) {
      const names = `${g.home.name} ${g.away.name} ${g.home.abbr} ${g.away.abbr}`.toLowerCase()
      if (!names.includes(s)) continue
      out.push({ key: g.id, label: `${g.away.short ?? g.away.name} @ ${g.home.short ?? g.home.name}`, sub: `${LEAGUE_NAME[g.league]} · game`, to: `/game/${g.id}` })
    }
    return out.slice(0, 8)
  }, [q, slate.data, now])
  const expanded = open && q.trim().length >= 2
  const active = results[index] ? index : 0
  function choose(to: string) {
    setQ('')
    setOpen(false)
    ref.current?.blur()
    nav(to)
  }
  return (
    <div className="relative ml-auto w-[300px] max-md:hidden">
      <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-muted focus-within:border-brand">
        <ISearch width={14} height={14} />
        <input ref={ref} role="combobox" aria-label="Search players and teams" aria-controls="search-results"
          aria-expanded={expanded} aria-autocomplete="list"
          aria-activedescendant={expanded && results.length ? 'search-option-' + active : undefined}
          value={q} onChange={(e) => { setQ(e.target.value); setIndex(0); setOpen(true) }} onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)} placeholder="Search players, teams"
          className="h-8 min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted"
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setOpen(false); ref.current?.blur() }
            if (!results.length) return
            if (e.key === 'Enter' && expanded) choose(results[active].to)
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              setIndex(next)
              document.getElementById('search-option-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }} />
        <kbd className="rounded border border-line-2 px-1 text-[10.5px]">⌘K</kbd>
      </div>
      {expanded && (
        <div id="search-results" role="listbox" aria-label="Matching players and games"
          className="card absolute inset-x-0 top-10 z-30 max-h-[65dvh] overflow-y-auto">
          {results.map((r, i) => (
            <div key={r.key} id={'search-option-' + i} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r.to)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left hover:bg-surface-3 aria-selected:bg-surface-3">
              <span className="truncate font-medium">{r.label}</span>
              <span className="flex-none text-[11.5px] text-muted">{r.sub}</span>
            </div>
          ))}
          {!results.length && <div role="option" aria-disabled="true" className="p-3 text-[13px] text-muted">
            {slate.loading ? 'Loading the board…' : slate.error ? 'Board unavailable' : 'No matches on this board'}
          </div>}
        </div>
      )}
    </div>
  )
}

function Topbar({ restricted }: { restricted: boolean }) {
  const s = useSettings()
  const loc = useLocation()
  const base = '/' + (loc.pathname.split('/')[1] ?? '')
  const title = TITLES[base === '/' ? '/' : base] ?? (base === '/player' ? 'Player' : base === '/game' ? 'Game' : '')
  return (
    <div className="sticky top-0 z-20 terminal-header border-b border-white/10 bg-zinc-950/80 backdrop-blur-md">
    <div className="flex items-center gap-3.5 px-7 py-2.5 max-md:px-4">
      <div className="lg:hidden"><Logo compact /></div>
      <div className="num text-[11px] uppercase tracking-[0.1em] text-muted max-lg:hidden">Workspace &nbsp; / &nbsp; <b className="font-semibold text-ink">{title}</b></div>
      {!restricted && <Search />}
      <button className={cx('btn h-8 w-8 p-0 max-md:ml-auto', restricted && 'ml-auto')} title="Toggle theme" aria-label="Toggle theme"
        onClick={() => setSettings({ theme: s.theme === 'dark' ? 'light' : 'dark' })}>
        {s.theme === 'dark' ? <IMoon /> : <ISun />}
      </button>
      <Link to="/settings" className="btn h-8 w-8 p-0" title="Settings" aria-label="Settings"><ISettings /></Link>
    </div>
    {!restricted && <Telemetry />}
    </div>
  )
}

function Telemetry() {
  const s = useSettings()
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()
  const meta = useData('meta')
  const positive = params.get('ev') === 'positive'
  const props = pathname === '/props'
  const leagues = (meta.data?.leagues ?? []).filter((l) => l.modeled || (!props && l.games > 0))
  const keys = [...new Set(['nba', 'nfl', ...leagues.map((l) => l.key)])]
  if (!props && LEAGUE_NAME[s.league] && !keys.includes(s.league)) keys.push(s.league)
  const current = keys.includes(s.league) ? s.league : 'all'
  const toggle = () => {
    const next = new URLSearchParams(params)
    if (positive) next.delete('ev')
    else next.set('ev', 'positive')
    setParams(next, { replace: true })
  }
  if (!['/', '/props', '/games', '/lines'].includes(pathname)) return null
  const pill = (key: string) => (
    <button key={key} className="market-filter" aria-pressed={current === key}
      onClick={() => setSettings({ league: key })}>{key === 'all' ? 'All' : LEAGUE_NAME[key] ?? key.toUpperCase()}</button>
  )
  return (
    <div aria-label="Market filters" role="group" className="flex items-center gap-1.5 overflow-x-auto px-7 pb-2.5 [scrollbar-width:none] max-md:px-3">
      {['all', 'nba', 'nfl'].map(pill)}
      {(props || pathname === '/') && <button className="market-filter" aria-pressed={positive} onClick={toggle}>+EV Only</button>}
      <div className="hidden gap-1.5 sm:flex">{keys.slice(2).map(pill)}</div>
      {keys.length > 2 && <select aria-label="Other sports" className="market-filter other-sports sm:hidden"
        value={keys.slice(2).includes(current) ? current : ''} onChange={(e) => setSettings({ league: e.target.value })}>
        <option value="" disabled>More</option>
        {keys.slice(2).map((key) => <option key={key} value={key}>{LEAGUE_NAME[key] ?? key.toUpperCase()}</option>)}
      </select>}
      {meta.data && <span className="num ml-auto flex-none pl-4 text-[11px] text-muted max-md:hidden">Updated {timeET(meta.data.board_generated ?? meta.data.generated)} ET</span>}
    </div>
  )
}

function TabBar() {
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const items = [
    { to: '/', label: 'Slate', icon: IGrid, end: true },
    { to: '/props', label: 'Props', icon: IUser },
    { to: '/parlays', label: 'Parlays', icon: ILayers },
    { to: '/record', label: 'Record', icon: ICheck },
  ]
  return (
    <nav aria-label="Mobile" className="glass fixed inset-x-0 bottom-0 z-30 flex justify-around rounded-none border-x-0 border-b-0 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 lg:hidden">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end}
          className={({ isActive }) => cx('grid justify-items-center gap-0.5 px-2 text-[10.5px]', isActive ? 'text-brand' : 'text-muted')}>
          <Icon width={20} height={20} />
          {label}
        </NavLink>
      ))}
      <button onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more}
        className={cx('grid justify-items-center gap-0.5 px-2 text-[10.5px]', items.some((i) => i.to === pathname) ? 'text-muted' : 'text-ink')}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          {[3, 10, 17].map((x) => <circle key={x} cx={x} cy="10" r="1.7" />)}
        </svg>
        More
      </button>
      {more && <Dialog label="More pages" onClose={() => setMore(false)} className="w-[min(92vw,400px)] p-3">
        <div className="mb-2 flex items-center justify-between pl-2">
          <strong className="text-[16px]">More pages</strong>
          <button className="btn" onClick={() => setMore(false)} aria-label="Close menu"><IX /></button>
        </div>
        {NAV.flatMap((group) => group.items).filter(({ to }) => !items.some((i) => i.to === to)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} onClick={() => setMore(false)}
            className="flex items-center gap-3 rounded-md px-3 py-3 text-[14px] hover:bg-surface-3 aria-[current=page]:bg-surface-3">
            <Icon className="text-muted" />{label}
          </NavLink>
        ))}
        <Link to="/settings?section=limits" onClick={() => setMore(false)}
          className="mt-2 flex items-center gap-3 border-t border-line px-3 py-3 text-[13px] text-ink-2">
          <IShield />Break and loss limits
        </Link>
      </Dialog>}
    </nav>
  )
}

function BoardNotice() {
  const { meta, error, retry, checking } = useBoard()
  const now = useNow()
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const stamp = meta?.board_generated ?? meta?.generated
  if (!stamp || (!offline && !error && now - Date.parse(stamp) < 3 * 3600000)) return null
  return (
    <div role="status" className="mb-3 flex items-center gap-2 text-xs text-muted">
      <span className="live-dot stale shrink-0" />
      <span className="flex-1">
        <b className="font-medium text-ink">{offline ? 'Offline' : error ? 'Refresh failed' : 'Older board'}</b>
        {' · '}{ago(stamp, now)}<span className="max-sm:hidden">. Prices may have changed.</span>
      </span>
      <button className="ml-auto shrink-0 rounded-md border border-line px-2.5 py-1 font-medium text-ink-2 hover:bg-surface-3" disabled={checking} onClick={retry}>{checking ? 'Checking…' : 'Refresh'}</button>
    </div>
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
function BreakNotice({ reason }: { reason: NonNullable<ReturnType<typeof useRestriction>> }) {
  const s = useSettings()
  const limit = reason === 'break' ? null : reason
  return (
    <div className="card mx-auto my-10 max-w-lg px-6 py-10 text-center">
      <p className="text-[16px] font-semibold">{limit ? `You've reached your ${limit} loss limit` : 'You are taking a break'}</p>
      <p className="mt-2 text-[13px] text-muted">
        {limit
          ? `Picks are hidden for the rest of the ${limit === 'daily' ? 'day' : 'week'}. Your record and bankroll pages are still available.`
          : `Picks are hidden until ${new Date(s.breakUntil!).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`}
      </p>
      <p className="mt-4 text-[12.5px] text-muted">Need to talk to someone? Call or text 1-800-GAMBLER, any time.</p>
      <Link to="/settings?section=limits" className="btn mt-5">Break and limit settings</Link>
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation()
  const reason = useRestriction()
  const restricted = !!reason
  const storageWarning = useStorageWarning()
  const title = TITLES[loc.pathname] ?? (loc.pathname.startsWith('/player/') ? 'Player analysis' : loc.pathname.startsWith('/game/') ? 'Game details' : 'Page not found')
  useEffect(() => { document.title = title + ' · Patel Picks Pro' }, [title])
  const allowed = ['/settings', '/bankroll', '/record', '/health'].includes(loc.pathname)
  useEffect(() => {
    if (loc.search.includes('section=limits')) return
    window.scrollTo(0, 0)
  }, [loc.pathname, loc.search])
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1 pb-20 lg:pb-8">
        <Topbar restricted={restricted} />
        <div className="mx-auto max-w-[1440px] px-7 pb-10 pt-6 max-md:px-4 max-md:pt-3 max-[360px]:px-3">
          {storageWarning && <div role="alert" className="card mb-4 p-3 text-[13px] text-warn">
            Browser storage is unavailable or unreadable. Changes to breaks, limits and logs may be lost when you reload. Export your log before closing.
          </div>}
          {!reason && !allowed && <BoardNotice />}
          <PageBoundary key={loc.pathname}>
            {reason && !allowed ? <BreakNotice reason={reason} /> : children}
          </PageBoundary>
          <Footer />
        </div>
      </main>
      <TabBar key={loc.pathname} />
      {!restricted && <SlipDock />}
    </div>
  )
}
