import { useCallback, useEffect, useRef, useState } from 'react'
import { Engine } from '../engine/stockfish'
import { analyzePositions, type PositionEval } from './analyzeGame'
import { findBook, type BookInfo } from './book'

export type AnalysisStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error'

interface State {
  key: string
  evals: (PositionEval | undefined)[]
  status: AnalysisStatus
  /** Masters-book info; null until known (or when the lookup failed — book labels are optional). */
  book: BookInfo | null
  /** Loaded from storage rather than computed now. */
  restored?: boolean
}

const EMPTY: State = { key: '', evals: [], status: 'idle', book: null }

/**
 * Full-game analysis on its own Stockfish worker (so it never competes with the live engine).
 * Results are tagged with the game key; a different game shows nothing until analysed.
 */
export function useGameAnalysis(gameKey: string) {
  const [state, setState] = useState<State>(EMPTY)
  const engine = useRef<Engine | null>(null)
  const ctrl = useRef<AbortController | null>(null)

  const cancel = useCallback(() => ctrl.current?.abort(), [])

  /** `sans` enables the book lookup; pass [] for games that don't start from the initial position. */
  const start = useCallback((key: string, fens: string[], depth: number, sans: string[]) => {
    ctrl.current?.abort()
    const c = (ctrl.current = new AbortController())
    engine.current ??= new Engine()
    setState({ key, evals: Array(fens.length).fill(undefined), status: 'running', book: null })

    const update = (fn: (s: State) => State) => setState((s) => (s.key === key ? fn(s) : s))
    // Network lookup runs alongside the CPU-bound engine work; "done" waits for both (so a saved
    // analysis includes its book moves). A failed lookup just means no book labels.
    const bookDone = sans.length
      ? findBook(fens, sans, c.signal)
          .then((book) => update((s) => ({ ...s, book })))
          .catch((err) => {
            if (!c.signal.aborted) console.warn('[analysis] opening book unavailable', err)
          })
      : Promise.resolve()
    const engineDone = analyzePositions(
      engine.current,
      fens,
      depth,
      (i, ev) =>
        update((s) => {
          const evals = s.evals.slice()
          evals[i] = ev
          return { ...s, evals }
        }),
      c.signal,
    )
    Promise.all([engineDone, bookDone])
      .then(() => update((s) => ({ ...s, status: c.signal.aborted ? 'cancelled' : 'done' })))
      .catch((err) => {
        console.error('[analysis] failed', { key, err })
        update((s) => ({ ...s, status: 'error' }))
      })
  }, [])

  /** Shows a previously saved analysis without running the engine. */
  const restore = useCallback((key: string, evals: PositionEval[], book: BookInfo | null) => {
    ctrl.current?.abort()
    setState({ key, evals, status: 'done', book, restored: true })
  }, [])

  useEffect(
    () => () => {
      ctrl.current?.abort()
      engine.current?.terminate()
    },
    [],
  )

  const current = state.key === gameKey ? state : EMPTY
  const evaluated = current.evals.filter(Boolean).length
  return {
    evals: current.evals,
    book: current.book,
    status: current.status,
    progress: current.evals.length ? evaluated / current.evals.length : 0,
    /** True when the shown results came from storage (nothing new to save). */
    restored: !!current.restored,
    start,
    restore,
    cancel,
  }
}
