import { describe, expect, it } from 'vitest'
import { soundForSan } from '../board/sound'
import { addMove, clampPly, replay, type MoveInput } from './line'

const e4: MoveInput = { from: 'e2', to: 'e4' }
const e5: MoveInput = { from: 'e7', to: 'e5' }
const c5: MoveInput = { from: 'c7', to: 'c5' }
const nf3: MoveInput = { from: 'g1', to: 'f3' }

describe('line', () => {
  it('replays moves into SAN, UCI and FENs', () => {
    const plies = replay([e4, e5, nf3])
    expect(plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(plies.map((p) => p.uci)).toEqual(['e2e4', 'e7e5', 'g1f3'])
    expect(plies[0].fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
  })

  it('replays from a custom start and handles promotion', () => {
    const plies = replay([{ from: 'e7', to: 'e8', promotion: 'n' }], '8/4P3/8/8/8/8/k7/4K3 w - - 0 1')
    expect(plies[0].san).toBe('e8=N')
  })

  it('throws on an illegal move', () => {
    expect(() => replay([e5])).toThrow()
  })

  it('appends at the end of the line', () => {
    expect(addMove([e4], 1, e5)).toEqual([e4, e5])
  })

  it('keeps the rest of the line when the next move is replayed', () => {
    const moves = [e4, e5, nf3]
    expect(addMove(moves, 1, { ...e5 })).toBe(moves)
  })

  it('branches: a different move replaces everything after it', () => {
    expect(addMove([e4, e5, nf3], 1, c5)).toEqual([e4, c5])
  })

  it('treats a different promotion piece as a different move', () => {
    const q: MoveInput = { from: 'e7', to: 'e8', promotion: 'q' }
    expect(addMove([q], 0, { ...q, promotion: 'n' })).toEqual([{ ...q, promotion: 'n' }])
  })

  it('clamps navigation', () => {
    expect(clampPly(-1, 5)).toBe(0)
    expect(clampPly(9, 5)).toBe(5)
    expect(clampPly(3, 5)).toBe(3)
  })

  it('picks capture vs move sounds', () => {
    expect(soundForSan('exd5')).toBe('capture')
    expect(soundForSan('Nxf7+')).toBe('capture')
    expect(soundForSan('Nf3')).toBe('move')
    expect(soundForSan('O-O')).toBe('move')
  })
})
