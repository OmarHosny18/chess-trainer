import { Chess } from 'chess.js'
import type { MoveInput } from '../lib/line'

/**
 * A playable line: the user plays their side, the other side's moves are played for them.
 * Rules (shared with the opening trainer): a wrong move is rejected (board stays put),
 * after MAX_STRIKES wrong tries on the same move the correct arrow is shown.
 */
export const MAX_STRIKES = 2

export interface DrillState {
  startFen: string
  /** Full line in UCI (both sides). */
  line: string[]
  /** Moves of `line` already on the board. */
  index: number
  /** The side the user plays. */
  side: 'w' | 'b'
  /** Wrong tries on the current move. */
  strikes: number
  /** Total wrong moves in this run (for spaced repetition later). */
  mistakes: number
}

export type DrillResult = 'correct' | 'wrong' | 'complete'

export const newDrill = (startFen: string, line: string[], side: 'w' | 'b'): DrillState => ({
  startFen,
  line,
  index: 0,
  side,
  strikes: 0,
  mistakes: 0,
})

export function fenAt(d: DrillState, index = d.index): string {
  const chess = new Chess(d.startFen)
  for (const uci of d.line.slice(0, index)) chess.move(uciToMove(uci))
  return chess.fen()
}

export const sideToMove = (d: DrillState) => (fenAt(d).split(' ')[1] === 'b' ? 'b' : 'w')
export const isDone = (d: DrillState) => d.index >= d.line.length
export const isUserTurn = (d: DrillState) => !isDone(d) && sideToMove(d) === d.side
/** Show the arrow for the expected move after too many wrong tries. */
export const showsArrow = (d: DrillState) => isUserTurn(d) && d.strikes >= MAX_STRIKES
export const expected = (d: DrillState) => d.line[d.index]

export const uciToMove = (uci: string): MoveInput =>
  ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }) as MoveInput

const toUci = (m: MoveInput) => `${m.from}${m.to}${m.promotion ?? ''}`

/** The user's move. Correct → advance; wrong → stay, count a strike. */
export function tryMove(d: DrillState, move: MoveInput): { state: DrillState; result: DrillResult } {
  if (!isUserTurn(d)) return { state: d, result: 'wrong' }
  const want = expected(d)
  // A promotion without a chosen piece matches the expected one (queen by default otherwise).
  const got = toUci(move)
  if (got !== want && !(want.length === 5 && got === want.slice(0, 4) && !move.promotion)) {
    return { state: { ...d, strikes: d.strikes + 1, mistakes: d.mistakes + 1 }, result: 'wrong' }
  }
  const next = { ...d, index: d.index + 1, strikes: 0 }
  return { state: next, result: isDone(next) ? 'complete' : 'correct' }
}

/** Plays the other side's next move (call when it is not the user's turn). */
export function autoReply(d: DrillState): DrillState {
  if (isDone(d) || isUserTurn(d)) return d
  return { ...d, index: d.index + 1, strikes: 0 }
}
