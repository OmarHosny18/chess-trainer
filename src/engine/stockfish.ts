import { validateFen } from 'chess.js'
import { parseInfo, type EngineLine } from './uci'

const ENGINE_URL = '/engine/stockfish.js'

export interface AnalyzeOptions {
  depth?: number
  multiPv?: number
}

interface Job {
  fen: string
  depth: number
  multiPv: number
  onInfo: (line: EngineLine) => void
  resolve: (bestMove: string | null) => void
  cancelled: boolean
}

/**
 * Stockfish in a Web Worker. One search at a time: a new analyze() call cancels the running
 * search, and output from a cancelled search is never delivered (no stale evals).
 */
export class Engine {
  readonly ready: Promise<void>
  private worker = new Worker(ENGINE_URL)
  private isReady = false
  private current: Job | null = null
  private queued: Job | null = null
  private markReady!: () => void

  constructor() {
    this.ready = new Promise((resolve, reject) => {
      this.markReady = resolve
      this.worker.onerror = (e) => reject(new Error(`Engine failed to load: ${e.message}`))
    })
    this.worker.onmessage = (e: MessageEvent<string>) => this.handle(String(e.data))
    this.send('uci')
  }

  /** Resolves with the best move (UCI) or null if superseded/stopped. */
  analyze(fen: string, { depth = 18, multiPv = 1 }: AnalyzeOptions, onInfo: (l: EngineLine) => void) {
    // FEN goes into a UCI command string: validate so no extra commands can be smuggled in.
    if (!validateFen(fen).ok) return Promise.reject(new Error(`Invalid FEN: ${fen}`))
    return new Promise<string | null>((resolve) => {
      this.cancel(this.queued)
      this.queued = { fen, depth, multiPv, onInfo, resolve, cancelled: false }
      if (this.current) {
        this.cancel(this.current)
        this.send('stop')
      } else this.startQueued()
    })
  }

  stop() {
    this.cancel(this.queued)
    this.queued = null
    if (this.current) {
      this.cancel(this.current)
      this.send('stop')
    }
  }

  terminate() {
    this.stop()
    this.worker.terminate()
  }

  private cancel(job: Job | null) {
    if (job && !job.cancelled) {
      job.cancelled = true
      job.resolve(null)
    }
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd)
  }

  private startQueued() {
    if (!this.isReady || this.current || !this.queued) return
    const job = (this.current = this.queued)
    this.queued = null
    this.send(`setoption name MultiPV value ${job.multiPv}`)
    this.send(`position fen ${job.fen}`)
    this.send(`go depth ${job.depth}`)
  }

  private handle(line: string) {
    if (line === 'uciok') return this.send('isready')
    if (line === 'readyok') {
      if (!this.isReady) {
        this.isReady = true
        this.markReady()
      }
      return this.startQueued()
    }
    const job = this.current
    if (!job) return
    if (line.startsWith('bestmove')) {
      this.current = null
      const move = line.split(' ')[1]
      if (!job.cancelled) job.resolve(move && move !== '(none)' ? move : null)
      return this.startQueued()
    }
    if (job.cancelled) return
    const info = parseInfo(line)
    if (info) job.onInfo(info)
  }
}

let shared: Engine | null = null
/** Lazily created so the 1.8 MB engine only loads when a page actually needs it. */
export const getEngine = () => (shared ??= new Engine())
