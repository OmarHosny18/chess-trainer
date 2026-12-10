import { zstdCompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { bandOf, isLegal, parseRow, pzstdFrames, qualifies, Reservoir, rng, toRow } from './lib.ts'

// real rows from the Lichess puzzle DB
const ROW1 = '00008,r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24,f2g3 e6e7 b2b1 b3c1 b1c1 h6c1,1866,76,95,10675,crushing hangingPiece long middlegame,https://lichess.org/game/787zsVup/black#48,,'
const ROW2 = '0000D,5rk1/1p3ppp/pq3b2/8/8/1P1Q1N2/P4PPP/3R2K1 w - - 2 27,d3d6 f8d8 d6d8 f6d8,1460,75,96,37953,advantage endgame short,https://lichess.org/game/F8M8OS71#53,,'

describe('puzzle build helpers', () => {
  it('splits pzstd: skippable frame (next frame size) + frame, repeated', () => {
    const f1 = zstdCompressSync(Buffer.from('a,b\n'))
    const f2 = zstdCompressSync(Buffer.from('c,d\n'))
    const skip = (n: number) => {
      const b = Buffer.alloc(12)
      b.writeUInt32LE(0x184d2a50, 0)
      b.writeUInt32LE(4, 4)
      b.writeUInt32LE(n, 8)
      return b
    }
    const file = Buffer.concat([skip(f1.length), f1, skip(f2.length), f2])
    expect([...pzstdFrames(file)].map((f) => f.length)).toEqual([f1.length, f2.length])
    expect(() => [...pzstdFrames(Buffer.from('garbage!garbage!'))]).toThrow('Unexpected zstd data')
  })

  it('parses real CSV rows and skips the header / junk', () => {
    expect(parseRow(ROW1)).toMatchObject({ id: '00008', rating: 1866, rd: 76, popularity: 95, plays: 10675, moves: ['f2g3', 'e6e7', 'b2b1', 'b3c1', 'b1c1', 'h6c1'], themes: ['crushing', 'hangingPiece', 'long', 'middlegame'] })
    expect(parseRow('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags')).toBeNull()
    expect(parseRow('bad')).toBeNull()
    expect(parseRow('<x>,fen,m,1,2,3,4,t,u,o')).toBeNull()
  })

  it('filters by rating range and quality', () => {
    const p = parseRow(ROW2)!
    expect(qualifies(p)).toBe(true)
    expect(qualifies({ ...p, rating: 450 })).toBe(false)
    expect(qualifies({ ...p, rating: 2100 })).toBe(false)
    expect(qualifies({ ...p, rd: 120 })).toBe(false)
    expect(qualifies({ ...p, popularity: 60 })).toBe(false)
    expect(qualifies({ ...p, plays: 100 })).toBe(false)
  })

  it('maps ratings to 15 bands of 100', () => {
    expect(bandOf(500)).toBe(0)
    expect(bandOf(599)).toBe(0)
    expect(bandOf(1460)).toBe(9)
    expect(bandOf(2000)).toBe(14)
  })

  it('samples deterministically and uniformly-ish', () => {
    const run = () => {
      const r = new Reservoir<number>(100, rng(42))
      for (let i = 0; i < 10_000; i++) r.add(i)
      return r.items
    }
    expect(run()).toEqual(run())
    const mean = run().reduce((s, x) => s + x, 0) / 100
    expect(mean).toBeGreaterThan(3000)
    expect(mean).toBeLessThan(7000)
  })

  it('checks move legality and builds compact rows', () => {
    const p = parseRow(ROW2)!
    expect(isLegal(p)).toBe(true)
    expect(isLegal({ ...p, moves: ['d3d6', 'a1a8'] })).toBe(false)
    expect(toRow(p)).toEqual(['0000D', p.fen, 'd3d6 f8d8 d6d8 f6d8', 1460, 'advantage endgame short', ''])
  })
})
