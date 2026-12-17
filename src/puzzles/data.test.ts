import { existsSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { PuzzleIndex, PuzzleRow } from './data'

const DIR = 'public/data/puzzles'
const index: PuzzleIndex | null = existsSync(`${DIR}/index.json`) ? JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) : null

describe('generated puzzle data', () => {
  it('has 15 bands of 2,000 puzzles from 500 to 2000', () => {
    expect(index).not.toBeNull()
    expect(index!.bands).toHaveLength(15)
    expect(index!.total).toBe(30_000)
    expect(index!.bands[0]).toMatchObject({ lo: 500, hi: 599, count: 2000 })
    expect(index!.bands.at(-1)).toMatchObject({ lo: 1900, hi: 2000, count: 2000 })
    expect(Object.keys(index!.themes).length).toBeGreaterThan(40)
  })

  it('every puzzle is in its band, unique, and all its moves are legal', () => {
    const ids = new Set<string>()
    for (const b of index!.bands) {
      const rows: PuzzleRow[] = JSON.parse(readFileSync(`${DIR}/${b.file}`, 'utf8'))
      expect(rows).toHaveLength(b.count)
      for (const [id, fen, moves, rating] of rows) {
        expect(ids.has(id)).toBe(false)
        ids.add(id)
        expect(rating).toBeGreaterThanOrEqual(b.lo)
        expect(rating).toBeLessThanOrEqual(b.hi)
        const c = new Chess(fen)
        const ucis = moves.split(' ')
        expect(ucis.length % 2, id).toBe(0) // opponent move + solver/opponent pairs: the solver always moves last
        for (const u of ucis) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
      }
    }
    expect(ids.size).toBe(30_000)
  }, 60_000) // replays all 30k puzzles (~12 s)
})
