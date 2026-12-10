import { createEmptyCard, Rating } from 'ts-fsrs'
import { describe, expect, it } from 'vitest'
import type { Progress } from '../db/db'
import { trapsOfLine } from './data'
import { courseStats, isDue, nextCard, ratingFor, statusOf } from './progress'

const NOW = new Date('2026-12-10T10:00:00Z')
const DAY = 86_400_000

describe('spaced repetition', () => {
  it('rates runs: mistakes → Again, hints → Hard, clean → Good', () => {
    expect(ratingFor(1, 0)).toBe(Rating.Again)
    expect(ratingFor(0, 1)).toBe(Rating.Hard)
    expect(ratingFor(0, 0)).toBe(Rating.Good)
  })

  it('clean runs push the line further out; a mistake brings it back sooner', () => {
    let card = nextCard(undefined, 0, 0, NOW) // first clean run
    card = nextCard(card, 0, 0, card.due) // second clean run
    const cleanGap = card.due.getTime() - NOW.getTime()
    expect(cleanGap).toBeGreaterThan(DAY)

    const lapsed = nextCard(card, 2, 0, card.due)
    const lapsedGap = lapsed.due.getTime() - card.due.getTime()
    expect(lapsedGap).toBeLessThan(cleanGap)
  })

  it('is due only when it has a card whose due time has passed', () => {
    expect(isDue(undefined, NOW)).toBe(false)
    const base = { key: 'c:l', course: 'c', item: 'l', kind: 'line' as const, seen: true, learned: false, updated: 0 }
    expect(isDue(base, NOW)).toBe(false)
    expect(isDue({ ...base, card: { ...createEmptyCard(NOW), due: new Date(NOW.getTime() - 1) } }, NOW)).toBe(true)
    expect(isDue({ ...base, card: { ...createEmptyCard(NOW), due: new Date(NOW.getTime() + DAY) } }, NOW)).toBe(false)
  })
})

describe('status and course stats', () => {
  const base = { course: 'c', kind: 'line' as const, seen: false, learned: false, updated: 0 }
  const p = (item: string, extra: Partial<Progress>) => [item, { ...base, key: `c:${item}`, item, ...extra }] as const
  const future = { ...createEmptyCard(NOW), due: new Date(NOW.getTime() + 8 * 60_000) }
  const past = { ...createEmptyCard(NOW), due: new Date(NOW.getTime() - 1) }

  it('walks New → Learning → Learned → Review due', () => {
    expect(statusOf(undefined, NOW)).toBe('new')
    expect(statusOf(p('a', { seen: true })[1], NOW)).toBe('learning')
    expect(statusOf(p('a', { card: future })[1], NOW)).toBe('learning') // practised with mistakes
    expect(statusOf(p('a', { learned: true, card: future })[1], NOW)).toBe('learned')
    expect(statusOf(p('a', { learned: true, card: past })[1], NOW)).toBe('due')
  })

  it('counts learned / in progress / due and finds the next review', () => {
    const map = new Map<string, Progress>([
      p('l1', { learned: true, card: past }),
      p('l2', { seen: true }),
      p('l3', { card: future }),
      p('t1', { kind: 'trap', learned: true, card: future }),
    ])
    const s = courseStats(['l1', 'l2', 'l3', 'l4', 't1'], ['l1', 'l2', 'l3', 'l4'], map, NOW)
    expect(s).toMatchObject({ learned: 1, inProgress: 2, due: 1, practised: 3 })
    expect(s.nextDue).toEqual(future.due)
  })

  it('has no next review before anything was practised', () => {
    expect(courseStats(['l1'], ['l1'], new Map(), NOW)).toMatchObject({ due: 0, practised: 0, nextDue: null })
  })
})

describe('trap ↔ line linking', () => {
  const line = { id: 'l', chapter: 'c', name: '', moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'], sans: [], notes: [], games: 0 }
  const trap = (path: string[]) => ({ id: path.join(), chapter: 'c', kind: 'punish' as const, name: null, path, bad: 'x', safe: null, line: [], sans: [], drop: 0.5, games: 1 })
  it('links traps whose start position lies on the line', () => {
    const on = trap(['d2d4', 'd7d5', 'c2c4'])
    const off = trap(['d2d4', 'g8f6'])
    const atEnd = trap(['d2d4', 'd7d5', 'c2c4', 'e7e6']) // starts after the line ends: not part of it
    expect(trapsOfLine(line, [on, off, atEnd])).toEqual([on])
  })
})
