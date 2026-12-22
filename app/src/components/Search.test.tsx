// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installDialogStub } from '../lib/testDom'
import { DataProvider } from './DataProvider'
import { Search } from './Search'

const generated = '2026-12-21T02:00:00Z'
const future = '2090-12-27T21:00:00Z'
const offer = {
  league: 'nfl', game_id: 'nfl:4', player_id: '3', player: 'José O’Neill', team: 'Team B', stat: 'yds',
  start: future, book: 'fanduel', line: 16.5, side: 'under', price: -114,
}
const players = [
  { name: 'José O’Neill', player_id: '3', game_id: '4', team: 'Team B' },
  { name: 'C.J. Jones', player_id: '4', game_id: '4', team: 'Team B' },
  { name: 'Chris Jones', player_id: '5', game_id: '4', team: 'Team C' },
  { name: 'C.J. Smith', player_id: '6', game_id: '1', team: 'Team D' },
]
function Address() {
  const loc = useLocation()
  return <output>{loc.pathname + loc.search}</output>
}
function mount({ mobile = false, failed = false } = {}) {
  installDialogStub()
  vi.stubGlobal('matchMedia', () => ({ matches: mobile, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes('meta.json')) return Response.json({ generated, leagues: [{ key: 'nfl', modeled: true }, { key: 'nba', modeled: false }] })
    if (url.includes('slate.json')) return Response.json({ generated, picks: [offer], likely: [offer], game_edges: [],
      games: [{ league: 'nfl', id: 'nfl:4', day: '2090-12-27', away: { name: 'Team B', abbr: 'TMB' }, home: { name: 'Team C' } }] })
    if (failed || !url.includes('props/nfl.json')) return new Response('', { status: 503 })
    return Response.json({ league: 'nfl', players, games: [{ game_id: '1', date: generated }, { game_id: '4', date: future }] })
  })
  vi.stubGlobal('fetch', fetcher)
  render(<MemoryRouter><DataProvider><Search /><Address /></DataProvider></MemoryRouter>)
  return { user: userEvent.setup(), fetcher }
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('board search', () => {
  it('loads projected players on demand, skips games that started and accepts unpunctuated initials', async () => {
    const { user, fetcher } = mount()
    await user.keyboard('{Control>}k{/Control}c')
    expect(document.activeElement).toBe(screen.getByRole('combobox'))
    expect(fetcher).toHaveBeenCalledTimes(1)
    await user.keyboard('j')
    await screen.findByText('C.J. Jones')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByText('C.J. Smith')).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status').textContent).toBe('/player/nfl/4?game=nfl%3A4')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('retains the exact featured quote and deduplicates it across sources on phones', async () => {
    const { user } = mount({ mobile: true })
    await user.click(screen.getByRole('button', { name: 'Search players and teams' }))
    await user.type(screen.getByRole('combobox'), 'jose oneill')
    await user.click(await screen.findByText('José O’Neill'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('/player/nfl/3?game=nfl%3A4&stat=yds&book=fanduel&line=16.5&side=under&price=-114')
  })

  it('navigates with arrows and reports empty results', async () => {
    const { user } = mount()
    const input = screen.getByRole('combobox')
    await user.type(input, 'Jones')
    await screen.findByText('Chris Jones')
    Object.defineProperty(screen.getAllByRole('option')[1], 'scrollIntoView', { value: vi.fn() })
    await user.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByRole('status').textContent).toContain('/player/nfl/5?')
    await user.type(input, 'Missing')
    await screen.findByText('No matches on this board')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('still finds teams when a player file fails and flags incomplete searches', async () => {
    const { user } = mount({ failed: true })
    const input = screen.getByRole('combobox')
    await user.type(input, 'zzz')
    await screen.findByText('Some results are unavailable.')
    fireEvent.change(input, { target: { value: 'TMB' } })
    await user.click(await screen.findByText('Team B @ Team C'))
    expect(screen.getByRole('status').textContent).toBe('/game/nfl:4')
  })
})
