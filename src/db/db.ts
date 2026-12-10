import Dexie, { type EntityTable } from 'dexie'
import type { Card } from 'ts-fsrs'
import type { StoredGame } from '../games/chesscom'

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

export const db = new Dexie('chess-trainer') as Dexie & {
  progress: EntityTable<Progress, 'key'>
  games: EntityTable<StoredGame, 'id'>
  archives: EntityTable<Archive, 'url'>
}

db.version(1).stores({ progress: 'key, course' })
// v2 (Phase 4): chess.com games + fetched archives
db.version(2).stores({ progress: 'key, course', games: 'id, endTime, timeClass, outcome', archives: 'url' })
