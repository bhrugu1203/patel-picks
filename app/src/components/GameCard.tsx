import { Link } from 'react-router'
import { dayLabel, num, pct, spread, timeET } from '../lib/format'
import type { Game } from '../lib/types'
import { LeagueTag, TeamBadge } from './ui'

export function winHome(g: Game): number | null {
  return g.win.home_model ?? g.win.home_market
}

export function GameCard({ g }: { g: Game }) {
  const ph = winHome(g)
  const projTotal = g.proj?.home != null && g.proj?.away != null ? g.proj.home + g.proj.away : null
  const lean = (() => {
    if (!g.modeled || g.lines.total == null || projTotal == null) return null
    const d = projTotal - g.lines.total
    return Math.abs(d) < 1 ? null : `${d > 0 ? 'Over' : 'Under'} ${g.lines.total} · model ${num(projTotal)}`
  })()
  const rows = [
    { t: g.away, p: ph == null ? null : 1 - ph, line: g.lines.spread_home == null ? null : -g.lines.spread_home, score: g.score?.away, proj: g.proj?.away },
    { t: g.home, p: ph, line: g.lines.spread_home, score: g.score?.home, proj: g.proj?.home },
  ]
  return (
    <Link to={`/game/${g.id}`} className="card block px-4 py-3.5 transition-colors hover:border-line-2">
      <div className="mb-2.5 flex items-center gap-2 text-[11.5px] text-muted">
        <LeagueTag league={g.league} />
        {g.status === 'live' ? <span className="font-semibold text-neg">Live</span> : g.status === 'final' ? <span>Final</span> : <span>{dayLabel(g.day)} · {timeET(g.start)}</span>}
        <span className="ml-auto">{g.modeled ? 'Model' : 'Market only'}</span>
      </div>
      {rows.map(({ t, p, line, score, proj }) => (
        <div key={t.id} className="grid grid-cols-[24px_1fr_auto_auto] items-center gap-2.5 py-1">
          <TeamBadge team={t} size={24} />
          <b className="truncate font-semibold">{t.short ?? t.name} <span className="num text-[11px] font-normal text-muted">{t.record}</span></b>
          <span className="num min-w-[46px] text-right text-[12.5px] text-ink-2">{g.status === 'scheduled' ? (proj != null ? num(proj) : spread(line)) : (score ?? '')}</span>
          <span className="num min-w-[42px] text-right font-semibold">{p == null ? '—' : `${Math.round(p * 100)}%`}</span>
        </div>
      ))}
      <div className="mb-2 mt-2.5 flex h-[5px] gap-0.5 overflow-hidden rounded-sm">
        <i style={{ flex: ph == null ? 1 : 1 - ph }} className="bg-line-2" />
        <i style={{ flex: ph == null ? 1 : ph }} className={ph == null ? 'bg-line-2' : 'bg-brand'} />
      </div>
      <div className="flex gap-3 text-[11.5px] text-muted">
        <span>Total <b className="num font-semibold text-ink">{g.lines.total ?? '—'}</b></span>
        <span>Spread <b className="num font-semibold text-ink">{g.home.abbr} {spread(g.lines.spread_home)}</b></span>
        <span className="ml-auto truncate text-ink-2">{lean ?? (ph != null ? `${g.modeled ? 'Model' : 'Market'} ${g.home.abbr} ${pct(ph, 0)}` : '')}</span>
      </div>
    </Link>
  )
}
