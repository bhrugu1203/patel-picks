// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Shell } from '../components/Shell'
import SettingsPage from '../pages/Settings'
import { type Bet, replaceBets } from './bets'
import { todayET } from './format'
import { restriction } from './limits'
import { DEFAULTS, getSettings, setSettings } from './settings'
import { weekStart } from './time'

const loss = (date: string, stake = 2): Bet => ({
  id: 'test', date, stake, result: 'loss', odds: -110, league: 'nba', desc: 'Test', market: 'Points',
  book: 'DraftKings', closeOdds: null, closeOppOdds: null, modelP: null, source: 'manual',
})
const tree = (path: string) => <MemoryRouter initialEntries={[path]}><Shell><span>Market content</span></Shell></MemoryRouter>

beforeEach(() => { vi.stubGlobal('scrollTo', vi.fn()) })
afterEach(() => {
  cleanup()
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('limits and breaks', () => {
  it.each(['/', '/props', '/parlays', '/lines', '/games', '/game/nba:1', '/player/nba/1', '/cards?pick=1'])('protects %s on direct navigation', (path) => {
    setSettings({ breakUntil: new Date(Date.now() + 100000).toISOString() })
    render(tree(path))
    expect(screen.queryByText('Market content')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText('You are taking a break')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Break and limit settings' }).getAttribute('href')).toBe('/settings?section=limits')
  })

  it.each(['/settings', '/bankroll', '/health', '/record'])('keeps %s available during a break', (path) => {
    setSettings({ breakUntil: new Date(Date.now() + 100000).toISOString() })
    render(tree(path))
    expect(screen.getByText('Market content')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('applies net limits to settled bets, ignoring the future, and rolls over on Monday ET', () => {
    const s = { ...DEFAULTS, dailyLossLimit: 2, weeklyLossLimit: 3 }
    const bets = [loss('2026-12-19', 1), loss('2026-12-20'), loss('2026-12-22', 4)]
    const sunday = Date.parse('2026-12-21T04:59:59Z')
    expect(restriction(s, bets, sunday)).toBe('daily')
    expect(restriction({ ...s, dailyLossLimit: null }, bets, sunday)).toBe('weekly')
    expect(restriction(s, bets, sunday + 1000)).toBeNull()
    expect(restriction(s, [{ ...bets[1], result: 'pending' }], sunday)).toBeNull()
  })

  it('uses ET through DST changes and year boundaries', () => {
    expect(todayET(new Date('2026-03-08T04:59:00Z'))).toBe('2026-03-07')
    expect(todayET(new Date('2026-03-09T04:00:00Z'))).toBe('2026-03-09')
    expect(todayET(new Date('2026-11-02T04:59:00Z'))).toBe('2026-11-01')
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
  })

  it('reacts to other tabs and protects a running break on reset', () => {
    render(tree('/'))
    expect(screen.getByText('Market content')).toBeTruthy()
    const until = new Date(Date.now() + 90000).toISOString()
    localStorage.setItem('pp.settings', JSON.stringify({ breakUntil: until }))
    fireEvent(window, new StorageEvent('storage', { key: 'pp.settings' }))
    expect(screen.queryByText('Market content')).toBeNull()
    act(() => setSettings(DEFAULTS))
    expect(getSettings().breakUntil).toEqual(until)
  })

  it('reacts immediately to a logged loss and a cross-tab loss', () => {
    setSettings({ dailyLossLimit: 1 })
    render(tree('/'))
    act(() => replaceBets([loss(todayET())]))
    expect(screen.queryByText('Market content')).toBeNull()
    act(() => replaceBets([]))
    expect(screen.getByText('Market content')).toBeTruthy()
    localStorage.setItem('pp.bets', JSON.stringify([loss(todayET())]))
    fireEvent(window, new StorageEvent('storage', { key: 'pp.bets' }))
    expect(screen.queryByText('Market content')).toBeNull()
  })

  it('keeps loss limits on reset, syncs input text and rejects unusable settings', async () => {
    const user = userEvent.setup()
    setSettings({ bankroll: 555, weeklyLossLimit: 5 })
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByDisplayValue('1000')).toBeTruthy()
    expect(getSettings().weeklyLossLimit).toBe(5)
    const unit = screen.getByLabelText('One unit (%)')
    await user.clear(unit)
    await user.type(unit, '0{Enter}')
    expect(getSettings().unitPct).toBe(DEFAULTS.unitPct)
    expect(screen.getByRole('alert').textContent).toContain('Value unchanged')
    await user.clear(unit)
    await user.type(unit, '2.5{Enter}')
    expect(getSettings().unitPct).toBe(0.025)
  })

  it('warns when storage is denied while keeping session protection active', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('No storage') })
    render(tree('/'))
    act(() => setSettings({ breakUntil: new Date(Date.now() + 60000).toISOString() }))
    expect(screen.getByRole('alert').textContent).toContain('storage')
    expect(screen.queryByText('Market content')).toBeNull()
  })
})
