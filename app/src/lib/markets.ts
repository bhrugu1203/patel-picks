import { devig } from './odds'
import type { Game, Offer, Pick, PropPlayer } from './types'

// Feed keys checked against https://gamingcontrolboard.pa.gov/online-sports-wagering-licensed-operators
// Do not guess a successor operator for a retired or ambiguous feed key.
const BOOKS = new Map([
  ['bet365', ['Bet365', '365']], ['betmgm', ['BetMGM', 'MGM']], ['betparx', ['BetParx', 'PARX']],
  ['betrivers', ['BetRivers', 'BR']], ['caesars', ['Caesars Sportsbook', 'CZR']],
  ['draftkings', ['DraftKings', 'DK']], ['playsugarhouse', ['PlaySugarHouse', 'SH']],
  ['thescorebet', ['theScore Bet', 'SCR']], ['fanduel', ['FanDuel', 'FD']],
  ['fanatics', ['Fanatics', 'FAN']], ['moheganpa', ['Mohegan PA', 'MOH']],
])
export const BOOK_NAMES = [...BOOKS.values()].map(([name]) => name)

function operator(raw?: string | null) {
  const key = raw?.toLowerCase().replace(/[\s_]/g, '')
  if (!key) return undefined
  return BOOKS.get(key === 'williamhillus' || key === 'caesarssportsbook' ? 'caesars' : key)
}

export const bookName = (raw?: string | null) => operator(raw)?.[0]
export const bookAbbr = (raw?: string | null) => operator(raw)?.[1] ?? '—'
export const validPrice = (x?: number | null): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) >= 100
export const inRange = (ev: number | null) => ev != null && ev > 0 && ev <= 0.06
export const gameKey = (league: string, game: string) => game.startsWith(league + ':') ? game : league + ':' + game

export function upcoming(start: string | null, now: number) {
  return !!start && Date.parse(start) > now
}

export function eligiblePick(p: Pick, now: number) {
  return !!bookName(p.book) && upcoming(p.start, now) && validPrice(p.price) && inRange(p.ev)
}

export function noVigOver(offer?: Offer) {
  return validPrice(offer?.over) && validPrice(offer?.under) ? devig([offer.over, offer.under])[0] : null
}

export function offersFor(offers: Offer[], book?: string) {
  return offers.filter((o) => !!bookName(o.book) && Number.isFinite(o.line) && (!book || bookName(o.book) === book))
}

export function mainOffer(offers: Offer[]) {
  return offers.find((o) => validPrice(o.over) && validPrice(o.under)) ?? offers[0]
}

interface Selection {
  league: string
  player_id: string
  game_id: string
  stat: string
  book: string
  line: number
  side: 'over' | 'under'
  price: number | null
}

export function playerPath(p: Selection) {
  const q = new URLSearchParams({
    game: gameKey(p.league, p.game_id), stat: p.stat, book: p.book, line: String(p.line), side: p.side,
  })
  if (validPrice(p.price)) q.set('price', String(p.price))
  return '/player/' + encodeURIComponent(p.league) + '/' + encodeURIComponent(p.player_id) + '?' + q.toString()
}

export function samePlayer(pl: PropPlayer, id: string, league: string, game: string | null) {
  return pl.player_id === id && (!game || gameKey(league, pl.game_id) === gameKey(league, game))
}

export function matchesOffer(offer: Offer, book: string, line: number, side: 'over' | 'under', price: number | null) {
  return !!bookName(book) && bookName(offer.book) === bookName(book) && offer.line === line &&
    (price === null || offer[side] === price)
}

export function selectedOffer(offers: Offer[], params: URLSearchParams) {
  if (!params.has('book') && !params.has('line')) return mainOffer(offers)
  const side = params.get('side') === 'under' ? 'under' : 'over'
  const price = params.has('price') ? Number(params.get('price')) : null
  return offers.find((o) => matchesOffer(o, params.get('book') ?? '', Number(params.get('line')), side, price))
}

export function hitRate(values: number[] | undefined, line: number, side: 'over' | 'under') {
  if (!values?.length) return null
  const hit = values.filter((value) => side === 'over' ? value > line : value < line).length
  return { hit, n: values.length, rate: hit / values.length }
}

export function recentValues(log: [string, string | null, number | null][], n = 10) {
  return log.map((entry) => entry[2]).filter((x): x is number => x != null && Number.isFinite(x)).slice(-n)
}

export function winHome(g: Game): number | null {
  return g.win.home_model ?? g.win.home_market
}
