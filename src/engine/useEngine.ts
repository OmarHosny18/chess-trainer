import { useEffect, useState } from 'react'
import { getEngine } from './stockfish'
import { toWhitePov, type EngineLine } from './uci'

interface Result {
  fen: string
  lines: EngineLine[]
}

/**
 * Live engine lines for a position, scores from White's point of view.
 * Lines are tagged with their FEN, so a previous position's lines are never shown for a new one.
 */
export function useEngineLines(fen: string | null, depth: number, multiPv: number) {
  const [result, setResult] = useState<Result>({ fen: '', lines: [] })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!fen) return // paused (e.g. while full-game analysis runs)
    const engine = getEngine()
    const pov = fen.split(' ')[1] === 'b' ? 'b' : 'w'
    engine.ready.catch((err: Error) => setError(err.message))
    engine
      .analyze(fen, { depth, multiPv }, (info) =>
        setResult((prev) => {
          const lines = prev.fen === fen ? [...prev.lines] : []
          lines[info.multipv - 1] = { ...info, score: toWhitePov(info.score, pov) }
          return { fen, lines }
        }),
      )
      .catch((err: Error) => setError(err.message))
    return () => engine.stop()
  }, [fen, depth, multiPv])

  return { lines: fen && result.fen === fen ? result.lines : [], error }
}
