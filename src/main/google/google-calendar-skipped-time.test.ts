import { expect, it } from 'vitest'
import { timeInstant, windowBound } from './google-time-zone'

it('refuses wall-clock times skipped by a zone transition instead of changing the hour', () => {
  expect(timeInstant('2026-03-08T02:30', 'America/New_York')).toBeNull()
  expect(timeInstant('2026-03-29T02:30', 'Europe/Berlin')).toBeNull()
  expect(windowBound('2026-03-08T02:30', 'America/New_York', false)).toBeNull()
  expect(windowBound('2026-03-08T01:30', 'America/New_York', false)).toBe(
    '2026-03-08T06:30:00.000Z'
  )
  expect(windowBound('2026-03-08T03:30', 'America/New_York', false)).toBe(
    '2026-03-08T07:30:00.000Z'
  )
  expect(windowBound('2026-03-08', 'America/New_York', false)).toBe('2026-03-08T00:00:00-05:00')
})
