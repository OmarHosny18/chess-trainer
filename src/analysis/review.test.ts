import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Score } from '../engine/uci'
import { replay, type MoveInput } from '../lib/line'
import type { PositionEval } from './analyzeGame'
import { isGoodEnough, reviewGame, sideOfPly } from './review'

const START = new Chess().fen()
const ev = (score: Score, best?: string, pv: string[] = best ? [best] : []): PositionEval => ({ score, depth: 18, best, pv })
const moves = (...uci: string[]): MoveInput[] => uci.map((u) => ({ from: u.slice(0, 2), to: u.slice(2, 4) }) as MoveInput)

describe('reviewGame', () => {
  // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
  const plies = replay(moves('e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'))
  const evals = [
    ev({ cp: 30 }, 'e2e4'),
    ev({ cp: 30 }, 'e7e5'),
    ev({ cp: 30 }, 'd1h5'),
    ev({ cp: 0 }, 'b8c6'),
    ev({ cp: 20 }, 'f1c4'),
    ev({ cp: 30 }, 'g7g6', ['g7g6', 'h5f3']),
    ev({ mate: 1 }, 'h5f7'),
    { score: { mate: 1 }, depth: 0, pv: [], terminal: 'checkmate' } as PositionEval,
  ]

  it('labels the move that allowed mate a blunder and names the best move', () => {
    const r = reviewGame(plies, evals, START, 'w')
    const nf6 = r.moves[5]!
    expect(nf6.judgement).toBe('blunder')
    expect(nf6.bestSan).toBe('g6')
    expect(nf6.bestLine).toEqual(['g6', 'Qf3'])
    expect(nf6.learnable).toBe(true)
    expect(r.counts.b.blunder).toBe(1)
    expect(r.counts.w).toMatchObject({ inaccuracy: 0, mistake: 0, blunder: 0, miss: 0, best: 4 })
    expect(nf6.kind).toBe('blunder')
  })

  it('does not suggest a "best" move when the played move was the best', () => {
    const r = reviewGame(plies, evals, START, 'w')
    expect(r.moves[0]!.bestSan).toBeUndefined()
    expect(r.moves[0]!.learnable).toBe(false)
  })

  it('computes accuracy only when every position is evaluated', () => {
    expect(reviewGame(plies, evals, START, 'w').accuracy).not.toBeNull()
    const partial = evals.slice(0, 4)
    const r = reviewGame(plies, partial, START, 'w')
    expect(r.accuracy).toBeNull()
    expect(r.moves[2]).not.toBeNull()
    expect(r.moves[3]).toBeNull() // after-position not evaluated yet
  })

  it('maps move index to side, including games that start with Black to move', () => {
    expect(sideOfPly(0, 'w')).toBe('w')
    expect(sideOfPly(1, 'w')).toBe('b')
    expect(sideOfPly(0, 'b')).toBe('b')
  })
})

describe('isGoodEnough (Lichess retrospect: povDiff > -0.04)', () => {
  // Real Stockfish numbers from the user's game (position before 7.Be2): best Bd2 +33, a3 +13, Be2 -323
  const before = ev({ cp: 34 })
  it('accepts near-best alternatives', () => {
    expect(isGoodEnough(before, ev({ cp: 33 }), 'w')).toBe(true)
    expect(isGoodEnough(before, ev({ cp: 13 }), 'w')).toBe(true)
  })
  it('rejects clearly worse moves', () => {
    expect(isGoodEnough(before, ev({ cp: -323 }), 'w')).toBe(false)
    expect(isGoodEnough(before, ev({ cp: -20 }), 'w')).toBe(false)
  })
  it('works from Black’s side', () => {
    expect(isGoodEnough(ev({ cp: -50 }), ev({ cp: -40 }), 'b')).toBe(true)
    expect(isGoodEnough(ev({ cp: -50 }), ev({ cp: 200 }), 'b')).toBe(false)
  })
})

describe('move kinds', () => {
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4?? 4.Nxe5? Qg5 (illustrative evals, White POV)
  const plies = replay(moves('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6d4', 'f3e5', 'd8g5'))
  const evals = [
    ev({ cp: 30 }, 'e2e4'),
    ev({ cp: 30 }, 'e7e5'),
    ev({ cp: 30 }, 'g1f3', ['g1f3']),
    ev({ cp: 30 }, 'b8c6'),
    { ...ev({ cp: 30 }, 'f1c4'), second: { cp: -200 } }, // only good move… but it's quiet? (Bc4 is quiet) → great
    ev({ cp: 35 }, 'g8f6'),
    ev({ cp: 300 }, 'f3d4'), // after Nd4?? White should take on d4
    ev({ cp: 0 }, 'd8g5'), // after Nxe5? (a miss) — Black is fine again
    ev({ cp: 0 }),
  ]

  it('book → best/great → blunder → miss', () => {
    const r = reviewGame(plies, evals, START, 'w', 2)
    expect(r.moves.map((m) => m?.kind)).toEqual(['book', 'book', 'best', 'best', 'great', 'blunder', 'miss', 'best'])
    expect(r.counts.w.miss).toBe(1)
    expect(r.counts.b.blunder).toBe(1)
  })

  it('a capture is never "great" (forced recaptures would flood the review)', () => {
    const p = replay(moves('e2e4', 'd7d5', 'e4d5'))
    const e = [ev({ cp: 30 }, 'e2e4'), ev({ cp: 60 }, 'd7d5'), { ...ev({ cp: 60 }, 'e4d5'), second: { cp: -200 } }, ev({ cp: 60 })]
    expect(reviewGame(p, e, START, 'w').moves[2]?.kind).toBe('best')
  })

  it('excellent vs good by win-chance loss', () => {
    const p = replay(moves('e2e4', 'e7e5'))
    const small = [ev({ cp: 30 }, 'd2d4'), ev({ cp: 20 }), ev({ cp: 20 })] // e4 loses ~0.02
    const medium = [ev({ cp: 30 }, 'd2d4'), ev({ cp: -10 }), ev({ cp: -10 })] // e4 loses ~0.07
    expect(reviewGame(p, small, START, 'w').moves[0]?.kind).toBe('excellent')
    expect(reviewGame(p, medium, START, 'w').moves[0]?.kind).toBe('good')
  })
})
