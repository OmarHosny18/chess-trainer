import { describe, expect, it } from 'vitest'
import type { PuzzleRow } from './data'
import { applyAttempt, dueForReview, isClean, nextReviewAt, type Attempt } from './store'

const ROW: PuzzleRow = ['0000D', '5rk1/1p3ppp/pq3b2/8/8/1P1Q1N2/P4PPP/3R2K1 w - - 2 27', 'd3d6 f8d8 d6d8 f6d8', 1460, 'endgame', '']
const NOW = new Date('2026-12-10T10:00:00Z')
const attempt = (over: Partial<Attempt> = {}): Attempt => ({ row: ROW, mode: 'rated', mistakes: 0, hints: 0, revealed: false, rated: true, ms: 9000, ...over })

describe('puzzle records', () => {
  it('a clean solve counts as solved and needs no review', () => {
    const r = applyAttempt(undefined, attempt(), NOW)
    expect(r).toMatchObject({ id: '0000D', attempts: 1, solved: 1, lastSolved: true })
    expect(r.card).toBeUndefined()
  })

  it('a mistake, hint or revealed solution = failed → review card due soon', () => {
    for (const over of [{ mistakes: 1 }, { hints: 1 }, { revealed: true }]) {
      const r = applyAttempt(undefined, attempt(over), NOW)
      expect(isClean(attempt(over))).toBe(false)
      expect(r.solved).toBe(0)
      expect(r.card).toBeDefined()
      expect(r.due! - NOW.getTime()).toBeLessThan(60 * 60_000) // back within the hour
    }
  })

  it('later clean reviews push the puzzle further out', () => {
    const failed = applyAttempt(undefined, attempt({ mistakes: 1 }), NOW)
    const later = new Date(failed.due!)
    const reviewed = applyAttempt(failed, attempt({ mode: 'review' }), later)
    expect(reviewed.attempts).toBe(2)
    expect(reviewed.due!).toBeGreaterThan(failed.due!)
  })

  it('lists due puzzles and the next review time', () => {
    const a = { ...applyAttempt(undefined, attempt({ mistakes: 1 }), NOW), id: 'a', due: NOW.getTime() - 1 }
    const b = { ...a, id: 'b', due: NOW.getTime() + 60_000 }
    const c = { ...applyAttempt(undefined, attempt(), NOW), id: 'c' }
    expect(dueForReview([b, a, c], NOW.getTime()).map((r) => r.id)).toEqual(['a'])
    expect(nextReviewAt([a, b, c], NOW.getTime())).toBe(NOW.getTime() + 60_000)
    expect(nextReviewAt([c], NOW.getTime())).toBeNull()
  })
})
