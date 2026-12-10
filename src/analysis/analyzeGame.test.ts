import { describe, expect, it, vi } from 'vitest'
import type { Engine } from '../engine/stockfish'
import type { EngineLine } from '../engine/uci'
import { analyzePositions, terminalEval } from './analyzeGame'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const MATED = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
const STALEMATE = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'

/** Fake engine: every position scores +25 for the side to move, best move "a1a1". */
function fakeEngine(onAnalyze?: (fen: string) => void) {
  return {
    analyze: vi.fn(async (fen: string, _o: unknown, onInfo: (l: EngineLine) => void) => {
      onAnalyze?.(fen)
      onInfo({ multipv: 1, depth: 12, score: { cp: 25 }, pv: ['a1a1'] })
      return 'a1a1'
    }),
    stop: vi.fn(),
  } as unknown as Engine
}

describe('terminalEval', () => {
  it('scores checkmate for the winner without the engine', () => {
    expect(terminalEval(MATED)).toMatchObject({ score: { mate: 1 }, terminal: 'checkmate' }) // black is mated → White wins
  })
  it('scores stalemate as a draw', () => {
    expect(terminalEval(STALEMATE)).toMatchObject({ score: { cp: 0 }, terminal: 'draw' })
  })
  it('returns null for a live position', () => {
    expect(terminalEval(START)).toBeNull()
  })
})

describe('analyzePositions', () => {
  it('evaluates in order, converts to White POV and skips the engine for mate', async () => {
    const engine = fakeEngine()
    const got: [number, number | undefined][] = []
    await analyzePositions(engine, [START, AFTER_E4, MATED], 12, (i, ev) => got.push([i, 'cp' in ev.score ? ev.score.cp : undefined]), new AbortController().signal)
    expect(got).toEqual([
      [0, 25],
      [1, -25], // Black to move: +25 for Black = -25 for White
      [2, undefined], // mate, no engine call
    ])
    expect(engine.analyze).toHaveBeenCalledTimes(2)
  })

  it('stops when aborted', async () => {
    const ctrl = new AbortController()
    const engine = fakeEngine(() => ctrl.abort())
    const onEval = vi.fn()
    await analyzePositions(engine, [START, AFTER_E4], 12, onEval, ctrl.signal)
    expect(onEval).not.toHaveBeenCalled()
    expect(engine.stop).toHaveBeenCalled()
  })
})
