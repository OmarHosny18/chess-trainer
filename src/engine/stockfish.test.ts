import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Fake worker: records commands; tests push engine output with emit(). */
class FakeWorker {
  static last: FakeWorker
  sent: string[] = []
  onmessage: ((e: { data: string }) => void) | null = null
  onerror: ((e: { message: string }) => void) | null = null
  constructor() {
    FakeWorker.last = this
  }
  postMessage(cmd: string) {
    this.sent.push(cmd)
  }
  terminate() {}
  emit(...lines: string[]) {
    for (const data of lines) this.onmessage?.({ data })
  }
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

async function readyEngine() {
  const { Engine } = await import('./stockfish')
  const engine = new Engine()
  const w = FakeWorker.last
  w.emit('uciok', 'readyok')
  await engine.ready
  return { engine, w }
}

beforeEach(() => vi.stubGlobal('Worker', FakeWorker))
afterEach(() => vi.unstubAllGlobals())

describe('Engine', () => {
  it('handshakes, then runs a search and resolves the best move', async () => {
    const { engine, w } = await readyEngine()
    expect(w.sent.slice(0, 2)).toEqual(['uci', 'isready'])
    const infos: number[] = []
    const p = engine.analyze(START, { depth: 12, multiPv: 2 }, (l) => infos.push(l.depth))
    expect(w.sent.slice(-3)).toEqual(['setoption name MultiPV value 2', `position fen ${START}`, 'go depth 12'])
    w.emit('info depth 12 multipv 1 score cp 30 pv e2e4', 'bestmove e2e4 ponder e7e5')
    await expect(p).resolves.toBe('e2e4')
    expect(infos).toEqual([12])
  })

  it('queues a search requested before the engine is ready', async () => {
    const { Engine } = await import('./stockfish')
    const engine = new Engine()
    const w = FakeWorker.last
    engine.analyze(START, {}, () => {})
    expect(w.sent).not.toContain('go depth 18')
    w.emit('uciok', 'readyok')
    expect(w.sent).toContain('go depth 18')
  })

  it('cancels a running search and never delivers its stale output', async () => {
    const { engine, w } = await readyEngine()
    const stale = vi.fn()
    const first = engine.analyze(START, {}, stale)
    const second = engine.analyze(AFTER_E4, {}, () => {})

    expect(w.sent.at(-1)).toBe('stop')
    await expect(first).resolves.toBeNull()
    w.emit('info depth 9 score cp 10 pv d2d4', 'bestmove d2d4') // late output of the cancelled search
    expect(stale).not.toHaveBeenCalled()
    expect(w.sent.slice(-2)).toEqual([`position fen ${AFTER_E4}`, 'go depth 18'])

    w.emit('bestmove e7e5')
    await expect(second).resolves.toBe('e7e5')
  })

  it('resolves null when there is no legal move', async () => {
    const { engine, w } = await readyEngine()
    const p = engine.analyze(START, {}, () => {})
    w.emit('bestmove (none)')
    await expect(p).resolves.toBeNull()
  })

  it('rejects malformed FENs without sending anything (no UCI command injection)', async () => {
    const { engine, w } = await readyEngine()
    const before = w.sent.length
    await expect(engine.analyze(`${START}\nquit`, {}, () => {})).rejects.toThrow('Invalid FEN')
    await expect(engine.analyze('not a fen', {}, () => {})).rejects.toThrow('Invalid FEN')
    expect(w.sent.length).toBe(before)
  })
})
