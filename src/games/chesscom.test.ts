import { describe, expect, it } from 'vitest'
import { archiveListUrl, formatTimeControl, isMonthComplete, openingFromEcoUrl, outcomeOf, parseArchiveList, parseGames } from './chesscom'

const ME = 'OmarH0sny'

const game = (over: Record<string, unknown> = {}) => ({
  url: 'https://www.chess.com/game/live/123',
  pgn: '[Event "Live Chess"]\n\n1. e4 e5 *',
  time_control: '600',
  end_time: 1_765_000_000,
  rated: true,
  uuid: '26f0950f-ed7a-11f1-a0cc-804db701000f',
  time_class: 'rapid',
  rules: 'chess',
  white: { rating: 955, result: 'win', username: 'OmarH0sny' },
  black: { rating: 972, result: 'resigned', username: 'Opponent' },
  eco: 'https://www.chess.com/openings/Queens-Pawn-Opening-Symmetrical-Variation-3.c4',
  ...over,
})

describe('chess.com API parsing', () => {
  it('builds the archive URL only for valid usernames', () => {
    expect(archiveListUrl('OmarH0sny')).toBe('https://api.chess.com/pub/player/omarh0sny/games/archives')
    expect(() => archiveListUrl('../evil')).toThrow()
    expect(() => archiveListUrl('a b')).toThrow()
  })

  it('keeps only this player’s well-formed archive URLs', () => {
    const list = parseArchiveList(
      {
        archives: [
          'https://api.chess.com/pub/player/omarh0sny/games/2026/11',
          'https://api.chess.com/pub/player/someoneelse/games/2026/11',
          'https://evil.example/pub/player/omarh0sny/games/2026/12',
          'https://api.chess.com/pub/player/omarh0sny/games/2026/12',
          42,
        ],
      },
      ME,
    )
    expect(list).toEqual([
      { url: 'https://api.chess.com/pub/player/omarh0sny/games/2026/11', year: 2026, month: 11 },
      { url: 'https://api.chess.com/pub/player/omarh0sny/games/2026/12', year: 2026, month: 12 },
    ])
    expect(() => parseArchiveList({ nope: 1 }, ME)).toThrow('Unexpected response')
  })

  it('parses a game: side, outcome, opening, ms timestamp', () => {
    const [g] = parseGames({ games: [game()] }, ME)
    expect(g).toMatchObject({
      id: '26f0950f-ed7a-11f1-a0cc-804db701000f',
      endTime: 1_765_000_000_000,
      timeClass: 'rapid',
      userSide: 'w',
      outcome: 'win',
      opening: 'Queens Pawn Opening Symmetrical Variation',
      white: { name: 'OmarH0sny', rating: 955 },
    })
  })

  it('works out the result from the user’s side, case-insensitively', () => {
    const [g] = parseGames({ games: [game({ white: { rating: 900, result: 'checkmated', username: 'x1x' }, black: { rating: 960, result: 'win', username: 'omarh0sny' } })] }, ME)
    expect(g.userSide).toBe('b')
    expect(g.outcome).toBe('win')
  })

  it('skips variants, other players’ games and malformed rows', () => {
    const rows = [
      game({ rules: 'chess960' }),
      game({ white: { rating: 1, result: 'win', username: 'a1a' }, black: { rating: 1, result: 'lose', username: 'b1b' } }),
      game({ pgn: 42 }),
      game({ uuid: '<script>' }),
      game({ url: 'javascript:alert(1)' }),
      game({ time_class: 'hyper' }),
      game({ pgn: 'x'.repeat(200_001) }),
      null,
    ]
    expect(parseGames({ games: rows }, ME)).toEqual([])
  })

  it('maps chess.com result codes', () => {
    expect(outcomeOf('win')).toBe('win')
    for (const d of ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']) expect(outcomeOf(d)).toBe('draw')
    for (const l of ['checkmated', 'resigned', 'timeout', 'abandoned']) expect(outcomeOf(l)).toBe('loss')
  })

  it('reads opening names only from chess.com opening links', () => {
    expect(openingFromEcoUrl('https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation-4.Nf3')).toBe('Caro Kann Defense Advance Variation')
    // real slugs from the user's games
    expect(openingFromEcoUrl('https://www.chess.com/openings/Indian-Game-London-System-3...c5-4.e3-cxd4-5.exd4')).toBe('Indian Game London System')
    expect(openingFromEcoUrl('https://www.chess.com/openings/Queens-Pawn-Opening-Accelerated-London-System...3.e3-c6-4.c4-e6')).toBe(
      'Queens Pawn Opening Accelerated London System',
    )
    expect(openingFromEcoUrl('https://www.chess.com/openings/Van-t-Kruijs-Opening-1...e5')).toBe('Van t Kruijs Opening')
    expect(openingFromEcoUrl('https://www.chess.com/openings/Pirc-Defense-2.d4')).toBe('Pirc Defense')
    expect(openingFromEcoUrl('https://evil.example/openings/X')).toBeNull()
    expect(openingFromEcoUrl(undefined)).toBeNull()
  })

  it('knows which months are finished (UTC)', () => {
    const now = new Date('2026-12-10T12:00:00Z')
    expect(isMonthComplete({ year: 2026, month: 11 }, now)).toBe(true)
    expect(isMonthComplete({ year: 2026, month: 12 }, now)).toBe(false)
    expect(isMonthComplete({ year: 2025, month: 12 }, now)).toBe(true)
  })

  it('formats time controls', () => {
    expect(formatTimeControl('600')).toBe('10 min')
    expect(formatTimeControl('180+2')).toBe('3+2')
    expect(formatTimeControl('1/86400')).toBe('1 day')
  })
})
