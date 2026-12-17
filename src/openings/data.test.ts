import { existsSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Course, CourseSummary } from './data'

const DIR = 'public/data/openings'
const index: CourseSummary[] = existsSync(`${DIR}/index.json`) ? JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) : []

const replay = (ucis: string[]) => {
  const c = new Chess()
  for (const u of ucis) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
  return c
}

describe('generated opening data', () => {
  it('has built courses, all of them known ones', () => {
    expect(index.length).toBeGreaterThan(0)
    for (const c of index) expect(['caro-kann', 'london', 'qgd', 'queens-gambit']).toContain(c.id)
  })

  describe.each(index.map((c) => [c.id] as const))('%s', (id) => {
    const course: Course = JSON.parse(readFileSync(`${DIR}/${id}.json`, 'utf8'))

    it('has 10–30 lines, all legal, unique, ending on your move, matching their SAN', () => {
      expect(course.lines.length).toBeGreaterThanOrEqual(10)
      expect(course.lines.length).toBeLessThanOrEqual(30)
      expect(new Set(course.lines.map((l) => l.id)).size).toBe(course.lines.length)
      for (const l of course.lines) {
        const c = replay(l.moves) // throws on an illegal move
        expect(c.history()).toEqual(l.sans)
        // after your last move it is the opponent's turn
        expect(c.turn()).not.toBe(course.side)
        expect(course.chapters.some((ch) => ch.id === l.chapter)).toBe(true)
      }
    })

    it('every chapter has lines that start with its root moves', () => {
      for (const ch of course.chapters) {
        const lines = course.lines.filter((l) => l.chapter === ch.id)
        expect(lines.length, ch.id).toBeGreaterThan(0)
        const root = ch.root.split(' ')
        for (const l of lines) expect(l.sans.slice(0, root.length)).toEqual(root)
      }
    })

    it('traps are legal and well-formed', () => {
      for (const t of course.traps) {
        const c = replay(t.path)
        const bySide = c.turn()
        // punish: the opponent makes the mistake; avoid: you do
        expect(bySide === course.side).toBe(t.kind === 'avoid')
        replay([...t.path, t.bad, ...t.line])
        if (t.kind === 'avoid') replay([...t.path, t.safe!])
        expect(t.drop).toBeGreaterThanOrEqual(0.3)
      }
    })
  })
})
