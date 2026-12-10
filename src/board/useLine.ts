import { Chess, DEFAULT_POSITION } from 'chess.js'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { usePlaySound } from '../app/settings'
import { addMove, clampPly, replay, type MoveInput } from '../lib/line'
import { soundForSan } from './sound'

const AUTOPLAY_MS = 900

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName))

/**
 * A line of moves with a navigation cursor: play moves, step through them (buttons, keys, autoplay),
 * with move sounds. `ply` = number of moves applied to the shown position.
 */
export function useLine({ keys = true }: { keys?: boolean } = {}) {
  const [state, setState] = useState<{ startFen: string; moves: MoveInput[]; ply: number }>({
    startFen: DEFAULT_POSITION,
    moves: [],
    ply: 0,
  })
  const [playing, setPlaying] = useState(false)
  const playSound = usePlaySound()

  const { startFen, ply } = state
  const plies = useMemo(() => replay(state.moves, startFen), [state.moves, startFen])
  const current = ply > 0 ? plies[ply - 1] : undefined
  const fen = current?.fen ?? startFen

  function goTo(target: number) {
    const next = clampPly(target, plies.length)
    if (next === ply) return
    playSound(next > 0 ? soundForSan(plies[next - 1].san) : 'move')
    setState((s) => ({ ...s, ply: next }))
  }

  /** Validates and plays a move from the shown position. Returns false if illegal. */
  function play(move: MoveInput): boolean {
    let san: string
    try {
      san = new Chess(fen).move(move).san
    } catch (err) {
      console.error('[line] illegal move rejected', { move, fen, err })
      playSound('error')
      return false
    }
    playSound(soundForSan(san))
    setPlaying(false)
    setState((s) => ({ ...s, moves: addMove(s.moves, s.ply, move), ply: s.ply + 1 }))
    return true
  }

  /** Replaces the whole line (e.g. an imported game). Moves must be legal from `fen`. */
  function load(moves: MoveInput[], fen = DEFAULT_POSITION, at = 0) {
    setPlaying(false)
    setState({ startFen: fen, moves, ply: clampPly(at, moves.length) })
  }

  const step = useEffectEvent(() => {
    if (ply >= plies.length) setPlaying(false)
    else goTo(ply + 1)
  })

  useEffect(() => {
    if (!playing) return
    const id = setInterval(step, AUTOPLAY_MS)
    return () => clearInterval(id)
  }, [playing])

  const togglePlay = () => {
    if (!playing && ply >= plies.length) goTo(0) // replay from the start when at the end
    setPlaying((p) => !p)
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!keys || isTyping(e.target) || document.querySelector('dialog[open]')) return
    const actions: Record<string, () => void> = {
      ArrowLeft: () => goTo(ply - 1),
      ArrowRight: () => goTo(ply + 1),
      Home: () => goTo(0),
      End: () => goTo(plies.length),
      ' ': togglePlay,
    }
    const action = actions[e.key]
    if (!action) return
    e.preventDefault()
    if (e.key !== ' ') setPlaying(false)
    action()
  })

  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return { startFen, plies, ply, fen, current, playing, play, load, goTo, togglePlay, stop: () => setPlaying(false) }
}
