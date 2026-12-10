import { describe, expect, it } from 'vitest'
import type { PositionEval } from '../analysis/analyzeGame'
import type { StoredGame } from '../games/chesscom'
import { buildSavedAnalysis } from '../games/store'
import type { Course } from '../openings/data'
import { isTrainableMistake, phaseOf, userMoves } from './positions'
import { buildRepertoire, findDeviation, groupDeviations } from './repertoire'

// 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7# — the user is Black
const PGN = '[White "Opponent"]\n[Black "OmarH0sny"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
const ev = (cp: number, best: string, pv: string[] = [best]): PositionEval => ({ score: { cp }, depth: 14, best, pv })
const EVALS: PositionEval[] = [
  ev(30, 'e2e4'),
  ev(30, 'e7e5'),
  ev(30, 'd1h5'),
  ev(0, 'b8c6'),
  ev(20, 'f1c4'),
  ev(30, 'g7g6', ['g7g6', 'h5f3', 'g8f6']),
  { score: { mate: 1 }, depth: 14, best: 'h5f7', pv: ['h5f7'] },
  { score: { mate: 1 }, depth: 0, pv: [], terminal: 'checkmate' },
]

const game = (over: Partial<StoredGame> = {}): StoredGame => ({
  id: 'g1',
  url: 'https://www.chess.com/game/live/1',
  endTime: 1_765_000_000_000,
  timeClass: 'rapid',
  timeControl: '600',
  rated: true,
  white: { name: 'Opponent', rating: 950, result: 'win' },
  black: { name: 'OmarH0sny', rating: 960, result: 'checkmated' },
  userSide: 'b',
  outcome: 'loss',
  opening: null,
  pgn: PGN,
  analysis: buildSavedAnalysis(PGN, EVALS, null, 14),
  ...over,
})

describe('userMoves', () => {
  it('lists only the user’s moves with best move, engine line and the opponent’s punishing reply', () => {
    const moves = userMoves(game())
    expect(moves.map((m) => m.played.san)).toEqual(['e5', 'Nc6', 'Nf6'])
    const nf6 = moves[2]
    expect(nf6).toMatchObject({ id: 'g1:5', ply: 5, moveNumber: 3, side: 'b', kind: 'blunder', best: { uci: 'g7g6', san: 'g6' }, reply: 'h5f7', opponent: 'Opponent' })
    expect(nf6.bestPv).toEqual(['g7g6', 'h5f3', 'g8f6'])
    expect(isTrainableMistake(nf6)).toBe(true)
    expect(isTrainableMistake(moves[0])).toBe(false)
  })

  it('is empty for games without a complete analysis', () => {
    expect(userMoves(game({ analysis: undefined }))).toEqual([])
    expect(userMoves(game({ analysis: { ...game().analysis!, evals: EVALS.slice(0, 3) } }))).toEqual([])
  })

  it('classifies the game phase', () => {
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1)).toBe('opening')
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 20)).toBe('middlegame')
    expect(phaseOf('4k3/8/8/8/8/8/4P3/R3K2R w KQ - 0 40', 40)).toBe('endgame')
  })
})

