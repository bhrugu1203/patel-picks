import { cx } from '../lib/styles'
import { hitRate } from '../lib/markets'
import { logKey } from '../lib/logs'
import { LogSpark } from './edge'
import { useData } from '../lib/data'
import { MarketPill, FormBar } from './Market'
import { evTone, fmtOdds, pct, signedPct, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'
import { Empty, TeamBadge } from './ui'

export function PickTable({ picks, logs, selected, onSelect, emptyText }: {
  logs?: Map<string, number[]>; picks: Pick[]; selected?: string | null; onSelect: (p: Pick) => void; emptyText?: string
}) {
  const s = useSettings()
  const slate = useData('slate')
  const teams = new Map<string, { abbr: string | null; color: string | null }>()
  for (const g of slate.data?.games ?? []) {
    teams.set(`${g.league}|${g.home.id}`, g.home)
    teams.set(`${g.league}|${g.away.id}`, g.away)
  }
  if (!picks.length) return <Empty title={emptyText ?? 'No picks match these filters.'}>Try another sport or game day. Prices may be unavailable until closer to game time.</Empty>
  return (
    <div className="overflow-x-auto">
      <table className="tbl props-table desk-table">
        <thead>
          <tr>
            <th>Player / Market</th>
            <th className="max-lg:hidden xl:max-[1380px]:hidden">Proj</th>
            <th className="max-sm:hidden">Model</th>
            <th className="max-md:hidden">No-vig</th>
            {logs && <th className="max-sm:hidden">Form</th>}
            <th>Hit rate</th>
            <th>EV</th>
          </tr>
        </thead>
        <tbody>
          {picks.map((p) => {
            const t = teams.get(`${p.league}|${p.team_id}`) ?? { abbr: p.team.slice(0, 3).toUpperCase(), color: null }
            const log = logs?.get(logKey(p))
            const recent = hitRate(log, p.line, p.side)
            const fallback = p.hit_l10?.n ? (p.side === 'over' ? p.hit_l10.over : p.hit_l10.n - p.hit_l10.over) / p.hit_l10.n : null
            return (
              <tr key={p.id} className={cx('row-link', p.id === selected && 'row-sel')} onClick={() => onSelect(p)}>
                <td>
                  <div className="flex items-center gap-3">
                    <TeamBadge team={t} size={34} />
                    <div className="min-w-0">
                      <button className="block text-left font-semibold hover:underline" aria-pressed={selected === p.id} aria-label={`Inspect ${p.player} ${p.side} ${p.line} ${p.label}`}>{p.player}</button>
                      <span className="block text-[11px] text-muted">{p.league.toUpperCase()} · vs {p.opp.split(' ').at(-1)} · {timeET(p.start)}</span>
                    </div>
                  </div>
                  <div className="mt-1.5 sm:pl-[46px]"><MarketPill {...p} odds={fmtOdds(p.price, s.odds)} /></div>
                </td>
                <td className="num max-lg:hidden xl:max-[1380px]:hidden">{p.proj ?? '—'}</td>
                <td className="num max-sm:hidden">{pct(p.p)}</td>
                <td className="num text-muted max-md:hidden">{pct(p.p_nv)}</td>
                {logs && <td className="max-sm:hidden"><div className="flex justify-end"><LogSpark values={log} line={p.line} side={p.side} w={74} h={28} /></div></td>}
                <td><FormBar rate={recent?.rate ?? fallback} n={recent?.n ?? p.hit_l10?.n} /></td>
                <td className={cx('num font-semibold', evTone(p.ev))}>{signedPct(p.ev)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
