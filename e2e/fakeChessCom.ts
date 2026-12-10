import type { Page, Route } from '@playwright/test'

/** A fake chess.com API so these tests don't depend on the network or a real account. */
const ME = 'OmarH0sny'
const base = 'https://api.chess.com/pub/player/omarh0sny/games'
const now = new Date()
const ym = (d: Date) => `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
export const CURRENT = ym(now)
const PREVIOUS = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)))

const SCHOLAR = '[White "Opponent1"]\n[Black "OmarH0sny"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
const SHORT_WIN = '[White "OmarH0sny"]\n[Black "Opponent2"]\n[Result "1-0"]\n\n1. e4 f6 2. d4 g5 3. Qh5# 1-0'
const DRAWISH = '[White "Opponent3"]\n[Black "OmarH0sny"]\n[Result "1/2-1/2"]\n\n1. d4 d5 2. c4 e6 1/2-1/2'

const game = (uuid: string, pgn: string, white: string, black: string, wr: string, br: string, end: number, cls = 'rapid') => ({
  url: `https://www.chess.com/game/live/${uuid.slice(0, 8)}`,
  pgn,
  time_control: cls === 'rapid' ? '600' : '180+2',
  end_time: end,
  rated: true,
  uuid,
  time_class: cls,
  rules: 'chess',
  white: { rating: 950, result: wr, username: white },
  black: { rating: 960, result: br, username: black },
  eco: 'https://www.chess.com/openings/Kings-Pawn-Opening-2.Qh5',
})

const t = Math.floor(Date.now() / 1000)
const MONTHS: Record<string, unknown[]> = {
  [PREVIOUS]: [game('aaaaaaaa-0000-0000-0000-000000000001', SCHOLAR, 'Opponent1', ME, 'win', 'checkmated', t - 40 * 86400)],
  [CURRENT]: [
    game('aaaaaaaa-0000-0000-0000-000000000002', SHORT_WIN, ME, 'Opponent2', 'win', 'checkmated', t - 3600),
    game('aaaaaaaa-0000-0000-0000-000000000003', DRAWISH, 'Opponent3', ME, 'agreed', 'agreed', t - 7200, 'blitz'),
  ],
}

export async function fakeChessCom(page: Page, opts: { status?: number } = {}) {
  const calls: string[] = []
  await page.route('https://api.chess.com/**', async (route: Route) => {
    const url = route.request().url()
    calls.push(url.replace(base, ''))
    const headers = { 'access-control-allow-origin': '*' }
    if (opts.status) return route.fulfill({ status: opts.status, headers, body: '{}' })
    if (url === `${base}/archives`) return route.fulfill({ headers, json: { archives: Object.keys(MONTHS).map((m) => `${base}/${m}`) } })
    const m = Object.keys(MONTHS).find((k) => url === `${base}/${k}`)
    return m ? route.fulfill({ headers, json: { games: MONTHS[m] } }) : route.fulfill({ status: 404, headers, body: '{}' })
  })
  return calls
}

