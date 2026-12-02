import { useData } from '../lib/data'
import { dayLabel, fmtOdds, pct, pts, sideLabel, signedPct, timeET } from '../lib/format'
import { useSettings } from '../lib/settings'
import type { Pick } from '../lib/types'
import { stakeFor } from './PickDetail'
import { Book, cx, Empty, Grade, TeamBadge } from './ui'

export function PickTable({ picks, selected, onSelect, emptyText }: {
  picks: Pick[]; selected?: string | null; onSelect: (p: Pick) => void; emptyText?: string
}) {
  const s = useSettings()
  const slate = useData('slate')
  const teams = new Map<string, { abbr: string | null; color: string | null }>()
  for (const g of slate.data?.games ?? []) {
    teams.set(`${g.league}|${g.home.id}`, g.home)
    teams.set(`${g.league}|${g.away.id}`, g.away)
  }
  if (!picks.length) return <Empty title={emptyText ?? 'No picks match these filters.'}>Lower the minimum EV in Settings, or pick another sport or day.</Empty>
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>Bet</th>
            <th className="max-md:hidden">Model</th>
            <th className="max-md:hidden">No-vig</th>
            <th>Price</th>
            <th>Edge</th>
            <th className="max-md:hidden">EV</th>
            <th className="max-md:hidden">Stake</th>
            <th className="max-sm:hidden">Grade</th>
          </tr>
        </thead>
        <tbody>
          {picks.map((p) => {
            const edge = p.p_nv != null ? p.p - p.p_nv : null
            const t = teams.get(`${p.league}|${p.team_id}`) ?? { abbr: p.team.slice(0, 3).toUpperCase(), color: null }
            const stake = stakeFor(p, s)
            return (
              <tr key={p.id} className={cx('row-link', p.id === selected && 'row-sel')} onClick={() => onSelect(p)}>
                <td className="max-md:whitespace-normal">
                  <div className="flex items-center gap-2.5">
                    <TeamBadge team={t} />
                    <div className="min-w-0">
                      <b className="block font-semibold">{p.player}</b>
                      <small className="block text-[11.5px] text-muted">
                        {sideLabel(p.side)} {p.line} {p.label} · vs {p.opp.split(' ').slice(-1)[0]} · {dayLabel(p.day)} {timeET(p.start)}
                      </small>
                    </div>
                  </div>
                </td>
                <td className="num max-md:hidden">{pct(p.p)}</td>
                <td className="num text-muted max-md:hidden">{pct(p.p_nv)}</td>
                <td><span className="inline-flex items-center gap-1.5"><Book name={p.book} /><span className="num">{fmtOdds(p.price, s.odds)}</span></span></td>
                <td>
                  <span className="inline-flex items-center gap-2">
                    <i className="block h-1 rounded-sm bg-pos opacity-85 max-md:hidden" style={{ width: Math.max(2, Math.min(48, (edge ?? 0) * 260)) }} />
                    <span className={cx('num', edge != null && edge > 0 ? 'text-pos' : 'text-muted')}>{pts(edge)}</span>
                  </span>
                </td>
                <td className={cx('num max-md:hidden', p.ev && p.ev > 0 ? 'text-pos' : '')}>{signedPct(p.ev)}</td>
                <td className="num max-md:hidden">{stake == null ? '—' : `${stake.toFixed(1)}u`}</td>
                <td className="max-sm:hidden"><Grade g={p.grade} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
