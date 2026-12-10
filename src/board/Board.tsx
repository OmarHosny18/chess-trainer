import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Color, Dests, Key } from '@lichess-org/chessground/types'
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.brown.css'
import './board.css'
import { useSettings } from '../app/settings'
import { themeVars } from './themes'

export interface BoardProps {
  fen: string
  orientation: Color
  turnColor: Color
  /** Legal moves; omit for a view-only board. */
  dests?: Dests
  lastMove?: Key[]
  check?: boolean
  arrows?: DrawShape[]
  /** Bump to force a re-sync, e.g. to snap a piece back after a cancelled move. */
  revision?: number
  /** Extra square highlights, e.g. a wrong move flashed red (class names from board.css). */
  highlights?: Map<Key, string>
  onMove?: (orig: Key, dest: Key) => void
}

export function Board({ fen, orientation, turnColor, dests, lastMove, check, arrows, revision, highlights, onMove }: BoardProps) {
  const { pieceSet, boardTheme } = useSettings()
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  // Always calls the latest onMove without re-creating the board.
  const handleMove = useEffectEvent((orig: Key, dest: Key) => onMove?.(orig, dest))

  // Created in a layout effect declared first, so it exists before the config effect below runs.
  useLayoutEffect(() => {
    api.current = Chessground(el.current!, {
      animation: { duration: 180 },
      movable: { free: false, showDests: true, events: { after: (o, d) => handleMove(o, d) } },
      premovable: { enabled: false },
      drawable: { enabled: true },
    })
    return () => api.current?.destroy()
  }, [])

  // Layout effect: the new position and legal moves are applied before the next paint,
  // so a quick follow-up click never hits a board without legal moves.
  useLayoutEffect(() => {
    const config: Config = {
      fen,
      orientation,
      turnColor,
      lastMove,
      check: check ? turnColor : false,
      movable: { color: dests ? turnColor : undefined, dests: dests ?? new Map() },
      highlight: { custom: highlights ?? new Map() },
    }
    api.current?.set(config)
  }, [fen, orientation, turnColor, dests, lastMove, check, revision, highlights])

  // Arrows change many times per second while the engine thinks; updating only the shapes
  // keeps a piece the user has just selected from being deselected by a full re-config.
  useEffect(() => {
    api.current?.setAutoShapes(arrows ?? [])
  }, [arrows])

  return <div ref={el} className="board" style={themeVars(pieceSet, boardTheme)} />
}
