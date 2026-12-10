/**
 * Chess.com Published-Data API (https://api.chess.com/pub, public, CORS open).
 * Everything coming back is untrusted: validated field by field before it's stored.
 */
import type { MoveKind } from '../analysis/review'
import type { PositionEval } from '../analysis/analyzeGame'
import type { BookInfo } from '../analysis/book'
import { isUsername } from '../app/settings'

export const API = 'https://api.chess.com/pub/player'
export const MAX_PGN = 200_000

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily'
export type Outcome = 'win' | 'loss' | 'draw'
const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily']
/** chess.com result codes that mean a draw (everything else that isn't "win" is a loss). */
const DRAW_CODES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

export interface Player {
  name: string
  rating: number
  result: string
}

/** Saved full-game analysis (evals of every position + book), restored without re-running the engine. */
export interface SavedAnalysis {
  depth: number
  evals: PositionEval[]
  book: BookInfo | null
  at: number
  /** Summary for the game list. */
  accuracy: { w: number; b: number } | null
  counts: Record<'w' | 'b', Record<MoveKind, number>>
}

export interface StoredGame {
  /** chess.com game uuid */
  id: string
  url: string
  /** ms since epoch */
  endTime: number
  timeClass: TimeClass
  timeControl: string
  rated: boolean
  white: Player
  black: Player
  /** Which side the synced user played. */
  userSide: 'w' | 'b'
  outcome: Outcome
  /** Opening name from chess.com's ECO link, e.g. "Queens Pawn Opening Symmetrical Variation". */
  opening: string | null
  pgn: string
  analysis?: SavedAnalysis
}

export interface ArchiveRef {
  url: string
  year: number
  month: number
}

export const archiveListUrl = (username: string) => {
  if (!isUsername(username)) throw new Error('Invalid username')
  return `${API}/${username.toLowerCase()}/games/archives`
}

const ARCHIVE_RE = /^https:\/\/api\.chess\.com\/pub\/player\/([a-z0-9_-]{3,25})\/games\/(\d{4})\/(\d{2})$/

/** Only archive URLs of exactly this player are kept (never follow arbitrary URLs from a response). */
export function parseArchiveList(json: unknown, username: string): ArchiveRef[] {
  const list = (json as { archives?: unknown })?.archives
  if (!Array.isArray(list)) throw new Error('Unexpected response from Chess.com (archives)')
  const me = username.toLowerCase()
  return list.flatMap((u) => {
    const m = typeof u === 'string' ? ARCHIVE_RE.exec(u) : null
    return m && m[1] === me ? [{ url: u as string, year: Number(m[2]), month: Number(m[3]) }] : []
  })
}

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.length <= max ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function player(v: unknown): Player | null {
  const p = v as Record<string, unknown> | null
  const name = str(p?.username, 40)
  const rating = num(p?.rating)
  const result = str(p?.result, 40)
  return name && rating !== null && result ? { name, rating, result } : null
}

/**
 * Opening name from chess.com's ECO link, without the move suffix:
 * ".../Queens-Pawn-Opening-Symmetrical-Variation-3.c4" → "Queens Pawn Opening Symmetrical Variation",
 * ".../Indian-Game-London-System-3...c5-4.e3" → "Indian Game London System".
 */
export function openingFromEcoUrl(v: unknown): string | null {
  const url = str(v, 300)
  const m = url ? /^https:\/\/www\.chess\.com\/openings\/([A-Za-z0-9.'-]+)$/.exec(url) : null
  if (!m) return null
  const name = m[1]
    .split(/\.\.\.|-(?=\d+\.)/)[0] // moves start at "...e5" or "-3.c4"
    .replace(/-\d+$/, '') // a dangling move number ("…-Opening-1")
    .replace(/-/g, ' ')
    .trim()
  return name.slice(0, 120) || null
}

export const outcomeOf = (result: string): Outcome => (result === 'win' ? 'win' : DRAW_CODES.has(result) ? 'draw' : 'loss')

/** Games of one monthly archive, validated; variants and games of other players are skipped. */
export function parseGames(json: unknown, username: string): StoredGame[] {
  const list = (json as { games?: unknown })?.games
  if (!Array.isArray(list)) throw new Error('Unexpected response from Chess.com (games)')
  const me = username.toLowerCase()
  return list.flatMap((raw): StoredGame[] => {
    const g = raw as Record<string, unknown>
    if (g?.rules !== 'chess') return []
    const id = str(g.uuid, 64)
    const url = str(g.url, 300)
    const pgn = str(g.pgn, MAX_PGN)
    const end = num(g.end_time)
    const tc = TIME_CLASSES.find((t) => t === g.time_class)
    const white = player(g.white)
    const black = player(g.black)
    if (!id || !/^[0-9a-f-]{8,64}$/i.test(id) || !url?.startsWith('https://www.chess.com/') || !pgn || end === null || !tc || !white || !black) return []
    const userSide = white.name.toLowerCase() === me ? 'w' : black.name.toLowerCase() === me ? 'b' : null
    if (!userSide) return []
    return [
      {
        id,
        url,
        endTime: end * 1000,
        timeClass: tc,
        timeControl: str(g.time_control, 20) ?? '',
        rated: g.rated === true,
        white,
        black,
        userSide,
        outcome: outcomeOf((userSide === 'w' ? white : black).result),
        opening: openingFromEcoUrl(g.eco),
        pgn,
      },
    ]
  })
}

/** A monthly archive can still change while its month (UTC) isn't over. */
export const isMonthComplete = (a: Pick<ArchiveRef, 'year' | 'month'>, now = new Date()) =>
  a.year < now.getUTCFullYear() || (a.year === now.getUTCFullYear() && a.month < now.getUTCMonth() + 1)

/** "600" → "10 min", "180+2" → "3+2", "1/86400" → "1 day" */
export function formatTimeControl(tc: string): string {
  const daily = /^1\/(\d+)$/.exec(tc)
  if (daily) return `${Math.round(Number(daily[1]) / 86400)} day`
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc)
  if (!m) return tc
  const base = Number(m[1])
  return m[2] ? `${base / 60}+${m[2]}` : `${base / 60} min`
}
