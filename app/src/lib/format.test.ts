import { expect, it } from 'vitest'
import { evTone } from './format'

it('keeps unpriced rows neutral and flags EV outside the grade A band', () => {
  expect([null, 0, -0.01, 0.015, 0.03, 0.06, 0.061].map(evTone)).toEqual([
    'text-muted', 'text-muted', 'text-neg', 'text-warn', 'text-pos', 'text-pos', 'text-warn',
  ])
})
