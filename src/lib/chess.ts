import { Chess, type Square } from 'chess.js'
import type { Color, Dests, Key } from '@lichess-org/chessground/types'
import type { MoveInput } from './line'

/** Legal moves in chessground's format. */
export function toDests(chess: Chess): Dests {
  const dests: Dests = new Map()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key)
    if (list) list.push(m.to as Key)
    else dests.set(m.from as Key, [m.to as Key])
  }
  return dests
}

export const isPromotion = (chess: Chess, from: Key, to: Key) =>
  chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && !!m.promotion)

export const turnColor = (chess: Chess): Color => (chess.turn() === 'w' ? 'white' : 'black')

/** UCI move ("e7e8q") → parts. */
export const parseUci = (uci: string) => ({
  from: uci.slice(0, 2) as Key,
  to: uci.slice(2, 4) as Key,
  promotion: uci[4],
})

/** Converts a UCI principal variation to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[], max = 10): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move(parseUci(uci)).san)
    } catch {
      break // a stale PV tail is simply dropped
    }
  }
  return out
}

/** The legal prefix of a UCI line from `fen`, as moves (an engine PV can end in an illegal stale tail). */
export function pvToMoves(fen: string, pv: string[]): MoveInput[] {
  const chess = new Chess(fen)
  const out: MoveInput[] = []
  for (const uci of pv) {
    const m = parseUci(uci) as MoveInput
    try {
      chess.move(m)
    } catch {
      break
    }
    out.push(m.promotion ? m : { from: m.from, to: m.to })
  }
  return out
}
