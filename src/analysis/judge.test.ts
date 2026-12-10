import { describe, expect, it } from 'vitest'
import type { Score } from '../engine/uci'
import { gameAccuracy, judge, moveAccuracy, winPercent, type Side } from './judge'

const cp = (v: number): Score => ({ cp: v })
const mate = (v: number): Score => ({ mate: v })

/** Mirrors lila AccuracyPercentTest.compute: initial eval 15cp then the given cps. */
const compute = (cps: number[], start: Side = 'w') => gameAccuracy([15, ...cps].map(cp), start)
const close = (a: number, b: number, d: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(d)

describe('gameAccuracy — Lichess AccuracyPercentTest vectors', () => {
  it('needs both sides to have moved', () => {
    expect(compute([])).toBeNull()
    expect(compute([15])).toBeNull()
    expect(compute([], 'b')).toBeNull()
    expect(compute([15], 'b')).toBeNull()
  })

  const cases: [string, number[], number, number, number, number][] = [
    // name, cps, white, whiteDelta, black, blackDelta
    ['two good moves', [15, 15], 100, 1, 100, 1],
    ['white blunders on first move', [-900, -900], 10, 5, 100, 1],
    ['black blunders on first move', [15, 900], 100, 1, 10, 5],
    ['both blunder on first move', [-900, 0], 10, 5, 10, 5],
    ['20 perfect moves', Array(20).fill(15), 100, 1, 100, 1],
    ['20 perfect moves and a white blunder', [...Array(20).fill(15), -900], 50, 5, 100, 1],
    ['21 perfect moves and a black blunder', [...Array(21).fill(15), 900], 100, 1, 50, 5],
    ['5 average moves (65 cpl) each', Array(5).fill([-50, 15]).flat(), 76, 8, 76, 8],
    ['50 average moves (65 cpl) each', Array(50).fill([-50, 15]).flat(), 76, 8, 76, 8],
    ['50 mediocre moves (150 cpl) each', Array(50).fill([-135, 15]).flat(), 54, 8, 54, 8],
    ['50 terrible moves (500 cpl) each', Array(50).fill([-435, 15]).flat(), 20, 8, 20, 8],
  ]
  it.each(cases)('%s', (_, cps, w, wd, b, bd) => {
    const a = compute(cps)!
    close(a.w, w, wd)
    close(a.b, b, bd)
  })

  const blackFirst: [string, number[], number, number, number, number][] = [
    ['two good moves', [15, 15], 100, 1, 100, 1],
    ['black blunders on first move', [900, 900], 100, 1, 10, 5],
    ['white blunders on first move', [15, -900], 10, 5, 100, 1],
    ['both blunder on first move', [900, 0], 10, 5, 10, 5],
  ]
  it.each(blackFirst)('black moves first: %s', (_, cps, w, wd, b, bd) => {
    const a = compute(cps, 'b')!
    close(a.w, w, wd)
    close(a.b, b, bd)
  })
})

describe('judge (lila Advice)', () => {
  it('uses win-chance drop thresholds 0.1 / 0.2 / 0.3 for the mover', () => {
    expect(judge(cp(0), cp(-10), 'w')).toBeNull()
    expect(judge(cp(0), cp(-60), 'w')).toBe('inaccuracy') // drop ≈ 0.11
    expect(judge(cp(0), cp(-120), 'w')).toBe('mistake') // ≈ 0.22
    expect(judge(cp(0), cp(-200), 'w')).toBe('blunder') // ≈ 0.36
    expect(judge(cp(0), cp(200), 'b')).toBe('blunder')
    expect(judge(cp(0), cp(200), 'w')).toBeNull() // improving is never bad
  })

  it('judges by win chance, not raw centipawns (a 300cp swing when already crushing is fine)', () => {
    expect(judge(cp(1500), cp(1200), 'w')).toBeNull()
    expect(judge(cp(900), cp(600), 'w')).toBe('inaccuracy') // 0.93 → 0.80 win chance
  })

  it('allowing a forced mate', () => {
    expect(judge(cp(0), mate(-5), 'w')).toBe('blunder')
    expect(judge(cp(-800), mate(-5), 'w')).toBe('mistake')
    expect(judge(cp(-1200), mate(-5), 'w')).toBe('inaccuracy')
    expect(judge(cp(0), mate(5), 'b')).toBe('blunder') // white now mates black
  })

  it('losing a forced mate', () => {
    expect(judge(mate(3), cp(200), 'w')).toBe('blunder')
    expect(judge(mate(3), cp(800), 'w')).toBe('mistake')
    expect(judge(mate(3), cp(1500), 'w')).toBe('inaccuracy')
    expect(judge(mate(3), mate(-2), 'w')).toBe('blunder')
    expect(judge(mate(-3), cp(-200), 'b')).toBe('blunder')
  })

  it('a slower mate is not judged', () => {
    expect(judge(mate(2), mate(4), 'w')).toBeNull()
  })
})

describe('accuracy helpers', () => {
  it('move accuracy is 100 when the position does not get worse, and drops with the loss', () => {
    expect(moveAccuracy(50, 60)).toBe(100)
    expect(moveAccuracy(50, 50)).toBe(100)
    expect(moveAccuracy(60, 50)).toBeLessThan(moveAccuracy(55, 50))
    expect(moveAccuracy(100, 0)).toBe(0)
  })

  it('win percent is 50 at equality and saturates for mates', () => {
    expect(winPercent(cp(0))).toBe(50)
    expect(winPercent(mate(1))).toBe(winPercent(cp(1000)))
    expect(winPercent(mate(-1))).toBe(winPercent(cp(-5000)))
  })
})
