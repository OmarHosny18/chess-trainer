import { winningChances, type Score } from '../engine/uci'
import { pvToSan } from '../lib/chess'
import type { Ply } from '../lib/line'
import type { PositionEval } from './analyzeGame'
import { gameAccuracy, judge, type Judgement, type Side } from './judge'

/** Display category of a move (own icons; bad ones follow Lichess, good ones the same win-chance scale). */
export type MoveKind = 'book' | 'great' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'

export const MOVE_KINDS: MoveKind[] = ['book', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder']

/** Win-chance loss (Lichess [-1, 1] scale) below which a non-best move is Excellent; other unjudged moves
 * (loss < 0.1, the Lichess inaccuracy line) are Good. */
export const EXCELLENT_MAX_LOSS = 0.04
/**
 * Great = the only good move: the 2nd-best loses this much (a Lichess "mistake").
 * ponytail: captures are excluded — at club level almost every forced recapture/free piece is an "only move"
 * and flagging them all is noise. Upgrade path: detect real sacrifices (Brilliant) and outcome-changing moves.
 */
export const GREAT_MIN_GAP = 0.2

export interface MoveReview {
  kind: MoveKind
  judgement: Judgement | null
  /** Engine's best move (SAN) from the position before this move, when it differs from the move played. */
  bestSan?: string
  bestUci?: string
  /** Best line from the position before this move, in SAN. */
  bestLine: string[]
  /** Lichess "learn from your mistakes" candidate (eval swing > 0.1 povDiff, or a lost short mate). */
  learnable: boolean
}

export interface GameReview {
  moves: (MoveReview | null)[]
  accuracy: { w: number; b: number } | null
  counts: Record<Side, Record<MoveKind, number>>
}

/** How much the mover's win chance (Lichess [-1, 1] scale) drops from score `a` to score `b`. */
const loss = (a: Score, b: Score, mover: Side) => (mover === 'w' ? 1 : -1) * (winningChances(a) - winningChances(b))

const zero = () => Object.fromEntries(MOVE_KINDS.map((k) => [k, 0])) as Record<MoveKind, number>

export const sideOfPly = (index: number, startSide: Side): Side =>
  (index % 2 === 0) === (startSide === 'w') ? 'w' : 'b'

/**
 * Builds the review for every move whose before/after positions are evaluated.
 * `evals[i]` = eval of the position after i moves (evals[0] = start position).
 */
export function reviewGame(
  plies: Ply[],
  evals: (PositionEval | undefined)[],
  startFen: string,
  startSide: Side,
  bookPlies = 0,
): GameReview {
  const counts = { w: zero(), b: zero() }
  const judgements: (Judgement | null)[] = []
  const moves = plies.map((ply, i): MoveReview | null => {
    const before = evals[i]
    const after = evals[i + 1]
    if (!before || !after) return null
    const side = sideOfPly(i, startSide)
    const judgement = judge(before.score, after.score, side)
    judgements[i] = judgement

    const fenBefore = i === 0 ? startFen : plies[i - 1].fen
    const bestUci = before.best && before.best !== ply.uci ? before.best : undefined
    const bestLine = before.pv.length ? pvToSan(fenBefore, before.pv, 8) : []
    // lila nodeFinder.evalSwings: |povDiff| > 0.1, i.e. win-chance swing > 0.2, or a mate ≤ 3 thrown away
    const swing = Math.abs(winningChances(after.score) - winningChances(before.score)) / 2
    const lostShortMate = 'mate' in before.score && !('mate' in after.score) && Math.abs(before.score.mate) <= 3

    const opponentErred = judgements[i - 1] === 'mistake' || judgements[i - 1] === 'blunder'
    const kind: MoveKind =
      i < bookPlies
        ? 'book'
        : judgement && judgement !== 'inaccuracy' && opponentErred
          ? 'miss'
          : judgement
            ? judgement
            : !bestUci
              ? before.second && !ply.san.includes('x') && loss(before.score, before.second, side) >= GREAT_MIN_GAP
                ? 'great'
                : 'best'
              : loss(before.score, after.score, side) < EXCELLENT_MAX_LOSS
                ? 'excellent'
                : 'good'
    counts[side][kind]++
    return {
      kind,
      judgement,
      bestUci,
      bestSan: bestUci ? bestLine[0] : undefined,
      bestLine,
      learnable: !!bestUci && (swing > 0.1 || lostShortMate),
    }
  })

  const complete = evals.length === plies.length + 1 && evals.every(Boolean)
  return { moves, counts, accuracy: complete ? gameAccuracy(evals.map((e) => e!.score), startSide) : null }
}

/**
 * Lichess retrospect acceptance (ui/analyse/src/retrospect/retroCtrl.ts): a found move is good when
 * povDiff(mover, newEval, evalBeforeMistake) > -0.04, i.e. it loses < 0.08 win chance.
 */
export function isGoodEnough(evalBefore: PositionEval, evalAfterTry: PositionEval, mover: Side): boolean {
  const pov = mover === 'w' ? 1 : -1
  const diff = (pov * (winningChances(evalAfterTry.score) - winningChances(evalBefore.score))) / 2
  return diff > -0.04
}
