/**
 * Pure helpers for the puzzle build (scripts/build-puzzles.ts):
 * pzstd frame splitting, CSV parsing, quality filter, rating bands, deterministic sampling.
 */
import { Chess } from 'chess.js'

/**
 * The Lichess DB is "pzstd" (parallel zstd): every zstd frame is preceded by a skippable frame
 * (magic 0x184D2A5?) whose 4-byte payload is the next frame's compressed size. Node's zstd decoder
 * stops at the second skippable frame, so we split the file into frames ourselves.
 */
export function* pzstdFrames(buf: Buffer): Generator<Buffer> {
  let o = 0
  let next = -1
  while (o < buf.length) {
    const magic = buf.readUInt32LE(o)
    if (magic >>> 4 === 0x184d2a5) {
      const size = buf.readUInt32LE(o + 4)
      next = size === 4 ? buf.readUInt32LE(o + 8) : -1
      o += 8 + size
      continue
    }
    if (magic !== 0xfd2fb528 || next < 0) throw new Error(`Unexpected zstd data at byte ${o} (magic ${magic.toString(16)})`)
    yield buf.subarray(o, o + next)
    o += next
    next = -1
  }
}

export interface RawPuzzle {
  id: string
  /** Position before the opponent's first move. */
  fen: string
  /** UCI moves; [0] is the opponent's, then the solver's and so on. */
  moves: string[]
  rating: number
  rd: number
  popularity: number
  plays: number
  themes: string[]
  openings: string[]
}

/** CSV columns: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags[,DailyDate] (no quoted fields). */
export function parseRow(line: string): RawPuzzle | null {
  const c = line.split(',')
  if (c.length < 10 || c[0] === 'PuzzleId') return null
  const [id, fen, moves, rating, rd, pop, plays, themes, , openings] = c
  const nums = [rating, rd, pop, plays].map(Number)
  if (!/^[A-Za-z0-9]{5,8}$/.test(id) || nums.some((n) => !Number.isFinite(n)) || !moves) return null
  return {
    id,
    fen,
    moves: moves.split(' '),
    rating: nums[0],
    rd: nums[1],
    popularity: nums[2],
    plays: nums[3],
    themes: themes ? themes.split(' ') : [],
    openings: openings ? openings.split(' ') : [],
  }
}

export const RATING_MIN = 500
export const RATING_MAX = 2000
export const BAND = 100
export const BANDS = (RATING_MAX - RATING_MIN) / BAND // 15
export const PER_BAND = 2000

/** Well-established, well-liked puzzles only. */
export const qualifies = (p: RawPuzzle) =>
  p.rating >= RATING_MIN && p.rating <= RATING_MAX && p.rd <= 90 && p.popularity >= 85 && p.plays >= 500

/** 500–599 → 0 … 1900–2000 → 14 */
export const bandOf = (rating: number) => Math.min(BANDS - 1, Math.floor((rating - RATING_MIN) / BAND))

/** Small seeded PRNG (mulberry32) so the same DB always gives the same selection. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Reservoir sampling: `size` uniformly random items from a stream, deterministic for a seed. */
export class Reservoir<T> {
  readonly items: T[] = []
  private seen = 0
  private size: number
  private random: () => number
  constructor(size: number, random: () => number) {
    this.size = size
    this.random = random
  }
  add(item: T) {
    this.seen++
    if (this.items.length < this.size) this.items.push(item)
    else {
      const j = Math.floor(this.random() * this.seen)
      if (j < this.size) this.items[j] = item
    }
  }
}

/** Every move legal from the FEN (Lichess puzzles should always pass; guards against corrupt rows). */
export function isLegal(p: RawPuzzle): boolean {
  try {
    const c = new Chess(p.fen)
    for (const u of p.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
    return true
  } catch {
    return false
  }
}

/** Compact row stored in the band files: [id, fen, moves, rating, themes, openings] */
export type PuzzleRow = [string, string, string, number, string, string]
export const toRow = (p: RawPuzzle): PuzzleRow => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.join(' '), p.openings.join(' ')]
