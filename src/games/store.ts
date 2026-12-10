import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import type { PositionEval } from '../analysis/analyzeGame'
import type { BookInfo } from '../analysis/book'
import { parsePgn } from '../analysis/pgn'
import { reviewGame } from '../analysis/review'
import { db } from '../db/db'
import { replay } from '../lib/line'
import type { SavedAnalysis, StoredGame } from './chesscom'
import { fetchJson, type SyncDeps } from './sync'

/** Saved evals keep only the start of each engine line (enough for best-line playback, small on disk). */
const PV_KEEP = 10

/** Real (IndexedDB-backed) dependencies for syncGames. */
export const dbSyncDeps: SyncDeps = {
  fetchJson,
  isArchiveDone: async (url) => (await db.archives.get(url))?.complete === true,
  markArchive: async (url, complete) => {
    await db.archives.put({ url, complete, fetchedAt: Date.now() })
  },
  saveGames: async (games) => {
    if (games.length === 0) return 0
    const existing = await db.games.bulkGet(games.map((g) => g.id))
    // a re-fetched game keeps its saved analysis
    await db.games.bulkPut(games.map((g, i) => (existing[i]?.analysis ? { ...g, analysis: existing[i]!.analysis } : g)))
    return existing.filter((e) => !e).length
  },
}

/** Builds the stored form of a finished analysis, including the summary shown in the game list. */
export function buildSavedAnalysis(pgn: string, evals: PositionEval[], book: BookInfo | null, depth: number): SavedAnalysis {
  const game = parsePgn(pgn)
  const plies = replay(game.moves, game.startFen)
  const startSide = game.startFen.split(' ')[1] === 'b' ? 'b' : 'w'
  const review = reviewGame(plies, evals, game.startFen, startSide, book?.plies ?? 0)
  return {
    depth,
    evals: evals.map((e) => ({ ...e, pv: e.pv.slice(0, PV_KEEP) })),
    book,
    at: Date.now(),
    accuracy: review.accuracy,
    counts: review.counts,
  }
}

export async function saveAnalysis(id: string, analysis: SavedAnalysis) {
  await db.games.update(id, { analysis })
}

export const getGame = (id: string) => db.games.get(id)

/** All synced games, newest first; re-renders when games are added or analysed. */
export function useGames() {
  const [games, setGames] = useState<StoredGame[] | null>(null)
  useEffect(() => {
    const sub = liveQuery(() => db.games.orderBy('endTime').reverse().toArray()).subscribe({
      next: setGames,
      error: (err) => console.error('[games] read failed', err),
    })
    return () => sub.unsubscribe()
  }, [])
  return games
}
