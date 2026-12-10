import { Chess } from 'chess.js'
import type { Engine } from '../engine/stockfish'
import { toWhitePov, type EngineLine, type Score } from '../engine/uci'

/** Engine verdict for one position (White's point of view) and the best move from it. */
export interface PositionEval {
  score: Score
  depth: number
  best?: string
  pv: string[]
  /** Score of the engine's 2nd-best move, when there is one (needed for "Great" = only good move). */
  second?: Score
  /** Set for checkmate / stalemate / draw positions, which aren't sent to the engine. */
  terminal?: 'checkmate' | 'draw'
}

/** Evaluates a finished position without the engine; null if the game goes on. */
export function terminalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) {
    // The side to move is mated. ±1 keeps "mate for the winner" semantics for judge/winPercent.
    return { score: { mate: chess.turn() === 'w' ? -1 : 1 }, depth: 0, pv: [], terminal: 'checkmate' }
  }
  if (chess.isDraw()) return { score: { cp: 0 }, depth: 0, pv: [], terminal: 'draw' }
  return null
}

/** Evaluates one position (terminal positions without the engine). Null if the search was cancelled. */
export async function evaluate(engine: Engine, fen: string, depth: number, multiPv = 1): Promise<PositionEval | null> {
  const done = terminalEval(fen)
  if (done) return done
  const lines: EngineLine[] = []
  const best = await engine.analyze(fen, { depth, multiPv }, (l) => (lines[l.multipv - 1] = l))
  if (best === null) return null // cancelled (terminal positions were handled above)
  const [line, second] = lines
  if (!line) throw new Error(`Engine returned no evaluation for ${fen}`)
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w'
  return {
    score: toWhitePov(line.score, turn),
    depth: line.depth,
    best,
    pv: line.pv,
    second: second ? toWhitePov(second.score, turn) : undefined,
  }
}

/**
 * Analyses positions one by one at a fixed depth. Calls onEval as each finishes.
 * Stops early (without throwing) when `signal` aborts.
 */
export async function analyzePositions(
  engine: Engine,
  fens: string[],
  depth: number,
  onEval: (index: number, ev: PositionEval) => void,
  signal: AbortSignal,
) {
  const stop = () => engine.stop()
  signal.addEventListener('abort', stop)
  try {
    for (let i = 0; i < fens.length && !signal.aborted; i++) {
      const ev = await evaluate(engine, fens[i], depth, 2)
      if (signal.aborted || !ev) return
      onEval(i, ev)
    }
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
