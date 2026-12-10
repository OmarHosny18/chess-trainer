import { describe, expect, it, vi } from 'vitest'
import type { StoredGame } from './chesscom'
import { syncGames, type SyncDeps } from './sync'

const ME = 'OmarH0sny'
const ARCH = (m: string) => `https://api.chess.com/pub/player/omarh0sny/games/${m}`
const gameJson = (uuid: string) => ({
  url: 'https://www.chess.com/game/live/1',
  pgn: '1. e4 e5 *',
  time_control: '600',
  end_time: 1_765_000_000,
  rated: true,
  uuid,
  time_class: 'rapid',
  rules: 'chess',
  white: { rating: 955, result: 'win', username: ME },
  black: { rating: 972, result: 'resigned', username: 'opp' },
})

function fakeDeps(responses: Record<string, unknown>, done: string[] = []) {
  const archives = new Map(done.map((u) => [u, true]))
  const saved = new Map<string, StoredGame>()
  const deps: SyncDeps = {
    fetchJson: vi.fn(async (url: string) => {
      if (!(url in responses)) throw new Error(`unexpected fetch ${url}`)
      return responses[url]
    }),
    isArchiveDone: async (url) => archives.get(url) === true,
    markArchive: async (url, complete) => void archives.set(url, complete),
    saveGames: async (games) => {
      let fresh = 0
      for (const g of games) {
        if (!saved.has(g.id)) fresh++
        saved.set(g.id, g)
      }
      return fresh
    },
  }
  return { deps, archives, saved }
}

const NOW = new Date('2026-12-10T12:00:00Z')
const list = { archives: [ARCH('2026/11'), ARCH('2026/12')] }

describe('syncGames', () => {
  it('fetches every month once, marks finished months complete, counts new games', async () => {
    const { deps, archives, saved } = fakeDeps({
      'https://api.chess.com/pub/player/omarh0sny/games/archives': list,
      [ARCH('2026/11')]: { games: [gameJson('aaaaaaaa-1'), gameJson('aaaaaaaa-2')] },
      [ARCH('2026/12')]: { games: [gameJson('aaaaaaaa-3')] },
    })
    const progress: string[] = []
    const r = await syncGames(ME, deps, { signal: new AbortController().signal, now: NOW, onProgress: (p) => progress.push(p.label) })
    expect(r).toEqual({ months: 2, newGames: 3 })
    expect(saved.size).toBe(3)
    expect(archives.get(ARCH('2026/11'))).toBe(true) // November is over
    expect(archives.get(ARCH('2026/12'))).toBe(false) // December can still change
    expect(progress).toEqual(['2026-11', '2026-12'])
  })

  it('skips finished months on the next sync and only re-fetches the current one', async () => {
    const { deps } = fakeDeps(
      {
        'https://api.chess.com/pub/player/omarh0sny/games/archives': list,
        [ARCH('2026/12')]: { games: [gameJson('aaaaaaaa-3'), gameJson('aaaaaaaa-4')] },
      },
      [ARCH('2026/11')],
    )
    const r = await syncGames(ME, deps, { signal: new AbortController().signal, now: NOW })
    expect(r.months).toBe(1)
    expect(deps.fetchJson).toHaveBeenCalledTimes(2) // list + December only
  })

  it('stops between months when cancelled', async () => {
    const ctrl = new AbortController()
    const { deps } = fakeDeps({
      'https://api.chess.com/pub/player/omarh0sny/games/archives': list,
      [ARCH('2026/11')]: { games: [] },
    })
    const r = await syncGames(ME, deps, { signal: ctrl.signal, now: NOW, onProgress: () => ctrl.abort() })
    expect(r.newGames).toBe(0)
    expect(deps.fetchJson).toHaveBeenCalledTimes(2) // list + the month already started
  })

  it('rejects an invalid username before any request', async () => {
    const { deps } = fakeDeps({})
    await expect(syncGames('../x', deps, { signal: new AbortController().signal })).rejects.toThrow('Invalid username')
    expect(deps.fetchJson).not.toHaveBeenCalled()
  })
})
