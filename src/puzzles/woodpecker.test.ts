import { describe, expect, it } from 'vitest'
import type { PuzzleRow } from './data'
import { advance, createSet, formatDuration, isWoodpeckerSet } from './woodpecker'

const rows: PuzzleRow[] = Array.from({ length: 10 }, (_, i) => [`p${i}xxx`, 'fen', 'a1a2 a2a3', 1000 + i, '', ''])

describe('woodpecker', () => {
  it('creates a shuffled fixed-size set', () => {
    const set = createSet(rows, 0, () => 0.5, 3)
    expect(set.rows).toHaveLength(3)
    expect(set).toMatchObject({ pos: 0, cycle: 1, history: [] })
    expect(new Set(set.rows.map((r) => r[0])).size).toBe(3)
  })

  it('walks the set and closes a cycle with its time and score', () => {
    let set = createSet(rows, 0, Math.random, 3)
    set = advance(set, true, 10_000, 1)
    set = advance(set, false, 20_000, 2)
    expect(set).toMatchObject({ pos: 2, solvedThisCycle: 1, cycleMs: 30_000 })
    set = advance(set, true, 5_000, 3)
    expect(set).toMatchObject({ pos: 0, cycle: 2, solvedThisCycle: 0, cycleMs: 0 })
    expect(set.history).toEqual([{ cycle: 1, ms: 35_000, solved: 2, total: 3 }])
  })

  it('validates stored values and formats durations', () => {
    expect(isWoodpeckerSet(null)).toBe(true)
    expect(isWoodpeckerSet(createSet(rows, 0))).toBe(true)
    expect(isWoodpeckerSet({ rows: 'x' })).toBe(false)
    expect(formatDuration(65_000)).toBe('1:05')
    expect(formatDuration(3_750_000)).toBe('1:02:30')
  })
})
