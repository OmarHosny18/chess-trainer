import type { Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useEffect, useState } from 'react'
import { usePlaySound } from '../app/settings'
import { soundForSan } from '../board/sound'
import type { MoveInput } from '../lib/line'
import { autoReply, expected, fenAt, isDone, newDrill, showsArrow, tryMove, type DrillState } from './drill'

const REPLY_MS = 450
const WATCH_MS = 900
const WRONG_FLASH_MS = 600

interface State {
  drill: DrillState
  /** Watch mode: every move (both sides) is played automatically. */
  watch: boolean
  /** Squares of the last wrong attempt, flashed red. */
  wrong: [Key, Key] | null
}

const sanOf = (fen: string, uci: string) => {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  } catch {
    return ''
  }
}

export interface DrillInit {
  start: string
  line: string[]
  side: 'w' | 'b'
  /** Puzzles: any checkmate solves. */
  acceptMate?: boolean
}

/** React wrapper around drill.ts: timed auto-replies, sounds, wrong-move flash, watch mode. */
export function useDrill(init?: DrillInit) {
  const [s, setS] = useState<State | null>(() => (init ? { drill: newDrill(init.start, init.line, init.side, init.acceptMate), watch: false, wrong: null } : null))
  const playSound = usePlaySound()
  const d = s?.drill

  // Opponent replies (and every move in watch mode) are played on a timer.
  useEffect(() => {
    if (!s || isDone(s.drill)) return
    const userTurn = !s.watch && fenAt(s.drill).split(' ')[1] === s.drill.side
    if (userTurn) return
    const id = setTimeout(() => {
      const fen = fenAt(s.drill)
      playSound(soundForSan(sanOf(fen, expected(s.drill))))
      setS((cur) =>
        cur && cur.drill === s.drill ? { ...cur, drill: s.watch ? { ...s.drill, index: s.drill.index + 1 } : autoReply(s.drill) } : cur,
      )
    }, s.watch ? WATCH_MS : REPLY_MS)
    return () => clearTimeout(id)
  }, [s, playSound])

  // Clear the red flash after a moment.
  useEffect(() => {
    if (!s?.wrong) return
    const id = setTimeout(() => setS((cur) => cur && { ...cur, wrong: null }), WRONG_FLASH_MS)
    return () => clearTimeout(id)
  }, [s?.wrong])

  function start(startFen: string, line: string[], side: 'w' | 'b', watch = false, acceptMate = false) {
    setS({ drill: newDrill(startFen, line, side, acceptMate), watch, wrong: null })
  }

  /** Returns true when the move was the expected one. */
  function attempt(move: MoveInput): boolean {
    if (!s || s.watch) return false
    const fen = fenAt(s.drill)
    const { state, result } = tryMove(s.drill, move)
    if (result === 'wrong') {
      playSound('error')
      setS({ ...s, drill: state, wrong: [move.from, move.to] })
      return false
    }
    // the move actually played (it can differ from the stored one: an alternative checkmate)
    playSound(soundForSan(sanOf(fen, `${move.from}${move.to}${move.promotion ?? ''}`)))
    setS({ ...s, drill: state, wrong: null })
    return true
  }

  const fen = d ? fenAt(d) : undefined
  const prev = d && d.index > 0 ? d.line[d.index - 1] : undefined
  return {
    active: !!s,
    watching: !!s?.watch,
    done: d ? isDone(d) : false,
    fen,
    lastMove: prev ? ([prev.slice(0, 2), prev.slice(2, 4)] as Key[]) : undefined,
    wrong: s?.wrong ?? null,
    /** UCI of the expected move once the user has used up their strikes. */
    arrow: d && showsArrow(d) ? expected(d) : undefined,
    /** UCI of the expected move (for a manual hint/reveal). */
    next: d && !isDone(d) ? expected(d) : undefined,
    progress: d ? { index: d.index, total: d.line.length, mistakes: d.mistakes } : null,
    start,
    attempt,
    stop: () => setS(null),
  }
}
