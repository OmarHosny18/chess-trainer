import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { buildTree, type Eval, type ExplorerMove, type Sources, type TreeOptions } from './tree.ts'

const san2uci = (path: string[], san: string) => {
  const c = new Chess()
  for (const s of path) c.move(s)
  const m = c.move(san)
  return m.lan
}

/**
 * Fake data keyed by SAN path. explorer: path → [san, games][]; evals: path → cp (White POV).
 * Unknown positions: no games (line ends) and eval 0.
 */
function fakeSources(explorer: Record<string, [string, number][]>, evals: Record<string, number>, best: Record<string, string> = {}): Sources {
  const pathOf = new Map<string, string[]>()
  const index = (path: string[]) => {
    const c = new Chess()
    for (const s of path) c.move(s)
    pathOf.set(c.fen(), path)
    return c
  }
  // register every prefix and every child so FEN → path lookups work
  for (const key of Object.keys(explorer)) {
    const path = key ? key.split(' ') : []
    index(path)
    for (const [san] of explorer[key]) index([...path, san])
  }
  for (const key of Object.keys(evals)) index(key ? key.split(' ') : [])
  return {
    async explore(fen) {
      const path = pathOf.get(fen) ?? []
      const rows = explorer[path.join(' ')] ?? []
      const moves: ExplorerMove[] = rows.map(([san, games]) => ({ san, uci: san2uci(path, san), games }))
      return { total: moves.reduce((s, m) => s + m.games, 0), moves }
    },
    async evaluate(fen): Promise<Eval> {
      const path = pathOf.get(fen) ?? []
      const key = path.join(' ')
      const b = best[key]
      return { cp: evals[key] ?? 0, best: b ? san2uci(path, b) : '', pv: b ? [san2uci(path, b)] : ['a2a3'] }
    },
  }
}

const OPTS: TreeOptions = {
  maxPly: 8,
  minGames: 100,
  minReplyShare: 0.1,
  maxReplies: 3,
  maxLines: 10,
  minUserShare: 0.05,
  maxUserLossCp: 30,
}

const rootUci = ['d2d4', 'd7d5', 'c2c4']

describe('buildTree', () => {
  const explorer = {
    'd4 d5 c4': [['e6', 6000], ['c6', 3000], ['Nc6', 300], ['h5', 700]] as [string, number][],
    // user (White) to move after 3...e6: Nc3 popular & fine, Bg5?? popular & bad
    'd4 d5 c4 e6': [['Bg5', 3000], ['Nc3', 2500], ['Nf3', 500]] as [string, number][],
    'd4 d5 c4 e6 Nc3': [['Nf6', 2000]] as [string, number][],
    'd4 d5 c4 c6': [['Nf3', 3000]] as [string, number][],
    'd4 d5 c4 c6 Nf3': [['Nf6', 2500]] as [string, number][],
  }
  const evals = {
    'd4 d5 c4': 30,
    'd4 d5 c4 h5': 250, // 3...h5 is a bad reply → punish trap
    'd4 d5 c4 e6': 30,
    'd4 d5 c4 e6 Bg5': -300, // 4.Bg5?? hangs → avoid trap
    'd4 d5 c4 e6 Nc3': 25,
    'd4 d5 c4 e6 Nf3': 28,
    'd4 d5 c4 c6': 30,
    'd4 d5 c4 c6 Nf3': 30,
  }

  it('follows popular replies and picks the most-played engine-approved user move', async () => {
    const { lines } = await buildTree(rootUci, 'w', fakeSources(explorer, evals), OPTS)
    const sans = lines.map((l) => {
      const c = new Chess()
      for (const u of l.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4) })
      return c.history().join(' ')
    })
    // Bg5 is the most played but loses → Nc3 chosen; c6 line continues with Nf3.
    expect(sans).toContain('d4 d5 c4 e6 Nc3')
    expect(sans).toContain('d4 d5 c4 c6 Nf3')
    // Nc6 (5%) is below the reply share; h5 (7%) too
    expect(sans.some((s) => s.includes('Nc6') || s.includes('h5'))).toBe(false)
    // every line ends on the user's (White's) move
    for (const l of lines) expect(l.moves.length % 2).toBe(1)
  })

  it('finds a trap to punish and a trap to avoid', async () => {
    const { traps } = await buildTree(rootUci, 'w', fakeSources(explorer, evals), OPTS)
    const punish = traps.find((t) => t.kind === 'punish')!
    expect(punish.bad).toBe('h7h5')
    expect(punish.path).toEqual(rootUci)
    const avoid = traps.find((t) => t.kind === 'avoid')!
    expect(avoid.bad).toBe('c1g5')
    expect(avoid.safe).toBe('b1c3')
    expect(avoid.drop).toBeGreaterThanOrEqual(0.3)
  })

  it('respects the line budget and root exclusions', async () => {
    const one = await buildTree(rootUci, 'w', fakeSources(explorer, evals), { ...OPTS, maxLines: 1 })
    expect(one.lines).toHaveLength(1)
    const noE6 = await buildTree(rootUci, 'w', fakeSources(explorer, evals), { ...OPTS, excludeAtRoot: ['e7e6'] })
    expect(noE6.lines.every((l) => l.moves[3] !== 'e7e6')).toBe(true)
  })

  it('falls back to the engine move when no popular move is good enough', async () => {
    const ex = { 'd4 d5 c4': [['e6', 1000]] as [string, number][], 'd4 d5 c4 e6': [['Bg5', 1000]] as [string, number][] }
    const ev = { 'd4 d5 c4 e6': 30, 'd4 d5 c4 e6 Bg5': -300 }
    const { lines } = await buildTree(rootUci, 'w', fakeSources(ex, ev, { 'd4 d5 c4 e6': 'Nf3' }), OPTS)
    expect(lines[0].moves).toEqual([...rootUci, 'e7e6', 'g1f3'])
  })
})

