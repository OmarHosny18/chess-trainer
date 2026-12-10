import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { db, type MistakeRecord } from '../db/db'
import type { StoredGame } from '../games/chesscom'
import { nextCard } from '../lib/srs'
import { bumpActivity } from './activity'
import { isTrainableMistake, userMoves, type UserMove } from './positions'

/** Every attempt moves the mistake's schedule: clean → further out, wrong/hint/revealed → back soon. */
export function applyMistakeAttempt(
  prev: MistakeRecord | undefined,
  id: string,
  r: { mistakes: number; hints: number; revealed: boolean },
  now = new Date(),
): MistakeRecord {
  const clean = r.mistakes === 0 && r.hints === 0 && !r.revealed
  const card = nextCard(prev?.card, r.mistakes + (r.revealed ? 1 : 0), r.hints, now)
  return {
    id,
    attempts: (prev?.attempts ?? 0) + 1,
    solved: (prev?.solved ?? 0) + (clean ? 1 : 0),
    lastAt: now.getTime(),
    card,
    due: card.due.getTime(),
  }
}

export async function recordMistakeAttempt(id: string, r: { mistakes: number; hints: number; revealed: boolean }) {
  await db.transaction('rw', db.mistakes, async () => {
    await db.mistakes.put(applyMistakeAttempt(await db.mistakes.get(id), id, r))
  })
  await bumpActivity({ mistakes: 1 })
}

/** Due mistakes first (oldest due), then never-tried ones from the newest games. */
export function mistakeQueue(all: UserMove[], records: Map<string, MistakeRecord>, now = Date.now()): UserMove[] {
  const mistakes = all.filter(isTrainableMistake)
  const due = mistakes.filter((m) => (records.get(m.id)?.due ?? Infinity) <= now).sort((a, b) => records.get(a.id)!.due! - records.get(b.id)!.due!)
  const fresh = mistakes.filter((m) => !records.has(m.id)).sort((a, b) => b.endTime - a.endTime || a.ply - b.ply)
  return [...due, ...fresh]
}

// Extraction re-parses and re-reviews a game: cache it per game + analysis time.
const cache = new Map<string, { at: number; moves: UserMove[] }>()
function movesOf(g: StoredGame) {
  const at = g.analysis?.at ?? 0
  const hit = cache.get(g.id)
  if (hit && hit.at === at) return hit.moves
  let moves: UserMove[] = []
  try {
    moves = userMoves(g)
  } catch (err) {
    console.warn('[training] could not read game', { id: g.id, err })
  }
  cache.set(g.id, { at, moves })
  return moves
}

/** All analysed games' user moves + mistake records, live. `analysed` = number of analysed games. */
export function useTrainingData() {
  const [games, setGames] = useState<StoredGame[] | null>(null)
  const [records, setRecords] = useState<Map<string, MistakeRecord> | null>(null)
  useEffect(() => {
    const a = liveQuery(() => db.games.toArray()).subscribe({ next: setGames, error: (err) => console.error('[training] games read failed', err) })
    const b = liveQuery(() => db.mistakes.toArray()).subscribe({
      next: (rows) => setRecords(new Map(rows.map((r) => [r.id, r]))),
      error: (err) => console.error('[training] mistakes read failed', err),
    })
    return () => {
      a.unsubscribe()
      b.unsubscribe()
    }
  }, [])
  const moves = useMemo(() => (games ? games.flatMap(movesOf) : null), [games])
  return {
    games,
    moves,
    records,
    analysed: games?.filter((g) => g.analysis).length ?? 0,
  }
}
