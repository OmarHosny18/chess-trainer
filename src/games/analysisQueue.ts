/**
 * Background analysis of synced games: one game at a time on its own Stockfish worker, Fast depth,
 * results saved to IndexedDB. Lives outside React so it keeps going while the user switches pages.
 */
import { DEFAULT_POSITION } from 'chess.js'
import { useSyncExternalStore } from 'react'
import { analyzePositions, type PositionEval } from '../analysis/analyzeGame'
import { findBook } from '../analysis/book'
import { parsePgn } from '../analysis/pgn'
import { ANALYSIS_DEPTHS } from '../app/settings'
import { Engine } from '../engine/stockfish'
import { replay } from '../lib/line'
import { buildSavedAnalysis, getGame, saveAnalysis } from './store'

export const BACKGROUND_DEPTH = ANALYSIS_DEPTHS.fast

export interface QueueState {
  status: 'idle' | 'running' | 'paused'
  queue: string[]
  /** Game being analysed and how far along (0–1). */
  current: { id: string; progress: number } | null
  done: number
  total: number
  failed: number
}

let state: QueueState = { status: 'idle', queue: [], current: null, done: 0, total: 0, failed: 0 }
const listeners = new Set<() => void>()
let engine: Engine | null = null
let ctrl: AbortController | null = null
let looping = false

function set(patch: Partial<QueueState>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

async function analyseOne(id: string, signal: AbortSignal): Promise<'saved' | 'skipped' | 'stopped'> {
  const game = await getGame(id)
  if (!game || game.analysis) return 'skipped'
  const parsed = parsePgn(game.pgn)
  const plies = replay(parsed.moves, parsed.startFen)
  const fens = [parsed.startFen, ...plies.map((p) => p.fen)]
  const evals: PositionEval[] = []
  engine ??= new Engine()
  await analyzePositions(
    engine,
    fens,
    BACKGROUND_DEPTH,
    (i, ev) => {
      evals[i] = ev
      set({ current: { id, progress: evals.filter(Boolean).length / fens.length } })
    },
    signal,
  )
  if (signal.aborted) return 'stopped'
  const book =
    parsed.startFen === DEFAULT_POSITION
      ? await findBook(
          fens,
          plies.map((p) => p.san),
          signal,
        ).catch((err) => {
          console.warn('[queue] opening book unavailable', err)
          return null
        })
      : null
  if (signal.aborted) return 'stopped'
  await saveAnalysis(id, buildSavedAnalysis(game.pgn, evals, book, BACKGROUND_DEPTH))
  return 'saved'
}

async function loop() {
  if (looping) return
  looping = true
  while (state.status === 'running' && state.queue.length) {
    const id = state.queue[0]
    set({ current: { id, progress: 0 } })
    ctrl = new AbortController()
    try {
      const r = await analyseOne(id, ctrl.signal)
      if (r === 'stopped') break // paused: the game stays first in the queue
      set({ queue: state.queue.slice(1), done: state.done + 1 })
    } catch (err) {
      console.error('[queue] could not analyse game', { id, err })
      set({ queue: state.queue.slice(1), done: state.done + 1, failed: state.failed + 1 })
    }
  }
  looping = false
  if (state.queue.length === 0) {
    engine?.terminate() // free the worker until the next batch
    engine = null
    set({ status: 'idle', current: null })
  } else {
    set({ current: null })
    // resumed while the paused game was still winding down → keep going
    if (state.status === 'running') void loop()
  }
}

export const analysisQueue = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  get: () => state,
  /** Adds games (ignoring ones already queued) and starts if idle. */
  enqueue(ids: string[]) {
    const fresh = ids.filter((id) => !state.queue.includes(id))
    if (!fresh.length) return
    const restart = state.status === 'idle'
    set({
      queue: [...state.queue, ...fresh],
      total: restart ? fresh.length : state.total + fresh.length,
      done: restart ? 0 : state.done,
      failed: restart ? 0 : state.failed,
      status: state.status === 'paused' ? 'paused' : 'running',
    })
    void loop()
  },
  pause() {
    if (state.status !== 'running') return
    set({ status: 'paused' })
    ctrl?.abort()
  },
  resume() {
    if (state.status !== 'paused') return
    set({ status: 'running' })
    void loop()
  },
  /** Drops everything still waiting (the game in progress is stopped). */
  clear() {
    ctrl?.abort()
    set({ queue: [], status: 'idle', current: null })
  },
}

export const useAnalysisQueue = () => useSyncExternalStore(analysisQueue.subscribe, analysisQueue.get)
