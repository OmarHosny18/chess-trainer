import Dexie, { type EntityTable } from 'dexie'
import type { Card } from 'ts-fsrs'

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

export const db = new Dexie('chess-trainer') as Dexie & {
  progress: EntityTable<Progress, 'key'>
}

db.version(1).stores({ progress: 'key, course' })
