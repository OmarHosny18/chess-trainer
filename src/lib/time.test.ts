import { describe, expect, it } from 'vitest'
import { relTime } from './time'

const NOW = new Date('2026-12-10T10:00:00Z')
const at = (ms: number) => new Date(NOW.getTime() + ms)

describe('relTime', () => {
  it('formats past, minutes, hours and days (rounding up)', () => {
    expect(relTime(at(-5), NOW)).toBe('now')
    expect(relTime(at(30_000), NOW)).toBe('in 1 min')
    expect(relTime(at(8 * 60_000), NOW)).toBe('in 8 min')
    expect(relTime(at(2.5 * 3_600_000), NOW)).toBe('in 3 h')
    expect(relTime(at(26 * 3_600_000), NOW)).toBe('in 2 days')
    expect(relTime(at(20 * 3_600_000), NOW)).toBe('in 20 h')
  })
})
