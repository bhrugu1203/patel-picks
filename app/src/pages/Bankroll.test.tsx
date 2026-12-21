// @vitest-environment jsdom
import { installDialogStub } from '../lib/testDom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBets, replaceBets } from '../lib/bets'
import Bankroll from './Bankroll'

beforeEach(() => {
  installDialogStub()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  replaceBets([])
  vi.unstubAllGlobals()
})

describe('personal log controls', () => {
  it('rejects invalid manual entries before saving and supports closing prices and confirmed removal', async () => {
    const user = userEvent.setup()
    render(<Bankroll />)
    const add = screen.getByRole('button', { name: 'Add to log' }) as HTMLButtonElement
    expect(add.disabled).toBe(true)
    await user.type(screen.getByLabelText('Bet'), 'Isolated entry')
    const stake = screen.getByLabelText('Stake (units)')
    fireEvent.change(stake, { target: { value: 'Infinity' } })
    expect(add.disabled).toBe(true)
    fireEvent.change(stake, { target: { value: '1.5' } })
    await user.click(add)
    expect(getBets()).toHaveLength(1)
    await user.selectOptions(screen.getByLabelText('Result for Isolated entry'), 'loss')
    expect(getBets()[0].result).toBe('loss')
    const edit = screen.getByRole('button', { name: 'Edit Isolated entry' })
    await user.click(edit)
    const dialog = within(screen.getByRole('dialog', { name: 'Edit entry' }))
    await user.type(dialog.getByLabelText('Closing odds'), '-120')
    await user.type(dialog.getByLabelText('Opposite close'), '+100')
    await user.click(dialog.getByRole('button', { name: 'Save' }))
    expect(getBets()[0]).toMatchObject({ closeOdds: -120, closeOppOdds: 100, stake: 1.5 })
    await user.click(edit)
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(getBets()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Keep entry' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await user.click(screen.getByRole('button', { name: 'Confirm removal' }))
    expect(getBets()).toHaveLength(0)
  })

  it('allows typing negative simulator odds one character at a time', async () => {
    const user = userEvent.setup()
    render(<Bankroll />)
    const odds = screen.getByLabelText('Simulated odds (American)')
    await user.clear(odds)
    await user.type(odds, '-130{Enter}')
    expect(screen.getByDisplayValue('-130')).toBeTruthy()
    expect(screen.getByText(/Break-even at −130/)).toBeTruthy()
  })

  it('imports a backup once, skips duplicates, and reports unreadable input', async () => {
    const user = userEvent.setup()
    const { container } = render(<Bankroll />)
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    const valid = new File(['date,desc,odds,stake\n2026-12-21,Sample,-110,1'], 'test.csv', { type: 'text/csv' })
    await user.upload(input, valid)
    expect(await screen.findByText(/Imported 1/)).toBeTruthy()
    await user.upload(input, valid)
    expect(await screen.findByText(/1 already logged/)).toBeTruthy()
    expect(getBets()).toHaveLength(1)
    await user.upload(input, new File(['broken'], 'bad.csv', { type: 'text/csv' }))
    expect(await screen.findByText(/No valid entries/)).toBeTruthy()
    expect(getBets()).toHaveLength(1)
  })
})
