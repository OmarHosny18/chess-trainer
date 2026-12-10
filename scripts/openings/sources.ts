/** Real data sources for the build: Lichess explorer (cached on disk), Stockfish (Node), Lichess opening names. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { Chess } from 'chess.js'
import type { Eval, ExplorerMove, Sources } from './tree.ts'

// stockfish.js (emscripten) sets the global fetch to null when it loads in Node — keep the real one.
const httpFetch = globalThis.fetch.bind(globalThis)

const CACHE = 'scripts/.cache'
const EXPLORER = 'https://explorer.lichess.ovh/lichess'
/** Club level: Lichess 1200–1800 (≈ chess.com 900–1500), blitz/rapid/classical. */
export const EXPLORER_PARAMS = 'variant=standard&speeds=blitz,rapid,classical&ratings=1200,1400,1600,1800&topGames=0&recentGames=0'
export const ENGINE_DEPTH = 18

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const sha = (s: string) => createHash('sha1').update(s).digest('hex')

function cached<T>(file: string, make: () => Promise<T>): Promise<T> {
  if (existsSync(file)) return Promise.resolve(JSON.parse(readFileSync(file, 'utf8')) as T)
  return make().then((v) => {
    writeFileSync(file, JSON.stringify(v))
    return v
  })
}

interface RawMove {
  san: string
  white: number
  draws: number
  black: number
}

export function explorer(token: string): Sources['explore'] {
  mkdirSync(`${CACHE}/explorer`, { recursive: true })
  return async (fen) => {
    const url = `${EXPLORER}?${EXPLORER_PARAMS}&fen=${encodeURIComponent(fen)}`
    const raw = await cached(`${CACHE}/explorer/${sha(url)}.json`, async () => {
      // One request at a time (Lichess API etiquette); on 429 wait a full minute as Lichess asks.
      for (let attempt = 0; attempt < 5; attempt++) {
        const res = await httpFetch(url, { headers: { Authorization: `Bearer ${token}` } })
        if (res.status === 429) {
          console.warn('  explorer rate-limited, waiting 60 s…')
          await sleep(60_000)
          continue
        }
        if (!res.ok) throw new Error(`Explorer HTTP ${res.status} for ${fen}`)
        await sleep(150)
        return (await res.json()) as { white: number; draws: number; black: number; moves: RawMove[] }
      }
      throw new Error('Explorer kept rate-limiting')
    })
    // UCI from SAN via chess.js: the explorer writes castling as king-takes-rook (e1h1).
    const moves: ExplorerMove[] = raw.moves.map((m) => {
      const r = new Chess(fen).move(m.san)
      return { san: m.san, uci: r.lan, games: m.white + m.draws + m.black }
    })
    return { total: raw.white + raw.draws + raw.black, moves }
  }
}

/** Engines run in parallel worker threads; each Stockfish WASM instance is single-threaded. */
const POOL_SIZE = 6

interface Job {
  fen: string
  resolve: (e: Eval) => void
  reject: (err: Error) => void
}

function parseEval(fen: string, last: string, bestmove: string): Eval {
  const m = last.match(/score (cp|mate) (-?\d+).* pv (.+)$/)
  if (!m) throw new Error(`No eval for ${fen}`)
  const stm = fen.split(' ')[1] === 'w' ? 1 : -1
  const v = Number(m[2])
  const cp = m[1] === 'mate' ? (v > 0 ? 10000 : -10000) : v
  return { cp: stm * cp, best: bestmove.split(' ')[1], pv: m[3].trim().split(' ') }
}

/** Full Stockfish 19 (NNUE) in a pool of worker threads; evaluations cached on disk by FEN. */
export function stockfish(): { evaluate: Sources['evaluate']; quit: () => void } {
  mkdirSync(CACHE, { recursive: true })
  const file = `${CACHE}/evals-d${ENGINE_DEPTH}.json`
  const memo: Record<string, Eval> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const inflight = new Map<string, Promise<Eval>>()
  const waiting: Job[] = []
  let dirty = 0
  const save = () => writeFileSync(file, JSON.stringify(memo))

  const workers = Array.from({ length: POOL_SIZE }, () => {
    const w = { thread: new Worker(new URL('./sf-worker.ts', import.meta.url)), job: null as Job | null }
    w.thread.on('message', ({ fen, last, bestmove }: { fen: string; last: string; bestmove: string }) => {
      const job = w.job!
      w.job = null
      try {
        job.resolve(parseEval(fen, last, bestmove))
      } catch (err) {
        job.reject(err as Error)
      }
      pump()
    })
    w.thread.on('error', (err: Error) => w.job?.reject(err))
    return w
  })

  function pump() {
    for (const w of workers) {
      if (w.job || waiting.length === 0) continue
      w.job = waiting.shift()!
      w.thread.postMessage({ fen: w.job.fen, depth: ENGINE_DEPTH })
    }
  }

  const evaluate = (fen: string): Promise<Eval> => {
    if (memo[fen]) return Promise.resolve(memo[fen])
    const running = inflight.get(fen)
    if (running) return running
    const done = new Promise<Eval>((resolve, reject) => {
      waiting.push({ fen, resolve, reject })
      pump()
    }).then((ev) => {
      memo[fen] = ev
      if (++dirty % 25 === 0) save()
      return ev
    })
    void done.finally(() => inflight.delete(fen))
    inflight.set(fen, done)
    return done
  }

  return {
    evaluate,
    quit: () => {
      save()
      for (const w of workers) void w.thread.terminate()
    },
  }
}

export interface OpeningName {
  eco: string
  name: string
}

/** Lichess chess-openings (CC0): EPD → name, for naming lines and traps. */
export async function openingNames(): Promise<Map<string, OpeningName>> {
  mkdirSync(CACHE, { recursive: true })
  const tsv = await cached(`${CACHE}/openings-tsv.json`, async () => {
    const parts = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((f) => httpFetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${f}.tsv`).then((r) => r.text())),
    )
    return parts.join('\n')
  })
  const names = new Map<string, OpeningName>()
  for (const row of tsv.split('\n')) {
    const [eco, name, pgn] = row.split('\t')
    if (!pgn || eco === 'eco') continue
    const c = new Chess()
    try {
      c.loadPgn(pgn)
    } catch {
      continue
    }
    names.set(epd(c.fen()), { eco, name })
  }
  return names
}

export const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
