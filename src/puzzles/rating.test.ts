import { describe, expect, it } from 'vitest'
import { fromRow, solverSide, themeLabel, pickRandom } from './data'
import { expectedScore, targetRange, updateRating } from './rating'

describe('puzzle rating (Elo)', () => {
  it('expected score is 0.5 at equal ratings and symmetric', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5)
    expect(expectedScore(1200, 1000) + expectedScore(1000, 1200)).toBeCloseTo(1)
  })

  it('solving gains, failing loses; harder puzzles move it more; provisional K is bigger', () => {
    expect(updateRating(1000, 1000, true, 0)).toBe(1020) // K 40 × 0.5
    expect(updateRating(1000, 1000, false, 0)).toBe(980)
    expect(updateRating(1000, 1000, true, 50)).toBe(1010) // K 20
    expect(updateRating(1000, 1400, true, 50) - 1000).toBeGreaterThan(updateRating(1000, 600, true, 50) - 1000)
  })

  it('stays within bounds and targets ±100 inside the 500–2000 data', () => {
    expect(updateRating(400, 2000, false, 0)).toBe(400)
    expect(targetRange(1000)).toEqual([900, 1100])
    expect(targetRange(520)).toEqual([500, 620])
    expect(targetRange(1950)).toEqual([1850, 2000])
  })
})

describe('puzzle data helpers', () => {
  const p = fromRow(['0000D', '5rk1/1p3ppp/pq3b2/8/8/1P1Q1N2/P4PPP/3R2K1 w - - 2 27', 'd3d6 f8d8 d6d8 f6d8', 1460, 'advantage endgame short', ''])
  it('parses rows; the solver is the side not moving first', () => {
    expect(p.moves).toHaveLength(4)
    expect(p.themes).toEqual(['advantage', 'endgame', 'short'])
    expect(solverSide(p)).toBe('b')
  })
  it('labels themes', () => {
    expect(themeLabel('hangingPiece')).toBe('Hanging piece')
    expect(themeLabel('mateIn2')).toBe('Mate in 2')
    expect(themeLabel('fork')).toBe('Fork')
  })
  it('picks random unseen puzzles', () => {
    const q = { ...p, id: 'other' }
    expect(pickRandom([p, q], new Set(['0000D']), () => 0)?.id).toBe('other')
    expect(pickRandom([p], new Set(['0000D']))).toBeNull()
  })
})
