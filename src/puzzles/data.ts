/** Puzzle data built by scripts/build-puzzles.ts (Lichess puzzle DB, CC0): 15 rating bands of 2,000. */

export interface PuzzleIndex {
  bands: { lo: number; hi: number; count: number; file: string }[]
  themes: Record<string, number>
  total: number
  source: string
  built: string
}

/** Compact row as stored: [id, fen, moves, rating, themes, openings] */
export type PuzzleRow = [string, string, string, number, string, string]

export interface Puzzle {
  id: string
  /** Position before the opponent's first move. */
  fen: string
  /** UCI; [0] = opponent's move, then solver / opponent alternately, solver last. */
  moves: string[]
  rating: number
  themes: string[]
  openings: string[]
}

export const fromRow = ([id, fen, moves, rating, themes, openings]: PuzzleRow): Puzzle => ({
  id,
  fen,
  moves: moves.split(' '),
  rating,
  themes: themes ? themes.split(' ') : [],
  openings: openings ? openings.split(' ') : [],
})

/** The solver is the side that does NOT move first in the FEN. */
export const solverSide = (p: Puzzle): 'w' | 'b' => (p.fen.split(' ')[1] === 'w' ? 'b' : 'w')

const cache = new Map<string, Promise<unknown>>()
function getJson<T>(url: string): Promise<T> {
  let p = cache.get(url) as Promise<T> | undefined
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${url} (HTTP ${r.status})`)
      return r.json() as Promise<T>
    })
    p.catch(() => cache.delete(url))
    cache.set(url, p)
  }
  return p
}

export const loadPuzzleIndex = () => getJson<PuzzleIndex>('/data/puzzles/index.json')

/** Loads (and caches) one rating band. File names come from our own index only. */
export async function loadBand(index: PuzzleIndex, i: number): Promise<Puzzle[]> {
  const band = index.bands[i]
  if (!band || !/^b\d{3,4}\.json$/.test(band.file)) throw new Error('Unknown puzzle band')
  return (await getJson<PuzzleRow[]>(`/data/puzzles/${band.file}`)).map(fromRow)
}

/** Bands overlapping a rating range. */
export const bandsFor = (index: PuzzleIndex, lo: number, hi: number) =>
  index.bands.flatMap((b, i) => (b.hi >= lo && b.lo <= hi ? [i] : []))

/** "hangingPiece" → "Hanging piece", "mateIn2" → "Mate in 2" */
export const themeLabel = (t: string) => {
  const s = t.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()
  return s[0].toUpperCase() + s.slice(1)
}

/** Picks a random puzzle whose id isn't excluded (null when none are left). */
export function pickRandom(puzzles: Puzzle[], exclude: Set<string>, random = Math.random): Puzzle | null {
  const pool = puzzles.filter((p) => !exclude.has(p.id))
  return pool.length ? pool[Math.floor(random() * pool.length)] : null
}
