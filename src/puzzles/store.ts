import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { db, type PuzzleLog, type PuzzleRecord } from '../db/db'
import { nextCard } from '../lib/srs'
import { bumpActivity } from '../training/activity'
import type { PuzzleRow } from './data'

export interface Attempt {
  row: PuzzleRow
  mode: PuzzleLog['mode']
  mistakes: number
  hints: number
  /** Gave up / showed the solution. */
  revealed: boolean
  rated: boolean
  ratingAfter?: number
  ms: number
}

/** Clean = no wrong move, no hint, not revealed. */
export const isClean = (a: Pick<Attempt, 'mistakes' | 'hints' | 'revealed'>) => a.mistakes === 0 && a.hints === 0 && !a.revealed

/**
 * New record state after an attempt. A failed puzzle gets a review card (FSRS "Again");
 * once a puzzle has a card, every later attempt moves its schedule.
 */
export function applyAttempt(prev: PuzzleRecord | undefined, a: Attempt, now = new Date()): PuzzleRecord {
  const clean = isClean(a)
  const base: PuzzleRecord = prev ?? { id: a.row[0], row: a.row, attempts: 0, solved: 0, lastSolved: false, lastAt: 0 }
  const card = !clean || base.card ? nextCard(base.card, a.mistakes + (a.revealed ? 1 : 0), a.hints, now) : undefined
  return {
    ...base,
    row: a.row,
    attempts: base.attempts + 1,
    solved: base.solved + (clean ? 1 : 0),
    lastSolved: clean,
    lastAt: now.getTime(),
    card,
    due: card?.due.getTime(),
  }
}

export async function recordAttempt(a: Attempt) {
  await db.transaction('rw', db.puzzles, db.puzzleLog, async () => {
    const prev = await db.puzzles.get(a.row[0])
    await db.puzzles.put(applyAttempt(prev, a))
    await db.puzzleLog.add({ at: Date.now(), id: a.row[0], mode: a.mode, solved: isClean(a), rated: a.rated, ratingAfter: a.ratingAfter, ms: a.ms })
  })
  await bumpActivity({ puzzles: 1, ratedPuzzles: a.rated ? 1 : 0 })
}

/** All puzzle records, live (ids seen, review cards). */
export function usePuzzleRecords() {
  const [map, setMap] = useState<Map<string, PuzzleRecord> | null>(null)
  useEffect(() => {
    const sub = liveQuery(() => db.puzzles.toArray()).subscribe({
      next: (rows) => setMap(new Map(rows.map((r) => [r.id, r]))),
      error: (err) => console.error('[puzzles] read failed', err),
    })
    return () => sub.unsubscribe()
  }, [])
  return map
}

/** Failed puzzles whose review time has come, oldest due first. */
export const dueForReview = (records: Iterable<PuzzleRecord>, now = Date.now()) =>
  [...records].filter((r) => r.due !== undefined && r.due <= now).sort((a, b) => a.due! - b.due!)

export const nextReviewAt = (records: Iterable<PuzzleRecord>, now = Date.now()) => {
  const future = [...records].flatMap((r) => (r.due !== undefined && r.due > now ? [r.due] : []))
  return future.length ? Math.min(...future) : null
}
