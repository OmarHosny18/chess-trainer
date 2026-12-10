/** One Stockfish (full NNUE) per worker thread: the emscripten module supports one instance per thread. */
import { createRequire } from 'node:module'
import { parentPort } from 'node:worker_threads'

const require = createRequire(import.meta.url)
let onLine: (l: string) => void = () => {}
const engine = require('stockfish')('single', (l: string) => onLine(l)) as { processCommand(cmd: string): void }
engine.processCommand('uci')
engine.processCommand('setoption name Hash value 64')

parentPort!.on('message', ({ fen, depth }: { fen: string; depth: number }) => {
  let last = ''
  onLine = (l) => {
    if (l.startsWith('info') && l.includes(' pv ') && !l.includes('bound')) last = l
    if (l.startsWith('bestmove')) parentPort!.postMessage({ fen, last, bestmove: l })
  }
  engine.processCommand(`position fen ${fen}`)
  engine.processCommand(`go depth ${depth}`)
})
