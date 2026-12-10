/**
 * The user's moves from analysed chess.com games, with everything the personal trainers need:
 * position before/after, the move's kind, the engine's best move + line, and the opponent's punishing reply.
 * All of it comes from the saved Stockfish analysis (no engine runs here).
 */
import { Chess } from 'chess.js'
import type { PositionEval } from '../analysis/analyzeGame'
import { parsePgn } from '../analysis/pgn'
import { reviewGame, type MoveKind } from '../analysis/review'
import type { StoredGame } from '../games/chesscom'
import { replay } from '../lib/line'

export type Phase = 'opening' | 'middlegame' | 'endgame'

export interface UserMove {
  /** `${gameId}:${ply}` — stable across syncs. */
  id: string
  gameId: string
  /** Index of the move in the game (0 = first move). */
  ply: number
  moveNumber: number
  side: 'w' | 'b'
  fenBefore: string
  fenAfter: string
  played: { uci: string; san: string }
  kind: MoveKind
  /** Engine best from fenBefore (when different from the move played). */
  best?: { uci: string; san: string }
  /** Engine line from fenBefore (UCI, starts with the best move). */
  bestPv: string[]
  /** Engine's best reply for the opponent after the move played (the punishment of a bad move). */
  reply?: string
  evalBefore: PositionEval
  evalAfter: PositionEval
  phase: Phase
  endTime: number
  opponent: string
}

const VALUES: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 }

/**
 * ponytail: phase heuristic — endgame when the non-pawn material of both sides is ≤ 26 points
 * (e.g. two rooks + two minors), opening up to move 12, middlegame otherwise.
 * Upgrade path: Lichess's Divider (scalachess) if the split matters more.
 */
export function phaseOf(fen: string, moveNumber: number): Phase {
  const board = fen.split(' ')[0]
  let material = 0
  for (const ch of board) material += VALUES[ch.toLowerCase()] ?? 0
  if (material <= 26) return 'endgame'
  return moveNumber <= 12 ? 'opening' : 'middlegame'
}

/** Every move the user made in one analysed game (empty if the game has no complete analysis). */
export function userMoves(game: StoredGame): UserMove[] {
  const a = game.analysis
  if (!a) return []
  const parsed = parsePgn(game.pgn)
  const plies = replay(parsed.moves, parsed.startFen)
  if (a.evals.length !== plies.length + 1) return []
  const startSide = parsed.startFen.split(' ')[1] === 'b' ? 'b' : 'w'
  const review = reviewGame(plies, a.evals, parsed.startFen, startSide, a.book?.plies ?? 0)
  const fens = [parsed.startFen, ...plies.map((p) => p.fen)]
  const startMove = Number(parsed.startFen.split(' ')[5]) || 1
  const opponent = (game.userSide === 'w' ? game.black : game.white).name

  return plies.flatMap((p, i): UserMove[] => {
    const side = fens[i].split(' ')[1] === 'b' ? 'b' : 'w'
    const r = review.moves[i]
    if (side !== game.userSide || !r) return []
    const moveNumber = startMove + Math.floor((i + (startSide === 'b' ? 1 : 0)) / 2)
    const after = a.evals[i + 1]
    return [
      {
        id: `${game.id}:${i}`,
        gameId: game.id,
        ply: i,
        moveNumber,
        side,
        fenBefore: fens[i],
        fenAfter: fens[i + 1],
        played: { uci: p.uci, san: p.san },
        kind: r.kind,
        best: r.bestUci ? { uci: r.bestUci, san: r.bestSan ?? r.bestUci } : undefined,
        bestPv: a.evals[i].pv,
        reply: after.terminal ? undefined : after.best,
        evalBefore: a.evals[i],
        evalAfter: after,
        phase: phaseOf(fens[i], moveNumber),
        endTime: game.endTime,
        opponent,
      },
    ]
  })
}

export const BAD_KINDS: ReadonlySet<MoveKind> = new Set(['mistake', 'blunder', 'miss'])
export const SAFE_KINDS: ReadonlySet<MoveKind> = new Set(['best', 'great', 'excellent', 'good'])

/** Mistakes worth training: bad moves where the engine knows a better one. */
export const isTrainableMistake = (m: UserMove) => BAD_KINDS.has(m.kind) && !!m.best

/** SAN of a UCI move in a position ("" if illegal). */
export function sanOf(fen: string, uci: string) {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  } catch {
    return ''
  }
}
