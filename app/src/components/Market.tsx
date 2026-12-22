import { bookAbbr, bookName } from '../lib/markets'
import { pct } from '../lib/format'

const labels: Record<string, string> = {
  Points: 'PTS', Rebounds: 'REB', Assists: 'AST', 'Threes Made': '3PM',
  'Points + Assists': 'PA', 'Points + Rebounds': 'PR', 'Rebounds + Assists': 'RA',
  'Points + Rebounds + Assists': 'PRA', 'Shots on Goal': 'SOG',
  'Passing Yards': 'Pass Yds', 'Receiving Yards': 'Rec Yds', 'Rushing Yards': 'Rush Yds',
}

export function MarketPill({ book, side, line, label, odds }: {
  book: string; side: string; line: number; label: string; odds: string
}) {
  return (
    <span className="market-pill num" title={(bookName(book) ?? 'No price') + ' · ' + label}>
      <span className="font-semibold text-muted">{bookAbbr(book)}</span>
      <span className="border-l border-line-2 pl-1.5">{side === 'over' ? 'O' : 'U'} {line} {labels[label] ?? label}</span>
      <span className="text-muted">·</span><b className="font-medium text-ink">{odds}</b>
    </span>
  )
}

export function FormBar({ rate, n }: { rate?: number | null; n?: number }) {
  if (rate == null || !n) return <span className="num text-muted">—</span>
  return (
    <span className="hit-progress num inline-grid min-w-16 gap-1 text-[11px]" title={Math.round(rate * n) + ' hits in ' + n + ' games'}>
      <span className="flex justify-between gap-2"><span className="text-muted">L{n}</span>
        <span className={rate >= 0.6 ? 'text-pos' : 'text-ink-2'}>{pct(rate, 0)}</span>
      </span>
      <span className="h-[3px] overflow-hidden rounded-full bg-line-2">
        <span className={rate >= 0.6 ? 'block h-full bg-pos' : 'block h-full bg-muted'} style={{ width: pct(rate, 1) }} />
      </span>
    </span>
  )
}
