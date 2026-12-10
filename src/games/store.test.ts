import { describe, expect, it } from 'vitest'
import type { PositionEval } from '../analysis/analyzeGame'
import { buildSavedAnalysis } from './store'

const PGN = '[White "Somebody"]\n[Black "OmarH0sny"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
const ev = (cp: number, best: string, pv: string[] = [best]): PositionEval => ({ score: { cp }, depth: 14, best, pv })

describe('buildSavedAnalysis', () => {
  it('stores evals with shortened engine lines and a list summary', () => {
    const long = ['g7g6', 'h5f3', 'g8f6', 'b1c3', 'f8g7', 'd2d3', 'e8g8', 'c1g5', 'h7h6', 'g5f6', 'g7f6', 'c3d5']
    const evals: PositionEval[] = [
      ev(30, 'e2e4'),
      ev(30, 'e7e5'),
      ev(30, 'd1h5'),
      ev(0, 'b8c6'),
      ev(20, 'f1c4'),
      ev(30, 'g7g6', long),
      { score: { mate: 1 }, depth: 14, best: 'h5f7', pv: ['h5f7'] },
      { score: { mate: 1 }, depth: 0, pv: [], terminal: 'checkmate' },
    ]
    const saved = buildSavedAnalysis(PGN, evals, { plies: 2, opening: { eco: 'C20', name: "King's Pawn Game" } }, 14)
    expect(saved.depth).toBe(14)
    expect(saved.evals).toHaveLength(8)
    expect(saved.evals[5].pv).toHaveLength(10) // trimmed
    expect(saved.counts.b.blunder).toBe(1) // 3...Nf6?? allowed mate
    expect(saved.counts.w.book).toBe(1) // 1.e4 (first 2 plies are book)
    expect(saved.accuracy).not.toBeNull()
    expect(saved.at).toBeGreaterThan(0)
  })
})
