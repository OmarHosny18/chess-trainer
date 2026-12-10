import Dexie, { type EntityTable } from 'dexie'
import type { Card } from 'ts-fsrs'
import type { StoredGame } from '../games/chesscom'
import type { PuzzleRow } from '../puzzles/data'

/** Training progress for one opening line or trap. */
export interface Progress {
  /** `${course}:${itemId}` */
  key: string
  course: string
  item: string
  kind: 'line' | 'trap'
  /** Finished the Learn walkthrough at least once. */
  seen: boolean
  /** Played it once without a single mistake or hint (= "learned"). */
  learned: boolean
  /** Spaced-repetition card (FSRS); created on the first practice/drill. */
  card?: Card
  lastMistakes?: number
  updated: number
}

/** A fetched chess.com monthly archive. Finished months are never fetched again. */
export interface Archive {
  url: string
  complete: boolean
  fetchedAt: number
}

/** Everything the user did with one puzzle (row copied so Review works without loading its band). */
export interface PuzzleRecord {
  id: string
  row: PuzzleRow
  attempts: number
  solved: number
  lastSolved: boolean
  lastAt: number
  /** Review schedule; created when a puzzle is failed. */
  card?: Card
  /** card.due in ms (indexed for "due now" queries). */
  due?: number
}

/** One attempt, for history/stats (rating graph later). */
export interface PuzzleLog {
  seq?: number
  at: number
  id: string
  mode: 'rated' | 'theme' | 'review' | 'woodpecker'
  solved: boolean
  rated: boolean
  ratingAfter?: number
  ms: number
}

/** Training state of one of the user's own mistakes (the position itself is derived from the saved game). */
export interface MistakeRecord {
  /** `${gameId}:${ply}` */
  id: string
  attempts: number
  solved: number
  lastAt: number
  card?: Card
  due?: number
}

/** What the user trained on one local day (drives the Today checklist and the streak). */
export interface Activity {
  /** Local date, YYYY-MM-DD */
  day: string
  openings: number
  puzzles: number
  ratedPuzzles: number
  mistakes: number
  blunderRounds: number
}

export const db = new Dexie('chess-trainer') as Dexie & {
  progress: EntityTable<Progress, 'key'>
  games: EntityTable<StoredGame, 'id'>
  archives: EntityTable<Archive, 'url'>
  puzzles: EntityTable<PuzzleRecord, 'id'>
  puzzleLog: EntityTable<PuzzleLog, 'seq'>
  mistakes: EntityTable<MistakeRecord, 'id'>
  activity: EntityTable<Activity, 'day'>
}

db.version(1).stores({ progress: 'key, course' })
// v2 (Phase 4): chess.com games + fetched archives
db.version(2).stores({ progress: 'key, course', games: 'id, endTime, timeClass, outcome', archives: 'url' })
// v3 (Phase 5): puzzles
db.version(3).stores({
  progress: 'key, course',
  games: 'id, endTime, timeClass, outcome',
  archives: 'url',
  puzzles: 'id, due',
  puzzleLog: '++seq, at',
})
// v4 (Phase 6): personal training + daily activity
db.version(4).stores({
  progress: 'key, course',
  games: 'id, endTime, timeClass, outcome',
  archives: 'url',
  puzzles: 'id, due',
  puzzleLog: '++seq, at',
  mistakes: 'id, due',
  activity: 'day',
})
