import { useSyncExternalStore } from 'react'
import { americanToDecimal, decimalToAmerican } from './odds'

// The bet slip is a scratchpad for the user's own parlay: it lives in this browser only and never
// places anything. Legs come from picks or parlay cards; the dock prices the combination.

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
}

const KEY = 'pp.slip'
const MAX_LEGS = 12
const listeners = new Set<() => void>()

function load(): SlipLeg[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.slice(0, MAX_LEGS) : []
  } catch {
    return []
  }
}

let legs: SlipLeg[] = typeof localStorage === 'undefined' ? [] : load()

function save(next: SlipLeg[]) {
  legs = next.slice(0, MAX_LEGS)
  try {
    localStorage.setItem(KEY, JSON.stringify(legs))
  } catch {
    /* private mode: keep it in memory */
  }
  for (const l of listeners) l()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useSlip(): SlipLeg[] {
  return useSyncExternalStore(subscribe, () => legs, () => legs)
}

export const inSlip = (id: string) => legs.some((l) => l.id === id)

/** Adds the leg, or removes it if it is already there. A new side of the same prop replaces the old one. */
export function toggleLeg(leg: SlipLeg) {
  if (inSlip(leg.id)) return save(legs.filter((l) => l.id !== leg.id))
  const same = (l: SlipLeg) => l.playerId === leg.playerId && l.stat === leg.stat && l.gameId === leg.gameId
  save([...legs.filter((l) => !same(l)), leg])
}

export function addLegs(add: SlipLeg[]) {
  const ids = new Set(add.map((l) => l.id))
  save([...legs.filter((l) => !ids.has(l.id)), ...add])
}

export function removeLeg(id: string) {
  save(legs.filter((l) => l.id !== id))
}

export function clearSlip() {
  save([])
}

export interface SlipQuote {
  decimal: number | null // combined payout multiplier, null if any leg has no price
  american: number | null
  implied: number | null // the book's chance, 1 / decimal
  model: number // model chance if the legs were independent
  ev: number | null
  sameGame: boolean // two legs from one game: the book prices that as a same-game parlay
}

export function quote(list: SlipLeg[]): SlipQuote {
  const model = list.reduce((a, l) => a * l.p, 1)
  const priced = list.every((l) => l.price != null)
  const decimal = list.length && priced ? list.reduce((a, l) => a * americanToDecimal(l.price as number), 1) : null
  const american = decimal == null || decimal <= 1 ? null : decimalToAmerican(decimal)
  const games = new Set(list.map((l) => l.gameId))
  return {
    decimal, american, implied: decimal ? 1 / decimal : null, model: list.length ? model : 0,
    ev: decimal ? model * decimal - 1 : null, sameGame: games.size < list.length,
  }
}
