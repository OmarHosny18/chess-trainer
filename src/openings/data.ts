/** Opening course data built by scripts/build-openings.ts (Lichess club games + Stockfish). */

export interface CourseSummary {
  id: string
  name: string
  side: 'w' | 'b'
  chapters: number
  lines: number
  traps: number
  previewFen: string
}

export interface Chapter {
  id: string
  name: string
  root: string
  lichessName: string | null
}

export interface OpeningLine {
  id: string
  chapter: string
  name: string
  /** UCI moves from the initial position. */
  moves: string[]
  sans: string[]
  /** [ply, "ECO · Opening name"] where the Lichess opening list names the position. */
  notes: [number, string][]
  games: number
}

export interface OpeningTrap {
  id: string
  chapter: string
  /** punish: the opponent's popular mistake, you find the punishment. avoid: your popular mistake. */
  kind: 'punish' | 'avoid'
  name: string | null
  path: string[]
  bad: string
  safe: string | null
  line: string[]
  sans: string[]
  /** Win-chance drop of the bad move (Lichess [-1, 1] scale). */
  drop: number
  games: number
}

export interface Course {
  id: string
  name: string
  side: 'w' | 'b'
  chapters: Chapter[]
  lines: OpeningLine[]
  traps: OpeningTrap[]
  source: { explorer: string; engine: string; names: string; built: string }
}

const cache = new Map<string, Promise<unknown>>()

function getJson<T>(url: string): Promise<T> {
  let p = cache.get(url) as Promise<T> | undefined
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${url} (HTTP ${r.status})`)
      return r.json() as Promise<T>
    })
    p.catch(() => cache.delete(url)) // allow a retry after a failure
    cache.set(url, p)
  }
  return p
}

const SAFE_ID = /^[a-z0-9-]{1,40}$/

export const loadIndex = () => getJson<CourseSummary[]>('/data/openings/index.json')

export function loadCourse(id: string) {
  // The id comes from the URL: only known-safe slugs reach fetch.
  if (!SAFE_ID.test(id)) return Promise.reject(new Error('Unknown course'))
  return getJson<Course>(`/data/openings/${id}.json`)
}

/** A trap belongs to a line when the line passes through the trap's starting position. */
export const trapsOfLine = (line: OpeningLine, traps: OpeningTrap[]) =>
  traps.filter((t) => t.path.length < line.moves.length && t.path.every((m, i) => line.moves[i] === m))

/** Traps that no line of the course passes through (shown separately per chapter). */
export const unlinkedTraps = (course: Course) => course.traps.filter((t) => !course.lines.some((l) => trapsOfLine(l, [t]).length))
