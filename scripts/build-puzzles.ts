/**
 * Builds public/data/puzzles/*.json from the Lichess puzzle database (CC0).
 *   node scripts/build-puzzles.ts
 * Downloads lichess_db_puzzle.csv.zst once into scripts/.cache (311 MB), then keeps 2,000 good puzzles
 * per 100-point band from 500 to 2000 (30,000 total), sampled deterministically.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { zstdDecompressSync } from 'node:zlib'
import {
  BAND,
  BANDS,
  bandOf,
  isLegal,
  parseRow,
  PER_BAND,
  pzstdFrames,
  qualifies,
  RATING_MIN,
  Reservoir,
  rng,
  toRow,
  type RawPuzzle,
} from './puzzles/lib.ts'

const URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const CACHE = 'scripts/.cache/lichess_db_puzzle.csv.zst'
const OUT = 'public/data/puzzles'
const SEED = 20261210

if (!existsSync(CACHE)) {
  console.log(`Downloading ${URL} (≈311 MB, once)…`)
  mkdirSync('scripts/.cache', { recursive: true })
  const res = await fetch(URL)
  if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${CACHE}.part`))
  renameSync(`${CACHE}.part`, CACHE)
}

const random = rng(SEED)
const bands = Array.from({ length: BANDS }, () => new Reservoir<RawPuzzle>(PER_BAND, random))
let rows = 0
let kept = 0
let carry = ''
const t0 = Date.now()
for (const frame of pzstdFrames(readFileSync(CACHE))) {
  const text = carry + zstdDecompressSync(frame).toString('utf8')
  const lines = text.split('\n')
  carry = lines.pop() ?? ''
  for (const line of lines) {
    const p = parseRow(line)
    if (!p) continue
    rows++
    if (!qualifies(p)) continue
    kept++
    bands[bandOf(p.rating)].add(p)
  }
}
console.log(`Read ${rows.toLocaleString()} puzzles in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${kept.toLocaleString()} pass the quality filter.`)

mkdirSync(OUT, { recursive: true })
const index = { bands: [] as { lo: number; hi: number; count: number; file: string }[], themes: {} as Record<string, number>, total: 0, source: '', built: '' }
for (const [i, band] of bands.entries()) {
  const lo = RATING_MIN + i * BAND
  const hi = i === BANDS - 1 ? lo + BAND : lo + BAND - 1
  const puzzles = band.items.filter(isLegal).sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id))
  if (puzzles.length < band.items.length) console.warn(`  band ${lo}: dropped ${band.items.length - puzzles.length} illegal puzzles`)
  for (const p of puzzles) for (const t of p.themes) index.themes[t] = (index.themes[t] ?? 0) + 1
  const file = `b${lo}.json`
  writeFileSync(`${OUT}/${file}`, JSON.stringify(puzzles.map(toRow)))
  index.bands.push({ lo, hi, count: puzzles.length, file })
  index.total += puzzles.length
  console.log(`  ${lo}–${hi}: ${puzzles.length}`)
}
index.source = 'Lichess puzzle database (CC0), https://database.lichess.org/#puzzles — filtered: RD ≤ 90, popularity ≥ 85, plays ≥ 500'
index.built = new Date().toISOString().slice(0, 10)
writeFileSync(`${OUT}/index.json`, JSON.stringify(index, null, 1))
console.log(`Wrote ${index.total.toLocaleString()} puzzles to ${OUT}/ (${Object.keys(index.themes).length} themes).`)
