import type { Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useState } from 'react'
import { getEngine } from '../engine/stockfish'
import type { MoveInput, Ply } from '../lib/line'
import { evaluate, type PositionEval } from './analyzeGame'
import type { Side } from './judge'
import { isGoodEnough, sideOfPly, type MoveReview } from './review'

const CHECK_DEPTH = 14

/** find → (checking) → solved | fail | played; reveal/skip end a mistake early; done after the last one. */
export type LearnPhase = 'find' | 'checking' | 'fail' | 'played' | 'solved' | 'revealed' | 'done'
export type LearnOutcome = 'solved' | 'revealed' | 'skipped'

interface State {
  queue: number[]
  k: number
  phase: LearnPhase
  outcomes: (LearnOutcome | undefined)[]
  hint: boolean
  tryFen?: string
  tryMove?: [Key, Key]
}

interface Input {
  plies: Ply[]
  fens: string[]
  evals: (PositionEval | undefined)[]
  reviews: (MoveReview | null)[]
  side: Side
}

/** Lichess-style "Learn from your mistakes": replay each of your big mistakes and find a better move. */
export function useLearn({ plies, fens, evals, reviews, side }: Input) {
  const [state, setState] = useState<State | null>(null)

  const startSide: Side = fens[0]?.split(' ')[1] === 'b' ? 'b' : 'w'
  const candidates = reviews.flatMap((r, i) => (r?.learnable && sideOfPly(i, startSide) === side ? [i] : []))
  const moveIndex = state && state.phase !== 'done' ? state.queue[state.k] : undefined
  const review = moveIndex !== undefined ? reviews[moveIndex] : null

  const fresh = { phase: 'find' as const, hint: false, tryFen: undefined, tryMove: undefined }
  const start = () =>
    setState({ queue: candidates, k: 0, outcomes: [], ...fresh, phase: candidates.length ? 'find' : 'done' })
  const stop = () => setState(null)

  const finish = (s: State, outcome: LearnOutcome, phase: LearnPhase): State => {
    const outcomes = s.outcomes.slice()
    outcomes[s.k] ??= outcome // the first verdict counts (a reveal after solving stays "solved")
    return { ...s, outcomes, phase }
  }

  async function attempt(move: MoveInput) {
    if (!state || moveIndex === undefined || !review || state.phase !== 'find') return
    const before = fens[moveIndex]
    let fenAfter: string
    let uci: string
    let mate: boolean
    try {
      const chess = new Chess(before)
      const r = chess.move(move)
      fenAfter = chess.fen()
      uci = r.lan
      mate = chess.isCheckmate()
    } catch (err) {
      console.error('[learn] illegal attempt', { move, err })
      return
    }
    const base = { ...state, tryFen: fenAfter, tryMove: [move.from, move.to] as [Key, Key] }
    if (uci === review.bestUci || mate) return setState(finish(base, 'solved', 'solved'))
    if (uci === plies[moveIndex].uci) return setState({ ...base, phase: 'played' })

    setState({ ...base, phase: 'checking' })
    try {
      const ev = await evaluate(getEngine(), fenAfter, CHECK_DEPTH)
      if (!ev) return // superseded
      const good = isGoodEnough(evals[moveIndex]!, ev, side)
      setState((s) => (s && s.tryFen === fenAfter ? (good ? finish(s, 'solved', 'solved') : { ...s, phase: 'fail' }) : s))
    } catch (err) {
      console.error('[learn] could not check move', err)
      setState((s) => s && { ...s, ...fresh })
    }
  }

  const update = (fn: (s: State) => State) => setState((s) => s && fn(s))
  const retry = () => update((s) => ({ ...s, ...fresh }))
  const showHint = () => update((s) => ({ ...s, hint: true }))
  const reveal = () => update((s) => ({ ...finish(s, 'revealed', 'revealed'), tryFen: undefined, tryMove: undefined }))
  const skip = () => update((s) => next(finish(s, 'skipped', s.phase)))
  const next = (s: State): State => (s.k + 1 < s.queue.length ? { ...s, ...fresh, k: s.k + 1 } : { ...s, phase: 'done' })
  const goNext = () => update(next)

  return {
    active: !!state,
    available: candidates.length,
    phase: state?.phase,
    hint: !!state?.hint,
    /** k, total and the outcome of each mistake so far (for the progress dots). */
    progress: state ? { k: state.k, total: state.queue.length, outcomes: state.outcomes } : null,
    moveIndex,
    review,
    /** Position to show: the user's try, or the position before the mistake. */
    fen: moveIndex !== undefined ? (state?.tryFen ?? fens[moveIndex]) : undefined,
    fenBefore: moveIndex !== undefined ? fens[moveIndex] : undefined,
    tryMove: state?.tryMove,
    start,
    stop,
    attempt,
    retry,
    showHint,
    reveal,
    skip,
    next: goNext,
  }
}
