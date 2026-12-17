/**
 * README screenshots with demo data (no real Chess.com accounts):
 *   npm run screenshots        (builds first, then runs this)
 * Serves dist/ with Vite's preview server, fakes the Chess.com API for the user "DemoPlayer",
 * analyses the demo games with the real Stockfish, and writes docs/screenshots/*.png.
 */
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from '@playwright/test'
import { preview } from 'vite'

const PORT = 4175
const BASE = `http://localhost:${PORT}`
const OUT = 'docs/screenshots'
const USER = 'DemoPlayer'
const API = 'https://api.chess.com/pub/player/demoplayer/games'

// Morphy's "Opera Game" (Paris 1858, public domain) + short demo games (DemoPlayer has Black / White / Black)
const GAMES = [
  ['Morphy', USER, 'Philidor-Defense-3.d4-Bg4', 'win', 'resigned', '[White "Morphy"]\n[Black "DemoPlayer"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'],
  ['Opponent1', USER, 'Kings-Pawn-Opening-2.Qh5', 'win', 'checkmated', '[White "Opponent1"]\n[Black "DemoPlayer"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'],
  [USER, 'Opponent2', 'Barnes-Defense-2.d4', 'win', 'checkmated', '[White "DemoPlayer"]\n[Black "Opponent2"]\n[Result "1-0"]\n\n1. e4 f6 2. d4 g5 3. Qh5# 1-0'],
  ['Opponent3', USER, 'Queens-Gambit-Declined', 'agreed', 'agreed', '[White "Opponent3"]\n[Black "DemoPlayer"]\n[Result "1/2-1/2"]\n\n1. d4 d5 2. c4 e6 1/2-1/2'],
] as const

const now = Math.floor(Date.now() / 1000)
const month = `${new Date().getUTCFullYear()}/${String(new Date().getUTCMonth() + 1).padStart(2, '0')}`
const games = GAMES.map(([white, black, opening, wr, br, pgn], i) => ({
  url: `https://www.chess.com/game/live/${1000 + i}`,
  pgn,
  time_control: '600',
  end_time: now - i * 3600,
  rated: true,
  uuid: `dddddddd-0000-0000-0000-00000000000${i}`,
  time_class: 'rapid',
  rules: 'chess',
  white: { rating: 1000 + i * 10, result: wr, username: white },
  black: { rating: 980 + i * 10, result: br, username: black },
  eco: `https://www.chess.com/openings/${opening}`,
}))

async function shot(page: Page, name: string) {
  await page.waitForTimeout(600) // let the board and engine settle
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log(`wrote ${OUT}/${name}.png`)
}

mkdirSync(OUT, { recursive: true })
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  await context.addInitScript((u) => localStorage.setItem('chess-trainer:username', JSON.stringify(u)), USER)
  await context.route('https://api.chess.com/**', (route) => {
    const url = route.request().url()
    const headers = { 'access-control-allow-origin': '*' }
    if (url === `${API}/archives`) return route.fulfill({ headers, json: { archives: [`${API}/${month}`] } })
    if (url === `${API}/${month}`) return route.fulfill({ headers, json: { games } })
    return route.fulfill({ status: 404, headers, body: '{}' })
  })
  const page = await context.newPage()

  // import + analyse the demo games
  await page.goto(`${BASE}/games`)
  await page.getByTestId('sync').click()
  await page.getByTestId('sync-message').waitFor()
  await page.getByRole('button', { name: /Analyse all/ }).click()
  await page.getByText(/All \d+ games analysed/).waitFor({ timeout: 180_000 })
  await page.getByRole('radio', { name: 'All', exact: true }).click()
  await shot(page, 'games')

  await page.goto(`${BASE}/`)
  await page.getByTestId('plan').waitFor()
  await shot(page, 'home')

  // game review: the Opera Game, on DemoPlayer's (Black's) first mistake, with the best line revealed
  await page.goto(`${BASE}/analysis?game=${games[0].uuid}`)
  await page.getByTestId('review').waitFor()
  await page.getByTestId('move-list').locator('.move', { has: page.getByRole('img', { name: /^(Mistake|Blunder)$/ }) }).first().click()
  await page.getByRole('button', { name: /Show best move/ }).click()
  await page.locator('.collapse-toggle').click() // fold the engine panel so the move list has room
  await shot(page, 'analysis')

  await page.goto(`${BASE}/openings/caro-kann`)
  await page.getByTestId('line-row').first().waitFor()
  await shot(page, 'opening-course')

  const line = await page.getByTestId('line-row').first().getByRole('link', { name: 'Learn' }).getAttribute('href')
  await page.goto(`${BASE}${line}`)
  await page.getByText('Play the arrow move.').waitFor()
  await shot(page, 'opening-trainer')

  await page.goto(`${BASE}/puzzles`)
  await page.getByTestId('puzzle-status').filter({ hasText: /Your turn/ }).waitFor({ timeout: 20_000 })
  await shot(page, 'puzzles')

  await page.goto(`${BASE}/mistakes`)
  await page.getByTestId('mistake-status').waitFor()
  await shot(page, 'my-mistakes')

  await page.goto(`${BASE}/blunder-check`)
  await page.getByTestId('blunder-start').click()
  await page.getByTestId('blunder-question').waitFor()
  await shot(page, 'blunder-check')
} finally {
  await browser.close()
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()))
}
