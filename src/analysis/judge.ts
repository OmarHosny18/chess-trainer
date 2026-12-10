/**
 * Move judgements and accuracy, ported 1:1 from Lichess:
 *  - lila modules/tree/src/main/Advice.scala        (inaccuracy / mistake / blunder)
 *  - lila modules/analyse/src/main/AccuracyPercent.scala (move + game accuracy)
 *  - scalachess eval.scala WinPercent, scalalib Maths (means, population std-dev)
 * All scores here are from White's point of view.
 */
import type { Score } from '../engine/uci'

export type Judgement = 'inaccuracy' | 'mistake' | 'blunder'
export type Side = 'w' | 'b'

export const GLYPH: Record<Judgement, string> = { inaccuracy: '?!', mistake: '?', blunder: '??' }

const CEILING = 1000
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** [-1, 1]; scalachess WinPercent.winningChances (no ceiling applied, like Advice uses it). */
const winningChances = (cp: number) => clamp(2 / (1 + Math.exp(-0.00368208 * cp)) - 1, -1, 1)

/** Score → centipawns, mates pushed to the ±1000 ceiling (Eval.forceAsCp + ceiled). */
export const forceCp = (s: Score) => ('mate' in s ? (s.mate > 0 ? CEILING : -CEILING) : clamp(s.cp, -CEILING, CEILING))

/** White's win % in [0, 100]. */
export const winPercent = (s: Score) => 50 + 50 * winningChances(forceCp(s))

const pov = (s: Score, side: Side): Score =>
  side === 'w' ? s : 'mate' in s ? { mate: -s.mate } : { cp: -s.cp }

const CP_JUDGEMENTS: [number, Judgement][] = [
  [0.3, 'blunder'],
  [0.2, 'mistake'],
  [0.1, 'inaccuracy'],
]

/** Judges the move made by `mover` from position eval `before` to `after`. */
export function judge(before: Score, after: Score, mover: Side): Judgement | null {
  if ('cp' in before && 'cp' in after) {
    const d = winningChances(after.cp) - winningChances(before.cp)
    const delta = mover === 'w' ? -d : d
    return CP_JUDGEMENTS.find(([t]) => t <= delta)?.[1] ?? null
  }
  // MateAdvice: both scores from the mover's point of view
  const prev = pov(before, mover)
  const next = pov(after, mover)
  const prevCp = 'cp' in prev ? prev.cp : 0
  const nextCp = 'cp' in next ? next.cp : 0
  const created = 'cp' in prev && 'mate' in next && next.mate < 0
  const lost = 'mate' in prev && prev.mate > 0 && ('cp' in next || next.mate < 0)
  if (created) return prevCp < -999 ? 'inaccuracy' : prevCp < -700 ? 'mistake' : 'blunder'
  if (lost) return nextCp > 999 ? 'inaccuracy' : nextCp > 700 ? 'mistake' : 'blunder'
  return null
}

/** Accuracy of one move from the mover's win % before/after (AccuracyPercent.fromWinPercents). */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411
  return clamp(raw + 1, 0, 100)
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const stdDev = (a: number[]) => {
  const m = mean(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length)
}
const harmonicMean = (a: number[]) => a.length / a.reduce((s, v) => s + 1 / Math.max(1, v), 0)
const weightedMean = (a: [number, number][]) => {
  const [v, w] = a.reduce(([sv, sw], [x, wt]) => [sv + x * wt, sw + wt], [0, 0])
  return w === 0 ? null : v / w
}

/**
 * Game accuracy per side (AccuracyPercent.gameAccuracy): mean of a volatility-weighted mean and a
 * harmonic mean of move accuracies. `scores` = evals of every position incl. the initial one.
 * Returns null unless both sides have moved.
 */
export function gameAccuracy(scores: Score[], startSide: Side = 'w'): { w: number; b: number } | null {
  const wins = scores.map(winPercent)
  const windowSize = clamp(Math.floor((scores.length - 1) / 10), 2, 8)
  const windows: number[][] = []
  for (let i = 0; i < Math.min(windowSize, wins.length) - 2; i++) windows.push(wins.slice(0, windowSize))
  for (let i = 0; i + windowSize <= wins.length; i++) windows.push(wins.slice(i, i + windowSize))
  // Scala's sliding() yields one short window when the list is shorter than the window size
  if (wins.length > 0 && wins.length < windowSize) windows.push(wins)
  const weights = windows.map((w) => clamp(stdDev(w), 0.5, 12))

  const perSide: Record<Side, [number, number][]> = { w: [], b: [] }
  for (let i = 0; i + 1 < wins.length && i < weights.length; i++) {
    const side: Side = (i % 2 === 0) === (startSide === 'w') ? 'w' : 'b'
    const [p, n] = [wins[i], wins[i + 1]]
    const acc = side === 'w' ? moveAccuracy(p, n) : moveAccuracy(100 - p, 100 - n)
    perSide[side].push([acc, weights[i]])
  }

  const sideAccuracy = (side: Side) => {
    const list = perSide[side]
    if (list.length === 0) return null
    const weighted = weightedMean(list)
    if (weighted === null) return null
    return (weighted + harmonicMean(list.map(([a]) => a))) / 2
  }
  const w = sideAccuracy('w')
  const b = sideAccuracy('b')
  return w === null || b === null ? null : { w, b }
}
