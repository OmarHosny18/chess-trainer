/**
 * Blunder check: "you're about to play X — is it safe?" on positions from the user's own games.
 * Unsafe = a move Stockfish judged a mistake/blunder that has a punishing reply; safe = best/great/excellent.
 * Rounds mix both so the answer isn't always "unsafe".
 */
import type { UserMove } from './positions'

export const ROUND_SIZE = 10

export interface BlunderQuestion {
  move: UserMove
  unsafe: boolean
}

const isUnsafe = (m: UserMove) => (m.kind === 'blunder' || m.kind === 'mistake') && !!m.reply
const isSafe = (m: UserMove) => m.kind === 'best' || m.kind === 'great' || m.kind === 'excellent'

function shuffle<T>(xs: T[], random: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Up to half unsafe (as many as exist), the rest safe; shuffled. Empty when there are no unsafe moves. */
export function buildRound(moves: UserMove[], size = ROUND_SIZE, random = Math.random): BlunderQuestion[] {
  const unsafe = shuffle(moves.filter(isUnsafe), random).slice(0, Math.ceil(size / 2))
  if (!unsafe.length) return []
  const safe = shuffle(moves.filter(isSafe), random).slice(0, size - unsafe.length)
  return shuffle([...unsafe.map((move) => ({ move, unsafe: true })), ...safe.map((move) => ({ move, unsafe: false }))], random)
}
