/**
 * Repertoire check: where did the user leave their opening courses in a real game?
 * The courses (built from Lichess club games + Stockfish) say which move to play in each position;
 * the first position of a game where the user played something else is a deviation.
 */
import { Chess } from 'chess.js'
import type { StoredGame } from '../games/chesscom'
import { parsePgn } from '../analysis/pgn'
import type { Course } from '../openings/data'

export const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

export interface RepertoireMove {
  uci: string
  san: string
  courseId: string
  courseName: string
  lineId: string
  lineName: string
}

/** Position (EPD, side to move included) → the course move, for every position where it's the user's turn. */
export function buildRepertoire(courses: Course[]): Map<string, RepertoireMove> {
  const map = new Map<string, RepertoireMove>()
  for (const course of courses) {
    for (const line of course.lines) {
      const c = new Chess()
      line.moves.forEach((uci, i) => {
        if (c.turn() === course.side) {
          const key = epd(c.fen())
          // transpositions between lines/courses: the first line wins (they agree in practice)
          if (!map.has(key)) map.set(key, { uci, san: line.sans[i], courseId: course.id, courseName: course.name, lineId: line.id, lineName: line.name })
        }
        c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      })
    }
  }
  return map
}

export interface Deviation {
  gameId: string
  ply: number
  moveNumber: number
  side: 'w' | 'b'
  fen: string
  played: string
  expected: RepertoireMove
  endTime: number
}

/**
 * The user's first move that differs from the repertoire. Stops (null) as soon as the game reaches a
 * position the repertoire doesn't cover — e.g. the opponent left the book first.
 */
export function findDeviation(game: StoredGame, rep: Map<string, RepertoireMove>): Deviation | null {
  let parsed
  try {
    parsed = parsePgn(game.pgn)
  } catch {
    return null
  }
  const c = new Chess(parsed.startFen)
  for (const [i, m] of parsed.moves.entries()) {
    if (c.turn() === game.userSide) {
      const expected = rep.get(epd(c.fen()))
      if (!expected) return null
      const uci = `${m.from}${m.to}${m.promotion ?? ''}`
      if (uci !== expected.uci) {
        const fen = c.fen()
        const played = c.move(m).san
        return { gameId: game.id, ply: i, moveNumber: Math.floor(i / 2) + 1, side: game.userSide, fen, played, expected, endTime: game.endTime }
      }
    }
    c.move(m)
  }
  return null
}

export interface DeviationGroup {
  key: string
  played: string
  expected: RepertoireMove
  moveNumber: number
  side: 'w' | 'b'
  fen: string
  count: number
  lastTime: number
  gameIds: string[]
}

/** Same position + same wrong move = one habit; most frequent first. */
export function groupDeviations(list: Deviation[]): DeviationGroup[] {
  const groups = new Map<string, DeviationGroup>()
  for (const d of list) {
    const key = `${epd(d.fen)}|${d.played}`
    const g = groups.get(key)
    if (g) {
      g.count++
      g.lastTime = Math.max(g.lastTime, d.endTime)
      g.gameIds.push(d.gameId)
    } else groups.set(key, { key, played: d.played, expected: d.expected, moveNumber: d.moveNumber, side: d.side, fen: d.fen, count: 1, lastTime: d.endTime, gameIds: [d.gameId] })
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.lastTime - a.lastTime)
}
