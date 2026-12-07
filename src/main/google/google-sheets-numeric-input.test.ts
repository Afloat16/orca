import { expect, it } from 'vitest'
import { cellsForInput } from './google-sheets'

it('keeps signed decimal and exponent numbers available to USER_ENTERED parsing', () => {
  expect(
    cellsForInput(
      [['-.5', '+1e3', '-2.5E-4', '-2.', '-3', '-SUM(A1:A2)', '=1+1', '@tag', '-1e']],
      false
    )
  ).toEqual([['-.5', '+1e3', '-2.5E-4', '-2.', '-3', "'-SUM(A1:A2)", "'=1+1", "'@tag", "'-1e"]])
})
