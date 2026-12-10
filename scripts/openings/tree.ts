/**
 * Builds a repertoire tree from real data:
 *  - the user's move = the most-played club move that Stockfish approves (loses ≤ maxUserLossCp);
 *  - the opponent's moves = the replies club players actually play most (share/games thresholds);
 *  - traps = popular moves that Stockfish says lose ≥ TRAP_MIN_DROP win chance (Lichess blunder line).
 * Pure: data comes in through `Sources`, so tests can run on fake explorer/engine data.
 */
import { Chess } from 'chess.js'

export interface ExplorerMove {
  san: string
  /** Normalised UCI (castling as e1g1, like chess.js). */
  uci: string
  games: number
}

export interface Eval {
  /** Centipawns from White's point of view (mates mapped to ±10000). */
  cp: number
  best: string
  pv: string[]
}

export interface Sources {
  explore(fen: string): Promise<{ total: number; moves: ExplorerMove[] }>
  evaluate(fen: string): Promise<Eval>
}

export interface TreeOptions {
  /** Stop lines at this many plies from the initial position. */
  maxPly: number
  /** Positions reached by fewer club games end the line. */
  minGames: number
  /** Opponent replies need at least this share of the position's games… */
  minReplyShare: number
  /** …and at most this many replies are followed per position. */
  maxReplies: number
  /** Most lines this chapter may produce. */
  maxLines: number
  /** User candidate moves need at least this share. */
  minUserShare: number
  /** A popular user move is accepted when it loses at most this much vs the engine's best. */
  maxUserLossCp: number
  /** Opponent replies already covered by another chapter (UCI, at the chapter root only). */
  excludeAtRoot?: string[]
}

export type TrapKind = 'punish' | 'avoid'

export interface Trap {
  kind: TrapKind
  /** UCI moves from the initial position to where the trap starts. */
  path: string[]
  /** The tempting/losing move (by the opponent for punish, by the user for avoid). */
  bad: string
  /** Engine line after the bad move (punish: the user's punishment; avoid: how it gets punished). */
  line: string[]
  /** For avoid traps: the safe move the user should play instead. */
  safe?: string
  /** Win-chance drop of the bad move, Lichess [-1, 1] scale. */
  drop: number
  games: number
}

export interface Line {
  moves: string[]
  /** How many club games reached the end of the line. */
  games: number
}

/** Lichess winning chances in [-1, 1] (same formula as the app). */
export const winningChances = (cp: number) => {
  const c = Math.max(-1000, Math.min(1000, cp))
  return 2 / (1 + Math.exp(-0.00368208 * c)) - 1
}
/** Lichess Advice blunder threshold: a win-chance drop of 0.3. */
export const TRAP_MIN_DROP = 0.3
const TRAP_MIN_SHARE = 0.02
const MAX_TRAPS = 6
const TRAP_LINE_PLIES = 6

const turnOf = (fen: string) => (fen.split(' ')[1] === 'b' ? 'b' : 'w')
const pov = (cp: number, side: 'w' | 'b') => (side === 'w' ? cp : -cp)

export function playUci(fen: string, uci: string): string {
  const c = new Chess(fen)
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  return c.fen()
}

interface Node {
  fen: string
  path: string[]
  prob: number
  games: number
}

/**
 * Expands the chapter best-first by how likely each position is to appear in a real game,
 * so the line budget goes to the lines you'll actually meet.
 */
