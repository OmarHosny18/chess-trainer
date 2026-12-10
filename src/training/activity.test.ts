import { describe, expect, it } from 'vitest'
import type { Activity } from '../db/db'
import { localDay, streak, todayOf } from './activity'

const day = (d: string, puzzles = 1): Activity => ({ day: d, openings: 0, puzzles, ratedPuzzles: 0, mistakes: 0, blunderRounds: 0 })
const NOW = new Date(2026, 11, 10, 15, 0) // 10 Dec 2026, local time

describe('activity', () => {
  it('formats local days', () => {
    expect(localDay(NOW)).toBe('2026-12-10')
    expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('counts a streak ending today', () => {
    expect(streak([day('2026-12-10'), day('2026-12-09'), day('2026-12-08'), day('2026-12-06')], NOW)).toBe(3)
  })

  it('a streak survives until the end of today (counts from yesterday)', () => {
    expect(streak([day('2026-12-09'), day('2026-12-08')], NOW)).toBe(2)
  })

  it('a gap or an empty day breaks it', () => {
    expect(streak([day('2026-12-08')], NOW)).toBe(0)
    expect(streak([day('2026-12-10', 0)], NOW)).toBe(0)
    expect(streak([], NOW)).toBe(0)
  })

  it('today defaults to zeros', () => {
    expect(todayOf(null, NOW)).toMatchObject({ day: '2026-12-10', puzzles: 0 })
    expect(todayOf([day('2026-12-10', 4)], NOW).puzzles).toBe(4)
  })
})
