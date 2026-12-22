import { localStore } from './local'
import { bookName, gameKey, validPrice } from './markets'
import { americanToDecimal, decimalToAmerican } from './odds'
import type { Pick } from './types'

// Local analysis only. Legacy entries have no start or publication timestamp.
export interface SlipLeg {
  id: string
  league: string
  gameId: string
  player: string
  playerId: string
  stat: string
  label: string
  side: 'over' | 'under'
  line: number
  price: number | null
  p: number
  book: string
  start?: string | null
  version?: string
  publishedEv?: number | null
}

export const MAX_LEGS = 12
const slip = localStore<SlipLeg[]>('pp.slip', [], (data) => {
  if (!Array.isArray(data) || !data.every((l) => l && typeof l.id === 'string' && typeof l.gameId === 'string' &&
    typeof l.book === 'string' && Number.isFinite(l.p) && Number.isFinite(l.line))) throw new Error('Invalid slip')
  return data
})
export const useSlip = slip.useValue
const match = (l: SlipLeg) => gameKey(l.league, l.gameId)
const market = (l: SlipLeg) => [match(l), l.playerId, l.stat].join('|')

export function sameQuote(a: SlipLeg, b: SlipLeg) {
  return market(a) === market(b) && a.side === b.side && a.line === b.line && a.price === b.price &&
    a.version === b.version && a.p === b.p && bookName(a.book) === bookName(b.book)
}

/** A new side, book, or price replaces that market. A full slip rejects an entire addition. */
export function mergedSlip(list: SlipLeg[], additions: SlipLeg[]) {
  const merged = new Map(list.map((l) => [market(l), l]))
  for (const l of additions) merged.set(market(l), l)
  return [...merged.values()]
}

export function addLegs(add: SlipLeg[]) {
  const next = mergedSlip(slip.get(), add)
  if (next.length > MAX_LEGS) return false
  slip.save(next)
  return true
}

export function toggleLeg(leg: SlipLeg) {
  const found = slip.get().find((l) => sameQuote(l, leg))
  if (found) removeLeg(found.id)
  else addLegs([leg])
}

export function removeLeg(id: string) {
  slip.save(slip.get().filter((l) => l.id !== id))
}

export function removeQuotes(legs: SlipLeg[]) {
  slip.save(slip.get().filter((l) => !legs.some((other) => sameQuote(l, other))))
}

export function clearSlip() {
  slip.save([])
}

export function staleLeg(l: SlipLeg, now: number, version?: string) {
  return !l.start || !(Date.parse(l.start) > now) || !l.version || l.version !== version
}

/** Combined odds are estimates, and only have meaning for compatible, current quotes. */
export function quote(list: SlipLeg[], now?: number, version?: string) {
  const sameGame = new Set(list.map(match)).size < list.length
  const mixedBooks = new Set(list.map((l) => bookName(l.book))).size > 1
  const stale = now != null && list.some((l) => staleLeg(l, now, version))
  const priced = list.length > 0 && list.every((l) => bookName(l.book) && validPrice(l.price) && l.p >= 0 && l.p <= 1)
  const compatible = priced && !sameGame && !mixedBooks && !stale
  const product = compatible ? list.reduce((a, l) => a * americanToDecimal(l.price!), 1) : null
  const decimal = product && Number.isFinite(product) && product > 1 ? product : null
  const model = decimal ? list.reduce((a, l) => a * l.p, 1) : null
  const single = list.length === 1 ? list[0].publishedEv : null
  const ev = decimal && model != null ? (single != null && Number.isFinite(single) ? single : model * decimal - 1) : null
  return {
    decimal, american: decimal ? decimalToAmerican(decimal) : null, implied: decimal ? 1 / decimal : null,
    model, ev, sameGame, mixedBooks, stale,
  }
}

export function legFromPick(p: Pick): SlipLeg {
  return {
    id: p.id, league: p.league, gameId: p.game_id, player: p.player, playerId: p.player_id, stat: p.stat, label: p.label,
    side: p.side, line: p.line, price: p.price, p: p.p, book: p.book, start: p.start, publishedEv: p.ev,
  }
}
