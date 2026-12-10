import type { Page } from '@playwright/test'
import { fakeChessCom } from './fakeChessCom'
import { expect, play, test } from './helpers'

/** The scholar's-mate game (user = Black) has the 3...Nf6?? blunder, punished by 4.Qxf7#. */
const NF6 = 'aaaaaaaa-0000-0000-0000-000000000001:5'

/** Imports the 3 fake games and analyses them for real (Stockfish, Fast depth). */
async function analysedGames(page: Page) {
  await fakeChessCom(page)
  await page.goto('/games')
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync-message')).toContainText('imported')
  await page.getByRole('button', { name: /Analyse all/ }).click()
  await expect(page.getByTestId('queue-bar')).toContainText(/All \d+ games analysed/, { timeout: 90_000 })
}

test('home: landing page, logo goes home, nudges, daily plan; old /?game= links redirect', async ({ page }) => {
  await page.goto('/puzzles')
  await page.getByRole('link', { name: 'Chess Trainer — home' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('streak')).toContainText('0')
  await expect(page.getByTestId('nudge')).toContainText('Sync from Chess.com')
  await expect(page.getByTestId('plan').locator('li')).toHaveCount(4)
  await expect(page.getByTestId('plan-mistakes')).toContainText('Analyse your games first')

  await page.goto('/?game=abcdef12-0000')
  await expect(page).toHaveURL(/\/analysis\?game=abcdef12-0000/)
})

test('my mistakes: replay a blunder, the game move is rejected, show move, then it is scheduled', async ({ page }) => {
  await analysedGames(page)
  await page.goto('/mistakes')
  const status = page.getByTestId('mistake-status')
  await expect(status).toHaveAttribute('data-mistake', NF6)
  await expect(page.getByText(/you played Nf6/)).toBeVisible()

  await play(page, 'g8f6') // the move played in the game
  await expect(status).toHaveText("That's the move you played in the game. Find a better one.")
  await page.getByRole('button', { name: /Try again/ }).click()
  await page.getByRole('button', { name: /Show move/ }).click()
  await expect(status).toContainText('The best move was')
  await expect(page.getByTestId('mistake-context')).toContainText('Qxf7#') // the punishment in the game

  await page.getByRole('button', { name: /Next mistake/ }).click()
  await expect(page.getByTestId('mistakes-empty')).toContainText('Nothing to practise right now')

  await page.goto('/')
  await expect(page.getByTestId('plan-mistakes')).toContainText('1/5')
  await expect(page.getByTestId('streak')).toContainText('1')
})

test('opening habits: finds where the user left the repertoire, links to the course line', async ({ page }) => {
  await analysedGames(page)
  await page.goto('/mistakes?tab=habits')
  const rows = page.getByTestId('habit-row')
  await expect(rows.filter({ hasText: 'you played e5, your course plays c6' })).toHaveCount(1) // 1.e4 e5 instead of the Caro-Kann
  await expect(rows.filter({ hasText: 'you played e4, your course plays d4' })).toHaveCount(1) // White: 1.e4 instead of 1.d4
  await rows.first().getByRole('link', { name: 'Practise line' }).click()
  await expect(page).toHaveURL(/\/openings\/[a-z-]+\/train\?mode=practice&item=/)
  await expect(page.getByTestId('trainer-status')).toBeVisible()
})

test('blunder check: unsafe moves need the punishment; a round completes and counts for today', async ({ page }) => {
  await analysedGames(page)
  await page.goto('/blunder-check')
  await page.getByTestId('blunder-start').click()
  const question = page.getByTestId('blunder-question')
  const status = page.getByTestId('blunder-status')
  for (let i = 0; i < 10; i++) {
    const score = page.getByTestId('blunder-score')
    await expect(question.or(score)).toBeVisible()
    if (await score.isVisible()) break
    if ((await question.getAttribute('data-move')) === NF6) {
      await page.getByRole('button', { name: /Unsafe/ }).click()
      await expect(status).toContainText("Right, it's unsafe!")
      await play(page, 'h5f7') // Qxf7#
      await expect(status).toContainText('✔ Correct. Nf6 was unsafe')
    } else {
      await page.getByRole('button', { name: /Safe/, exact: false }).first().click()
      await expect(status).toContainText(/was (safe|unsafe)/)
    }
    await page.getByRole('button', { name: /Next/ }).click()
  }
  await expect(page.getByTestId('blunder-score')).toContainText(/Round done: \d+\/\d+ correct/)
  await page.getByRole('link', { name: 'Chess Trainer — home' }).click()
  await expect(page.getByTestId('plan-blunder')).toHaveClass(/done/)
})
