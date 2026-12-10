import type { Page, Route } from '@playwright/test'
import { expect, test } from './helpers'

/** A fake chess.com API so these tests don't depend on the network or a real account. */
const ME = 'OmarH0sny'
const base = 'https://api.chess.com/pub/player/omarh0sny/games'
const now = new Date()
const ym = (d: Date) => `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
const CURRENT = ym(now)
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

async function fakeChessCom(page: Page, opts: { status?: number } = {}) {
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

const rows = (page: Page) => page.getByTestId('game-row')

test('sync imports games; filters and search work; re-sync only refetches the current month', async ({ page }) => {
  const calls = await fakeChessCom(page)
  await page.goto('/games')
  await expect(page.getByRole('heading', { name: 'No games yet' })).toBeVisible()
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync-message')).toHaveText('3 new games imported.')

  await expect(rows(page)).toHaveCount(2) // Rapid is the default filter
  await page.getByRole('radio', { name: 'All', exact: true }).click()
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).first()).toContainText('Opponent2') // newest first
  await expect(rows(page).first().locator('.result-chip')).toHaveText('W')
  await expect(rows(page).filter({ hasText: 'Opponent3' }).locator('.result-chip')).toHaveText('D')
  await expect(rows(page).filter({ hasText: 'Opponent1' }).locator('.result-chip')).toHaveText('L')
  await expect(rows(page).first()).toContainText('Kings Pawn Opening')

  await page.getByRole('radio', { name: 'Losses' }).click()
  await expect(rows(page)).toHaveCount(1)
  await page.getByRole('radio', { name: 'All results' }).click()
  await page.getByLabel('Search games').fill('opponent3')
  await expect(rows(page)).toHaveCount(1)

  calls.length = 0
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync-message')).toHaveText('Already up to date.')
  expect(calls).toEqual(['/archives', `/${CURRENT}`]) // the finished month isn't fetched again
})

test('analyse all in the background, then open a game with its saved review (also after reload)', async ({ page }) => {
  await fakeChessCom(page)
  await page.goto('/games')
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync-message')).toContainText('imported')
  await page.getByRole('radio', { name: 'All', exact: true }).click()

  await page.getByRole('button', { name: /Analyse all \(3\)/ }).click()
  await expect(page.getByTestId('queue-bar')).toContainText('All 3 games analysed', { timeout: 90_000 })
  const scholar = rows(page).filter({ hasText: 'Opponent1' })
  await expect(scholar.locator('td').nth(5)).toHaveText(/%$/)
  await expect(scholar.locator('.err.blunder')).toHaveText('1??') // 3...Nf6?? allowed mate

  await scholar.getByRole('link', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\?game=aaaaaaaa-0000-0000-0000-000000000001/)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: 5_000 })
  await expect(page.getByRole('progressbar', { name: 'Analysis progress' })).toHaveCount(0) // restored, not re-run
  await expect(page.getByTestId('move-list').getByRole('button', { name: /^Nf6/ }).getByRole('img', { name: 'Blunder' })).toBeVisible()
  await expect(page.locator('.player.black-dot .you-tag')).toBeVisible() // "You" = Black

  await page.reload()
  await expect(page.getByTestId('review')).toBeVisible({ timeout: 5_000 })
  await expect(page.getByRole('progressbar', { name: 'Analysis progress' })).toHaveCount(0)
})

test('pause and resume the background analysis', async ({ page }) => {
  await fakeChessCom(page)
  await page.goto('/games')
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync-message')).toContainText('imported')
  await page.getByRole('button', { name: /Analyse all/ }).click()
  await page.getByRole('button', { name: /Pause/ }).click()
  await expect(page.getByTestId('queue-bar')).toContainText('Paused')
  await page.getByRole('button', { name: /Resume/ }).click()
  await expect(page.getByTestId('queue-bar')).toContainText(/All \d+ games analysed/, { timeout: 90_000 })
})

test.describe('errors', () => {
  // the browser itself logs failed HTTP responses; the app must still show friendly messages
  test.use({ expectedConsoleErrors: [/Failed to load resource: the server responded with a status of (404|429)/] })

  test('friendly errors: unknown player, rate limit, bad game link', async ({ page }) => {
  await fakeChessCom(page, { status: 404 })
  await page.goto('/games')
  await page.getByTestId('sync').click()
  await expect(page.getByRole('alert')).toContainText('No Chess.com player with that username')

  await page.unroute('https://api.chess.com/**')
  await fakeChessCom(page, { status: 429 })
  await page.getByTestId('sync').click()
  await expect(page.getByRole('alert')).toContainText('rate-limiting')

  await page.goto('/?game=<script>')
  await expect(page.getByRole('alert')).toContainText('not valid')
  await page.goto('/?game=bbbbbbbb-0000-0000-0000-000000000000')
  await expect(page.getByRole('alert')).toContainText('Game not found')
  })
})
