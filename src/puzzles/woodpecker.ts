/**
 * Woodpecker method: one fixed set of puzzles, solved again and again; each cycle should get faster.
 * Kept in localStorage (≈15 KB for 100 puzzles).
 */
import type { PuzzleRow } from './data'

export const WOODPECKER_SIZE = 100

export interface CycleResult {
  cycle: number
  ms: number
  solved: number
  total: number
}

export interface WoodpeckerSet {
  rows: PuzzleRow[]
  /** Index of the next puzzle in the current cycle. */
  pos: number
  cycle: number
  cycleStartedAt: number
  /** Time actually spent solving this cycle (pauses between sessions don't count). */
  cycleMs: number
  solvedThisCycle: number
  history: CycleResult[]
}

export function createSet(pool: PuzzleRow[], now: number, random = Math.random, size = WOODPECKER_SIZE): WoodpeckerSet {
  const rows = [...pool]
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[rows[i], rows[j]] = [rows[j], rows[i]]
  }
  return { rows: rows.slice(0, size), pos: 0, cycle: 1, cycleStartedAt: now, cycleMs: 0, solvedThisCycle: 0, history: [] }
}

/** After one puzzle: next position, or close the cycle and start the next one. */
export function advance(set: WoodpeckerSet, clean: boolean, ms: number, now: number): WoodpeckerSet {
  const solved = set.solvedThisCycle + (clean ? 1 : 0)
  const cycleMs = set.cycleMs + ms
  if (set.pos + 1 < set.rows.length) return { ...set, pos: set.pos + 1, solvedThisCycle: solved, cycleMs }
  return {
    ...set,
    pos: 0,
    cycle: set.cycle + 1,
    cycleStartedAt: now,
    cycleMs: 0,
    solvedThisCycle: 0,
    history: [...set.history, { cycle: set.cycle, ms: cycleMs, solved, total: set.rows.length }],
  }
}

/** Shape check for the value read back from localStorage. */
export const isWoodpeckerSet = (v: unknown): v is WoodpeckerSet | null =>
  v === null ||
  (typeof v === 'object' &&
    Array.isArray((v as WoodpeckerSet).rows) &&
    typeof (v as WoodpeckerSet).pos === 'number' &&
    Array.isArray((v as WoodpeckerSet).history))

/** "12:05" / "1:02:30" */
export function formatDuration(ms: number) {
  const s = Math.round(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
