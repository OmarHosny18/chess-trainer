import { describe, expect, it } from 'vitest'
import { formatScore, parseInfo, toWhitePov, winningChances } from './uci'

describe('parseInfo', () => {
  it('parses a multipv cp line', () => {
    const l = parseInfo('info depth 18 seldepth 24 multipv 2 score cp -35 nodes 1000 nps 5 pv e7e5 g1f3 b8c6')
    expect(l).toEqual({ multipv: 2, depth: 18, score: { cp: -35 }, pv: ['e7e5', 'g1f3', 'b8c6'] })
  })

  it('parses mate scores and defaults multipv to 1', () => {
    expect(parseInfo('info depth 5 score mate -3 pv h7h8q')).toEqual({ multipv: 1, depth: 5, score: { mate: -3 }, pv: ['h7h8q'] })
  })

  it('ignores bound-only scores, non-pv info and other output', () => {
    expect(parseInfo('info depth 10 score cp 20 lowerbound pv e2e4')).toBeNull()
    expect(parseInfo('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull()
    expect(parseInfo('bestmove e2e4 ponder e7e5')).toBeNull()
    expect(parseInfo('info string NNUE evaluation enabled')).toBeNull()
    expect(parseInfo('info depth x score cp 1 pv e2e4')).toBeNull()
  })
})

describe('scores', () => {
  it('flips to White POV only when Black is to move', () => {
    expect(toWhitePov({ cp: 50 }, 'w')).toEqual({ cp: 50 })
    expect(toWhitePov({ cp: 50 }, 'b')).toEqual({ cp: -50 })
    expect(toWhitePov({ mate: 2 }, 'b')).toEqual({ mate: -2 })
  })

  it('winning chances are symmetric, bounded and monotonic', () => {
    expect(winningChances({ cp: 0 })).toBe(0)
    expect(winningChances({ cp: 300 })).toBeCloseTo(-winningChances({ cp: -300 }))
    expect(winningChances({ cp: 5000 })).toBe(winningChances({ cp: 1000 }))
    expect(winningChances({ cp: 100 })).toBeLessThan(winningChances({ cp: 200 }))
    expect(winningChances({ mate: 1 })).toBeGreaterThan(winningChances({ cp: 1000 }))
    expect(winningChances({ mate: -1 })).toBeLessThan(-0.99)
  })

  it('formats scores', () => {
    expect(formatScore({ cp: 125 })).toBe('+1.25')
    expect(formatScore({ cp: -40 })).toBe('-0.40')
    expect(formatScore({ cp: 0 })).toBe('0.00')
    expect(formatScore({ mate: -2 })).toBe('#-2')
  })
})
