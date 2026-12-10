import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { Key } from '@lichess-org/chessground/types'
import type { MoveInput, Promotion } from '../lib/line'

export const MAX_PGN_BYTES = 200_000

export interface ParsedGame {
  headers: Record<string, string>
  startFen: string
  moves: MoveInput[]
}

export class PgnError extends Error {}

/** Parses the first game of a PGN: headers + main line (variations, NAGs and comments are dropped). */
export function parsePgn(input: string): ParsedGame {
  if (input.length > MAX_PGN_BYTES) throw new PgnError('That PGN is too large (max 200 KB).')
  const text = firstGame(input.trim())
  if (!text) throw new PgnError('Paste a PGN first.')

  const chess = new Chess()
  try {
    chess.loadPgn(text)
  } catch (err) {
    throw new PgnError(`Couldn't read that PGN: ${err instanceof Error ? err.message : 'invalid format'}.`)
  }
  const history = chess.history({ verbose: true })
  if (history.length === 0) throw new PgnError('That PGN has no moves.')

  return {
    headers: chess.getHeaders(),
    startFen: history[0].before ?? DEFAULT_POSITION,
    moves: history.map((m) => ({ from: m.from as Key, to: m.to as Key, promotion: m.promotion as Promotion | undefined })),
  }
}

/** A paste of several games keeps only the first (chess.js rejects multi-game input). */
function firstGame(text: string) {
  const second = text.indexOf('[Event ', text.indexOf(']') + 1)
  const movesStart = text.search(/\n\s*\n/)
  return second > 0 && movesStart > 0 && second > movesStart ? text.slice(0, second).trim() : text
}