describe('repertoire check', () => {
  const course = (id: string, side: 'w' | 'b', sans: string[], moves: string[]): Course => ({
    id,
    name: id,
    side,
    chapters: [{ id: 'c', name: 'c', root: '', lichessName: null }],
    lines: [{ id: `${id}-l1`, chapter: 'c', name: `${id} line`, moves, sans, notes: [], games: 1 }],
    traps: [],
    source: { explorer: '', engine: '', names: '', built: '' },
  })
  // Black repertoire vs 1.e4: 1...c6 2.d4 d5 (Caro-Kann)
  const caro = course('caro', 'b', ['e4', 'c6', 'd4', 'd5'], ['e2e4', 'c7c6', 'd2d4', 'd7d5'])
  const rep = buildRepertoire([caro])

  it('maps the user’s turns only', () => {
    expect(rep.size).toBe(2) // after 1.e4 and after 2.d4
  })

  it('finds the first move where the user left the repertoire', () => {
    const d = findDeviation(game(), rep)! // the user answered 1.e4 with 1...e5 instead of 1...c6
    expect(d).toMatchObject({ ply: 1, moveNumber: 1, played: 'e5', expected: { san: 'c6', courseId: 'caro', lineId: 'caro-l1' } })
  })

  it('returns null when the user followed the repertoire or the game left it on the opponent’s move', () => {
    const followed = game({ pgn: '1. e4 c6 2. d4 d5 3. e5 Bf5 *' })
    expect(findDeviation(followed, rep)).toBeNull() // after 3.e5 the repertoire has no move → stop
    const opponentFirst = game({ pgn: '1. d4 d5 *' })
    expect(findDeviation(opponentFirst, rep)).toBeNull()
  })

  it('groups repeated habits, most frequent first', () => {
    const d = findDeviation(game(), rep)!
    const g = groupDeviations([d, { ...d, gameId: 'g2', endTime: d.endTime + 1 }])
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ count: 2, played: 'e5', gameIds: ['g1', 'g2'] })
  })
})

describe('mistake records and queue', () => {
  it('every attempt schedules; clean pushes out, failure brings back soon', async () => {
    const { applyMistakeAttempt } = await import('./mistakes')
    const now = new Date('2026-12-10T10:00:00Z')
    const failed = applyMistakeAttempt(undefined, 'g1:5', { mistakes: 1, hints: 0, revealed: false }, now)
    expect(failed).toMatchObject({ attempts: 1, solved: 0 })
    expect(failed.due! - now.getTime()).toBeLessThan(60 * 60_000)
    const clean = applyMistakeAttempt(undefined, 'g1:5', { mistakes: 0, hints: 0, revealed: false }, now)
    expect(clean.solved).toBe(1)
    expect(clean.due!).toBeGreaterThan(failed.due!)
  })

  it('queues due mistakes first, then new ones from the newest games', async () => {
    const { mistakeQueue } = await import('./mistakes')
    const base = userMoves(game())[2] // the Nf6 blunder
    const older = { ...base, id: 'old:5', endTime: 1 }
    const newer = { ...base, id: 'new:5', endTime: 2 }
    const due = { ...base, id: 'due:5', endTime: 0 }
    const records = new Map([['due:5', { id: 'due:5', attempts: 1, solved: 0, lastAt: 0, due: 10 }]])
    expect(mistakeQueue([older, newer, due], records, 100).map((m) => m.id)).toEqual(['due:5', 'new:5', 'old:5'])
    // a mistake scheduled for later is neither due nor new
    expect(mistakeQueue([due], new Map([['due:5', { ...records.get('due:5')!, due: 1000 }]]), 100)).toEqual([])
  })
})

describe('blunder check rounds', () => {
  it('mixes unsafe moves (with a punishing reply) and safe ones', async () => {
    const { buildRound } = await import('./blunderCheck')
    const [e5, nc6, nf6] = userMoves(game())
    const safeMoves = Array.from({ length: 8 }, (_, i) => ({ ...e5, id: `s${i}`, kind: 'best' as const }))
    const round = buildRound([nf6, nc6, ...safeMoves], 10, () => 0.3)
    expect(round.filter((q) => q.unsafe).map((q) => q.move.id)).toEqual(['g1:5'])
    expect(round).toHaveLength(10) // 1 unsafe + 9 safe (Nc6 was the engine best too)
    expect(round.every((q) => q.unsafe === (q.move.kind === 'blunder'))).toBe(true)
  })

  it('is empty without any unsafe move', async () => {
    const { buildRound } = await import('./blunderCheck')
    expect(buildRound(userMoves(game()).slice(0, 2))).toEqual([])
  })
})
