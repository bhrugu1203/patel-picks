import { describe, expect, it } from 'vitest'
import {
  americanToDecimal, clvPrice, decimalToAmerican, devig, expectedValue, impliedProb, kellyFraction, kellyUnits,
  nbPmf, probToAmerican, profitUnits,
} from './odds'

describe('odds math (same hand-computed values as the Python tests)', () => {
  it('converts formats', () => {
    expect(americanToDecimal(-110)).toBeCloseTo(1 + 100 / 110, 12)
    expect(americanToDecimal(150)).toBe(2.5)
    expect(decimalToAmerican(1.5)).toBeCloseTo(-200, 12)
    expect(decimalToAmerican(2)).toBe(100)
    expect(impliedProb(-110)).toBeCloseTo(110 / 210, 12)
    expect(probToAmerican(0.6)).toBeCloseTo(-150, 9)
    expect(() => americanToDecimal(50)).toThrow()
    expect(() => decimalToAmerican(1)).toThrow()
    expect(() => probToAmerican(1)).toThrow()
  })
  it('removes the vig', () => {
    expect(devig([-110, -110])).toEqual([0.5, 0.5])
    expect(devig([-150, 130])[0]).toBeCloseTo(0.579832, 6)
  })
  it('computes EV, Kelly and CLV', () => {
    expect(expectedValue(0.55, -110)).toBeCloseTo(0.05, 12)
    expect(expectedValue(0.5, 100, 0.1)).toBeCloseTo(0.1, 12)
    expect(kellyFraction(0.6, 100)).toBeCloseTo(0.2, 12)
    expect(kellyFraction(0.45, 100)).toBe(0)
    expect(kellyFraction(0.5, 100, 0.1)).toBeCloseTo(0.1 / 0.9, 12)
    expect(kellyFraction(0, 100, 1)).toBe(0)
    expect(kellyUnits(0.55, -110)).toBeCloseTo(1.375, 9)
    expect(kellyUnits(0.7, 100)).toBeCloseTo(2, 9) // capped at 2% of bankroll
    expect(clvPrice(110, 0.5)).toBeCloseTo(0.05, 12)
  })
  it('settles bets', () => {
    expect(profitUnits('win', -110, 1.1)).toBeCloseTo(1, 12)
    expect(profitUnits('loss', 150, 2)).toBe(-2)
    expect(profitUnits('push', 150, 2)).toBe(0)
  })
  it('negative binomial pmf sums to ~1 with the right mean', () => {
    const pmf = nbPmf(4.2, 0.15, 60)
    const total = pmf.reduce((a, b) => a + b, 0)
    const mean = pmf.reduce((a, p, k) => a + p * k, 0)
    expect(total).toBeCloseTo(1, 6)
    expect(mean).toBeCloseTo(4.2, 4)
  })
})
