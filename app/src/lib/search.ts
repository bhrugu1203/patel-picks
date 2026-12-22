import { dayLabel, LEAGUE_NAME, todayET } from './format'
import { bookName, gameKey, playerPath, upcoming } from './markets'
import type { Props, Slate } from './types'

export function searchText(text: string) {
  return text.normalize('NFD').toLowerCase().replace(/[\p{M}.'’]/gu, '').replace(/[-\s]+/g, ' ').trim()
}

interface Entry {
  key: string
  label: string
  sub: string
  to: string
  terms: string[]
}

/** Keep the board quote when available. Include every upcoming player and distinguish repeat matchups. */
export function searchIndex(slate: Slate | undefined, files: Props[], now: number) {
  const entries = new Map<string, Entry>()
  const today = todayET(new Date(now))
  const player = (league: string, id: string, game: string, label: string, team: string, start: string | null, to: string) => {
    const key = gameKey(league, game) + '|' + id
    if (entries.has(key) || !start || !upcoming(start, now)) return
    const day = dayLabel(todayET(new Date(start)), today)
    entries.set(key, { key, label, sub: [LEAGUE_NAME[league], team, day].join(' · '), to, terms: [searchText(label)] })
  }
  if (slate) {
    for (const p of [...slate.picks, ...slate.likely]) {
      if (bookName(p.book)) player(p.league, p.player_id, p.game_id, p.player, p.team, p.start, playerPath(p))
    }
    for (const { home, away, league, day, id } of slate.games) {
      const terms = [home.name, home.short, home.abbr, away.name, away.short, away.abbr]
        .filter((s): s is string => !!s).map(searchText)
      entries.set(id, {
        key: id, label: [away.short || away.name || away.abbr, home.short || home.name || home.abbr].join(' @ '),
        sub: [LEAGUE_NAME[league], dayLabel(day, today)].filter(Boolean).join(' · '), terms, to: '/game/' + id,
      })
    }
  }
  for (const file of files) {
    const dates = new Map(file.games.map((g) => [g.game_id, g.date]))
    for (const pl of file.players) {
      const params = new URLSearchParams({ game: gameKey(file.league, pl.game_id) })
      player(file.league, pl.player_id, pl.game_id, pl.name, pl.team, dates.get(pl.game_id) ?? null,
        '/player/' + file.league + '/' + encodeURIComponent(pl.player_id) + '?' + params)
    }
  }
  return [...entries.values()]
}

export function searchMatches(index: Entry[], query: string) {
  const text = searchText(query)
  if (text.length < 2) return []
  const matches = [[], [], []] as Entry[][]
  for (const entry of index) {
    if (entry.terms.includes(text)) matches[0].push(entry)
    else if (entry.terms.some((t) => t.startsWith(text))) matches[1].push(entry)
    else if (entry.terms.some((t) => t.includes(text))) matches[2].push(entry)
  }
  return matches.flat().slice(0, 8)
}
