/**
 * Opening "book" from the Lichess masters database (explorer.lichess.ovh/masters, no auth, CORS open).
 * A move counts as book when masters played it at least MIN_GAMES times from that position.
 */
const MASTERS = 'https://explorer.lichess.ovh/masters'
export const MIN_BOOK_GAMES = 5

export interface BookInfo {
  /** Number of leading plies that are book moves. */
  plies: number
  /** Name of the deepest named opening reached, e.g. "Queen's Gambit Declined". */
  opening?: { eco: string; name: string }
}

interface ExplorerMove {
  /** Matched by SAN: the explorer writes castling as king-takes-rook (e1h1), chess.js as e1g1. */
  san: string
  white: number
  draws: number
  black: number
  opening: { eco: string; name: string } | null
}

const cache = new Map<string, ExplorerMove[]>()

async function mastersMoves(fen: string, signal: AbortSignal): Promise<ExplorerMove[]> {
  const hit = cache.get(fen)
  if (hit) return hit
  const res = await fetch(`${MASTERS}?fen=${encodeURIComponent(fen)}&topGames=0&recentGames=0`, { signal })
  if (!res.ok) throw new Error(`Explorer HTTP ${res.status}`)
  const data = (await res.json()) as { moves?: ExplorerMove[] }
  const moves = Array.isArray(data.moves) ? data.moves : []
  cache.set(fen, moves)
  return moves
}

/**
 * Walks the game from the start while each move is a masters book move.
 * One request at a time (Lichess API etiquette); stops at the first non-book move.
 */
export async function findBook(fens: string[], sans: string[], signal: AbortSignal): Promise<BookInfo> {
  let opening: BookInfo['opening']
  for (let i = 0; i < sans.length; i++) {
    const move = (await mastersMoves(fens[i], signal)).find((m) => m.san === sans[i])
    if (!move || move.white + move.draws + move.black < MIN_BOOK_GAMES) return { plies: i, opening }
    if (move.opening) opening = move.opening
  }
  return { plies: sans.length, opening }
}
