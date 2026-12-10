import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { isPromotion, parseUci, pvToSan, toDests, turnColor } from './chess'

describe('chess helpers', () => {
  it('builds chessground dests from legal moves', () => {
    const dests = toDests(new Chess())
    expect(dests.get('e2')).toEqual(['e3', 'e4'])
    expect(dests.get('g1')?.sort()).toEqual(['f3', 'h3'])
    expect([...dests.values()].flat()).toHaveLength(20)
  })

  it('detects promotions', () => {
    const chess = new Chess('8/4P3/8/8/8/8/k7/4K3 w - - 0 1')
    expect(isPromotion(chess, 'e7', 'e8')).toBe(true)
    expect(isPromotion(chess, 'e1', 'd1')).toBe(false)
  })

  it('parses UCI moves', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' })
    expect(parseUci('g1f3')).toEqual({ from: 'g1', to: 'f3', promotion: undefined })
  })

  it('converts a PV to SAN and drops an illegal tail', () => {
    const fen = new Chess().fen()
    expect(pvToSan(fen, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3'])
    expect(pvToSan(fen, ['e2e4', 'e2e4', 'g1f3'])).toEqual(['e4'])
  })

  it('reports turn colour', () => {
    const chess = new Chess()
    expect(turnColor(chess)).toBe('white')
    chess.move('e4')
    expect(turnColor(chess)).toBe('black')
  })
})
