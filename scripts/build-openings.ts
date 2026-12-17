/**
 * Builds public/data/openings/*.json from Lichess club games + Stockfish.
 *   node --env-file=.env scripts/build-openings.ts [--only=queens-gambit,london]
 * Needs LICHESS_TOKEN (no scopes). Responses and evals are cached in scripts/.cache, so reruns are fast.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { COURSES, LINES_PER_COURSE, PLIES_PAST_ROOT } from './openings/courses.ts'
import { ENGINE_DEPTH, epd, EXPLORER_PARAMS, explorer, openingNames, stockfish, type OpeningName } from './openings/sources.ts'
import { buildTree, playUci, type Trap } from './openings/tree.ts'

const OUT = 'public/data/openings'

const token = process.env.LICHESS_TOKEN
if (!token) {
  console.error('LICHESS_TOKEN is missing (see .env.example).')
  process.exit(1)
}

/** Optional subset of course ids (the rest of the courses are skipped). */
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')
const selected = only ? COURSES.filter((c) => only.includes(c.id)) : COURSES
if (only && selected.length !== only.length) {
  console.error(`Unknown course id in --only. Known: ${COURSES.map((c) => c.id).join(', ')}`)
  process.exit(1)
}

const id = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 8)

function sansOf(ucis: string[]) {
  const c = new Chess()
  return ucis.map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)
}

function rootUcis(root: string) {
  const c = new Chess()
  return root.split(' ').map((san) => c.move(san).lan)
}

/** Opening name at each ply where the Lichess list names the position: [ply, name][] */
function notesFor(ucis: string[], names: Map<string, OpeningName>) {
  const out: [number, string][] = []
  let fen = new Chess().fen()
  let last = ''
  ucis.forEach((u, i) => {
    fen = playUci(fen, u)
    const n = names.get(epd(fen))
    if (n && n.name !== last) {
      out.push([i + 1, `${n.eco} · ${n.name}`])
      last = n.name
    }
  })
  return out
}

function deepestName(ucis: string[], names: Map<string, OpeningName>) {
  return notesFor(ucis, names).at(-1)?.[1]
}

const names = await openingNames()
const explore = explorer(token)
const engine = stockfish()
const sources = { explore, evaluate: engine.evaluate }
mkdirSync(OUT, { recursive: true })

const index = []
try {
  for (const course of selected) {
    console.log(`\n${course.name} (${course.side === 'w' ? 'White' : 'Black'})`)
    const perChapter = Math.floor(LINES_PER_COURSE / course.chapters.length)
    const lines = []
    const traps = []
    const chapters = []
    for (const ch of course.chapters) {
      const root = rootUcis(ch.root)
      const rootName = deepestName(root, names)
      const exclude = ch.exclude?.map((san) => {
        const c = new Chess()
        for (const u of root) c.move({ from: u.slice(0, 2), to: u.slice(2, 4) })
        return c.move(san).lan
      })
      const tree = await buildTree(root, course.side, sources, {
        maxPly: root.length + PLIES_PAST_ROOT,
        minGames: 2000,
        minReplyShare: 0.1,
        maxReplies: 3,
        maxLines: perChapter,
        minUserShare: 0.05,
        maxUserLossCp: 30,
        excludeAtRoot: exclude,
      })
      console.log(`  ${ch.name}: ${tree.lines.length} lines, ${tree.traps.length} traps  [Lichess name at root: ${rootName ?? '—'}]`)
      chapters.push({ id: ch.id, name: ch.name, root: ch.root, lichessName: rootName ?? null })
      for (const l of tree.lines) {
        lines.push({
          id: id(l.moves.join(' ')),
          chapter: ch.id,
          name: deepestName(l.moves, names) ?? ch.name,
          moves: l.moves,
          sans: sansOf(l.moves),
          notes: notesFor(l.moves, names),
          games: l.games,
        })
      }
      for (const t of tree.traps) traps.push(trapJson(t, ch.id))
    }
    const data = {
      id: course.id,
      name: course.name,
      side: course.side,
      chapters,
      lines,
      traps,
      source: {
        explorer: `${'https://explorer.lichess.ovh/lichess'}?${EXPLORER_PARAMS}`,
        engine: `Stockfish 19 NNUE, depth ${ENGINE_DEPTH}`,
        names: 'lichess-org/chess-openings (CC0)',
        built: new Date().toISOString().slice(0, 10),
      },
    }
    writeFileSync(`${OUT}/${course.id}.json`, JSON.stringify(data))
    const preview = (() => {
      let f = new Chess().fen()
      for (const u of rootUcis(course.chapters[0].root).slice(0, course.side === 'w' ? 3 : 2)) f = playUci(f, u)
      return f
    })()
    index.push({ id: course.id, name: course.name, side: course.side, chapters: chapters.length, lines: lines.length, traps: traps.length, previewFen: preview })
  }
  writeFileSync(`${OUT}/index.json`, JSON.stringify(index, null, 2))
  console.log(`\nWrote ${OUT}/index.json and ${index.length} courses.`)
} finally {
  engine.quit()
}

function trapJson(t: Trap, chapter: string) {
  const all = [...t.path, t.bad, ...t.line]
  const sans = (() => {
    // the engine line can end illegally after the bad move only if stale; keep the legal prefix
    const c = new Chess()
    const out: string[] = []
    for (const u of all) {
      try {
        out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)
      } catch {
        break
      }
    }
    return out
  })()
  const legal = all.slice(0, sans.length)
  return {
    id: id(`${t.kind}:${legal.join(' ')}`),
    chapter,
    kind: t.kind,
    name: deepestName([...t.path, t.bad], names) ?? null,
    path: t.path,
    bad: t.bad,
    safe: t.safe ?? null,
    line: legal.slice(t.path.length + 1),
    sans,
    drop: Math.round(t.drop * 100) / 100,
    games: t.games,
  }
}