export async function buildTree(rootPath: string[], side: 'w' | 'b', src: Sources, o: TreeOptions) {
  let fen = new Chess().fen()
  for (const uci of rootPath) fen = playUci(fen, uci)

  const lines: Line[] = []
  const traps: Trap[] = []
  const frontier: Node[] = [{ fen, path: rootPath, prob: 1, games: Infinity }]

  const closeLine = (n: Node) => lines.push({ moves: n.path, games: Number.isFinite(n.games) ? n.games : 0 })

  while (frontier.length) {
    frontier.sort((a, b) => b.prob - a.prob)
    const node = frontier.shift()!
    if (node.path.length >= o.maxPly) {
      closeLine(node)
      continue
    }
    const [data, here] = await Promise.all([src.explore(node.fen), src.evaluate(node.fen)])
    if (data.total < o.minGames || data.moves.length === 0) {
      closeLine(node)
      continue
    }
    const mover = turnOf(node.fen)

    if (mover === side) {
      // --- user's move: most popular engine-approved move ---
      const candidates = data.moves.filter((m) => m.games / data.total >= o.minUserShare).slice(0, 4)
      let chosen: string | undefined
      const avoid: Trap[] = []
      const candidateEvals = await Promise.all(candidates.map((m) => src.evaluate(playUci(node.fen, m.uci))))
      for (const [k, m] of candidates.entries()) {
        const ev = candidateEvals[k]
        const loss = pov(here.cp, side) - pov(ev.cp, side)
        if (loss <= o.maxUserLossCp) {
          chosen ??= m.uci
        } else {
          // a popular user move that loses a lot = a trap to avoid
          const drop = winningChances(pov(here.cp, side)) - winningChances(pov(ev.cp, side))
          if (drop >= TRAP_MIN_DROP) avoid.push({ kind: 'avoid', path: node.path, bad: m.uci, line: ev.pv.slice(0, TRAP_LINE_PLIES), drop, games: m.games })
        }
      }
      chosen ??= here.best
      for (const t of avoid) traps.push({ ...t, safe: chosen })
      frontier.push({ fen: playUci(node.fen, chosen), path: [...node.path, chosen], prob: node.prob, games: data.total })
      continue
    }

    // --- opponent's replies ---
    const atRoot = node.path.length === rootPath.length
    const replies = data.moves
      .filter((m) => m.games / data.total >= o.minReplyShare && m.games >= o.minGames)
      .filter((m) => !(atRoot && o.excludeAtRoot?.includes(m.uci)))
      .slice(0, o.maxReplies)

    // traps: popular replies that lose a lot
    const trapCandidates = data.moves.filter((m) => m.games / data.total >= TRAP_MIN_SHARE).slice(0, 8)
    const trapEvals = await Promise.all(trapCandidates.map((m) => src.evaluate(playUci(node.fen, m.uci))))
    for (const [k, m] of trapCandidates.entries()) {
      const ev = trapEvals[k]
      const drop = winningChances(pov(here.cp, mover)) - winningChances(pov(ev.cp, mover))
      if (drop >= TRAP_MIN_DROP) traps.push({ kind: 'punish', path: node.path, bad: m.uci, line: ev.pv.slice(0, TRAP_LINE_PLIES), drop, games: m.games })
    }

    const leavesIfExpanded = lines.length + frontier.length + replies.length
    if (replies.length === 0 || leavesIfExpanded > o.maxLines) {
      // budget reached (or nothing popular): keep the single most common reply so the line still ends on our move
      const top = data.moves[0]
      if (replies.length === 0 || lines.length + frontier.length + 1 > o.maxLines) {
        closeLine(node)
        continue
      }
      frontier.push({ fen: playUci(node.fen, top.uci), path: [...node.path, top.uci], prob: node.prob, games: top.games })
      continue
    }
    for (const m of replies) {
      frontier.push({ fen: playUci(node.fen, m.uci), path: [...node.path, m.uci], prob: (node.prob * m.games) / data.total, games: m.games })
    }
  }

  // Lines should end with the user's move (nothing to "answer" otherwise).
  const finished = lines.map((l) => {
    let f = new Chess().fen()
    for (const u of l.moves) f = playUci(f, u)
    return turnOf(f) === side && l.moves.length > rootPath.length ? { ...l, moves: l.moves.slice(0, -1) } : l
  })

  const unique = new Map<string, Line>()
  for (const l of finished) if (!unique.has(l.moves.join(' '))) unique.set(l.moves.join(' '), l)
  const bestTraps = dedupeTraps(traps)
    .sort((a, b) => b.games * b.drop - a.games * a.drop)
    .slice(0, MAX_TRAPS)
  return { lines: [...unique.values()], traps: bestTraps }
}

function dedupeTraps(traps: Trap[]) {
  const seen = new Set<string>()
  return traps.filter((t) => {
    const k = `${t.kind}:${t.path.join(' ')}:${t.bad}`
    if (seen.has(k) || t.line.length === 0) return false
    seen.add(k)
    return true
  })
}
