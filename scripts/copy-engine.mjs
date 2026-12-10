// Copies the Stockfish lite single-threaded build (≈1.8 MB, no cross-origin isolation needed) into public/.
import { cpSync, mkdirSync } from 'node:fs'

const src = 'node_modules/stockfish/bin/stockfish-19-lite-single'
mkdirSync('public/engine', { recursive: true })
// The worker loads its .wasm from its own URL with .js swapped for .wasm, so names must match.
for (const ext of ['js', 'wasm']) cpSync(`${src}.${ext}`, `public/engine/stockfish.${ext}`)
