export type Score = { cp: number } | { mate: number }

export interface EngineLine {
  multipv: number
  depth: number
  /** From the side to move's point of view, as UCI reports it. */
  score: Score
  pv: string[]
}

/** Parses a UCI `info ... pv ...` line. Returns null for anything else (incl. bound-only scores). */
export function parseInfo(line: string): EngineLine | null {
  const t = line.trim().split(/\s+/)
  if (t[0] !== 'info') return null
  const at = (key: string) => t.indexOf(key)
  const si = at('score')
  const pi = at('pv')
  const di = at('depth')
  if (si < 0 || pi < 0 || di < 0) return null
  if (t[si + 3] === 'lowerbound' || t[si + 3] === 'upperbound') return null

  const value = Number(t[si + 2])
  const depth = Number(t[di + 1])
  if (!Number.isFinite(value) || !Number.isFinite(depth)) return null

  const mi = at('multipv')
  return {
    multipv: mi < 0 ? 1 : Number(t[mi + 1]),
    depth,
    score: t[si + 1] === 'mate' ? { mate: value } : { cp: value },
    pv: t.slice(pi + 1),
  }
}

/** Flips a side-to-move score to White's point of view. */
export function toWhitePov(score: Score, turn: 'w' | 'b'): Score {
  if (turn === 'w') return score
  return 'mate' in score ? { mate: -score.mate } : { cp: -score.cp }
}

/**
 * White's winning chance in [-1, 1]. Same logistic curve Lichess uses for its eval bar
 * (lila: ui/lib/src/ceval/winningChances.ts).
 */
export function winningChances(score: Score): number {
  const cp =
    'mate' in score
      ? (21 - Math.min(10, Math.abs(score.mate))) * 100 * (score.mate > 0 ? 1 : -1)
      : Math.max(-1000, Math.min(1000, score.cp))
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1
}

/** "+1.25", "-0.40", "#3", "#-2" */
export function formatScore(score: Score): string {
  if ('mate' in score) return `#${score.mate}`
  const v = score.cp / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`
}
