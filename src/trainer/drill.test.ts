import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { autoReply, fenAt, isDone, isUserTurn, MAX_STRIKES, newDrill, showsArrow, tryMove, uciToMove } from './drill'

const START = new Chess().fen()
// 1.e4 e5 2.Nf3 Nc6 — user plays White
const LINE = ['e2e4', 'e7e5', 'g1f3', 'b8c6']

describe('drill', () => {
  it('advances on correct moves and auto-plays the other side', () => {
    let d = newDrill(START, LINE, 'w')
    expect(isUserTurn(d)).toBe(true)
    let r = tryMove(d, uciToMove('e2e4'))
    expect(r.result).toBe('correct')
    d = r.state
    expect(isUserTurn(d)).toBe(false)
    d = autoReply(d)
    expect(d.index).toBe(2)
    r = tryMove(d, uciToMove('g1f3'))
    d = autoReply(r.state)
    expect(isDone(d)).toBe(true)
    expect(fenAt(d)).toBe('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')
  })

  it('a wrong move stays put; after two strikes the arrow shows', () => {
    let d = newDrill(START, LINE, 'w')
    let r = tryMove(d, uciToMove('d2d4'))
    expect(r.result).toBe('wrong')
    expect(r.state.index).toBe(0)
    expect(showsArrow(r.state)).toBe(false)
    r = tryMove(r.state, uciToMove('c2c4'))
    expect(r.state.strikes).toBe(MAX_STRIKES)
    expect(showsArrow(r.state)).toBe(true)
    d = tryMove(r.state, uciToMove('e2e4')).state
    expect(d.strikes).toBe(0) // reset for the next move
    expect(d.mistakes).toBe(2)
  })

  it('the user can play Black: the first (White) move is auto-played', () => {
    let d = newDrill(START, LINE, 'b')
    expect(isUserTurn(d)).toBe(false)
    d = autoReply(d)
    expect(isUserTurn(d)).toBe(true)
    expect(tryMove(d, uciToMove('e7e5')).result).toBe('correct')
  })

  it('reports completion on the last move and ignores moves after it', () => {
    const d = newDrill(START, ['e2e4'], 'w')
    const r = tryMove(d, uciToMove('e2e4'))
    expect(r.result).toBe('complete')
    expect(tryMove(r.state, uciToMove('d2d4')).result).toBe('wrong')
  })

  it('promotion: matches the exact piece; an unspecified piece is accepted', () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'
    expect(tryMove(newDrill(fen, ['e7e8q'], 'w'), uciToMove('e7e8q')).result).toBe('complete')
    expect(tryMove(newDrill(fen, ['e7e8q'], 'w'), uciToMove('e7e8n')).result).toBe('wrong')
    expect(tryMove(newDrill(fen, ['e7e8q'], 'w'), { from: 'e7', to: 'e8' }).result).toBe('complete')
  })

  it('acceptMate: any checkmating move solves (puzzles); off by default', () => {
    // back-rank mate: Re1-e8# is the only mate in this position
    const fen = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1'
    const lineWithOtherMove = ['e1e7'] // pretend the stored solution were different
    const off = tryMove(newDrill(fen, lineWithOtherMove, 'w'), uciToMove('e1e8'))
    expect(off.result).toBe('wrong')
    const on = tryMove(newDrill(fen, lineWithOtherMove, 'w', true), uciToMove('e1e8'))
    expect(on.result).toBe('complete')
    expect(on.state.line).toEqual(['e1e8'])
    expect(tryMove(newDrill(fen, lineWithOtherMove, 'w', true), uciToMove('h2h3')).result).toBe('wrong') // not mate
  })
})
