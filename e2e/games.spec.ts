import type { Page } from '@playwright/test'
import { CURRENT, fakeChessCom } from './fakeChessCom'
import { expect, test } from './helpers'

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
  await expect(page).toHaveURL(/\/analysis\?game=aaaaaaaa-0000-0000-0000-000000000001/)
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

test.describe('new user', () => {
  test.use({ username: '' })

  test('enter a username on the Games page, then sync', async ({ page }) => {
    await fakeChessCom(page)
    await page.goto('/games')
    const save = page.getByTestId('save-username')
    await expect(save).toBeDisabled()
    await page.getByRole('textbox', { name: 'Chess.com username' }).fill('OmarH0sny')
    await save.click()
    await expect(page.getByTestId('sync-message')).toContainText('imported')
    await expect(page.getByTestId('sync')).toBeVisible()
    await page.getByRole('button', { name: 'Switch account' }).click()
    await expect(page.getByRole('textbox', { name: 'Chess.com username' })).toHaveValue('OmarH0sny')
  })
})

test.describe('errors', () => {
  // the browser itself logs failed HTTP responses; the app must still show friendly messages
  test.use({ expectedConsoleErrors: [/Failed to load resource: the server responded with a status of (404|429)/] })

  test('friendly errors: unknown player, rate limit, bad game link', async ({ page }) => {
  await fakeChessCom(page, { status: 404 })
  await page.goto('/games')
  await page.getByTestId('sync').click()
  await expect(page.getByRole('alert')).toContainText('No Chess.com player with that username')
  // unknown player → asked again, with the name kept to fix
  await expect(page.getByRole('textbox', { name: 'Chess.com username' })).toHaveValue('OmarH0sny')

  await page.unroute('https://api.chess.com/**')
  await fakeChessCom(page, { status: 429 })
  await page.getByTestId('save-username').click()
  await expect(page.getByRole('alert')).toContainText('rate-limiting')

  await page.goto('/analysis?game=<script>')
  await expect(page.getByRole('alert')).toContainText('not valid')
  await page.goto('/analysis?game=bbbbbbbb-0000-0000-0000-000000000000')
  await expect(page.getByRole('alert')).toContainText('Game not found')
  })
})
