import { describe, expect, it } from 'vitest'
import { MAX_PGN_BYTES, parsePgn, PgnError } from './pgn'

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[White "OmarH0sny"]
[Black "Opponent"]
[Result "1-0"]
[WhiteElo "955"]
[TimeControl "600"]

1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57]} 2. Qh5 {[%clk 0:09:50]} 2... Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`

describe('parsePgn', () => {
  it('reads a chess.com PGN with clock comments', () => {
    const g = parsePgn(CHESSCOM)
    expect(g.headers.White).toBe('OmarH0sny')
    expect(g.headers.TimeControl).toBe('600')
    expect(g.moves).toHaveLength(7)
    expect(g.moves[6]).toEqual({ from: 'h5', to: 'f7', promotion: undefined })
    expect(g.startFen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
  })

  it('drops variations and NAGs, keeps the main line', () => {
    expect(parsePgn('1. e4 $1 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *').moves).toHaveLength(4)
  })

  it('honours a FEN start position and promotions', () => {
    const g = parsePgn('[SetUp "1"]\n[FEN "8/4P3/8/8/8/8/k7/4K3 w - - 0 1"]\n\n1. e8=N *')
    expect(g.startFen).toBe('8/4P3/8/8/8/8/k7/4K3 w - - 0 1')
    expect(g.moves[0]).toEqual({ from: 'e7', to: 'e8', promotion: 'n' })
  })

  it('keeps only the first game of a multi-game paste', () => {
    const g = parsePgn('[Event "a"]\n\n1. e4 e5 *\n\n[Event "b"]\n\n1. d4 d5 2. c4 *')
    expect(g.headers.Event).toBe('a')
    expect(g.moves).toHaveLength(2)
  })

  it('rejects empty, junk, illegal and oversized input with friendly errors', () => {
    expect(() => parsePgn('   ')).toThrow(PgnError)
    expect(() => parsePgn('[Event "x"]\n\n*')).toThrow('no moves')
    expect(() => parsePgn('hello world')).toThrow("Couldn't read")
    expect(() => parsePgn('1. e4 e5 2. Ke3 *')).toThrow("Couldn't read")
    expect(() => parsePgn('1. e4 '.padEnd(MAX_PGN_BYTES + 1, ' '))).toThrow('too large')
  })

  it('keeps header text as data (rendering escapes it)', () => {
    const g = parsePgn('[White "<img src=x onerror=alert(1)>"]\n\n1. e4 *')
    expect(g.headers.White).toBe('<img src=x onerror=alert(1)>')
  })
})
