import type { Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'

export type Promotion = 'q' | 'r' | 'b' | 'n'

export interface MoveInput {
  from: Key
  to: Key
  promotion?: Promotion
}

export interface Ply {
  san: string
  uci: string
  from: Key
  to: Key
  /** Position after this move. */
  fen: string
}

/** Replays moves into plies. Throws on an illegal move (callers validate before adding). */
export function replay(moves: MoveInput[], startFen?: string): Ply[] {
  const chess = new Chess(startFen)
  return moves.map((m) => {
    const r = chess.move(m)
    return { san: r.san, uci: r.lan, from: r.from as Key, to: r.to as Key, fen: chess.fen() }
  })
}

const sameMove = (a: MoveInput, b: MoveInput) =>
  a.from === b.from && a.to === b.to && (a.promotion ?? '') === (b.promotion ?? '')

/**
 * Plays `move` after `ply` moves. Replaying the existing next move keeps the rest of the line;
 * a different move replaces everything after it (like an analysis board).
 */
export function addMove(moves: MoveInput[], ply: number, move: MoveInput): MoveInput[] {
  const next = moves[ply]
  return next && sameMove(next, move) ? moves : [...moves.slice(0, ply), move]
}

/** Keeps a navigation target inside [0, length]. */
export const clampPly = (ply: number, length: number) => Math.max(0, Math.min(length, ply))
