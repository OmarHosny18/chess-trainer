import { Chess } from 'chess.js'
import { current, expect, importPgn, play, test } from './helpers'

const SCHOLARS_MATE = `[White "Somebody"]
[Black "OmarH0sny"]
[Result "1-0"]

1. e4 {[%clk 0:09:58]} 1... e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`

const ANALYSIS_TIMEOUT = 60_000

test('imports a PGN, labels the blunder, shows accuracy, graph jumps to moves', async ({ page }) => {
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.locator('.players')).toContainText('OmarH0sny')

  const review = page.getByTestId('review')
  await expect(review).toBeVisible({ timeout: ANALYSIS_TIMEOUT })
  await expect(review.locator('.acc-chip')).toHaveCount(2) // accuracy per player
  await expect(review.locator('.acc-chip').first()).toHaveText(/^\d+\.\d%$/)

  // 3...Nf6 allowed mate in one: Lichess rules → blunder
  const nf6 = page.getByTestId('move-list').getByRole('button', { name: /^Nf6/ })
  await expect(nf6.getByRole('img', { name: 'Blunder' })).toBeVisible()
  await nf6.click()
  await expect(page.getByTestId('move-comment')).toContainText('Nf6 is a blunder')
  await page.getByTestId('move-comment').getByRole('button', { name: /Show best move/ }).click()
  await expect(page.locator('.best-line .chip.best')).toBeVisible()
  // a badge is drawn on the board for the current move
  await expect(page.locator('.board-frame .cg-custom-svgs svg')).toHaveCount(1)
  // opening name comes from the Lichess masters book (1.e4 e5 2.Qh5 is a named line)
  await expect(page.locator('.opening')).toContainText('C20')

  // the board was oriented for the user, who played Black
  await expect(page.locator('.board-frame .cg-wrap')).toHaveClass(/orientation-black/)

  // clicking the start of the graph goes to the first position
  const graph = page.getByTestId('eval-graph')
  const box = (await graph.boundingBox())!
  await page.mouse.click(box.x + 2, box.y + box.height / 2)
  await expect(current(page)).toHaveCount(0)
})

test('learn from your mistakes: hint, game move rejected, engine move accepted, watch the line', async ({ page }) => {
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: ANALYSIS_TIMEOUT })

  // read the engine's suggestion for the blunder from the move card
  await page.getByTestId('move-list').getByRole('button', { name: /^Nf6/ }).click()
  await page.getByRole('button', { name: /Show best move/ }).click()
  const bestSan = (await page.locator('.best-line .chip.best').textContent())!

  await page.getByRole('button', { name: /Learn from your mistakes \(1\)/ }).click()
  const panel = page.getByTestId('learn-panel')
  await expect(panel).toContainText('you played Nf6')

  // hint marks the piece to move
  await panel.getByRole('button', { name: /Hint/ }).click()
  await expect(page.locator('.board-frame square.hint')).toHaveCount(1)
  await expect(panel.getByRole('button', { name: /Hint/ })).toBeDisabled()

  // replaying the game move is called out
  await play(page, 'g8f6')
  await expect(panel).toContainText("That's the move you played")
  await panel.getByRole('button', { name: /Try again/ }).click()

  // the engine's best move is accepted
  const before = new Chess()
  for (const san of ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']) before.move(san)
  const best = before.move(bestSan)
  await play(page, best.from + best.to)
  await expect(panel).toContainText('Correct!')

  // watch the best line play itself out
  await panel.getByRole('button', { name: /Watch it/ }).click()
  await expect(panel).toContainText('Line complete!', { timeout: 20_000 })
  await panel.getByRole('button', { name: 'Finish' }).click()
  await expect(panel).toContainText('You found 1 of 1')
  await panel.getByRole('button', { name: 'Back to the review' }).click()
  await expect(panel).toBeHidden()
})

test('learn: show move reveals the arrow, skip moves on', async ({ page }) => {
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: ANALYSIS_TIMEOUT })
  await page.getByRole('button', { name: /Learn from your mistakes/ }).click()
  const panel = page.getByTestId('learn-panel')
  await panel.getByRole('button', { name: /Show move/ }).click()
  await expect(panel).toContainText('The best move was')
  await expect(page.locator('.board-frame .cg-shapes line')).not.toHaveCount(0)
  await panel.getByRole('button', { name: 'Finish' }).click()
  await expect(panel).toContainText('You found 0 of 1')
})

test('bad-move card: reveal, play the best line, back to game', async ({ page }) => {
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: ANALYSIS_TIMEOUT })
  await page.getByTestId('move-list').getByRole('button', { name: /^Nf6/ }).click()

  const card = page.getByTestId('move-comment')
  await expect(card.locator('.best-line')).toHaveCount(0) // hidden until asked
  await card.getByRole('button', { name: /Show best move/ }).click()
  await expect(card.locator('.best-line .chip').first()).toBeVisible()

  await card.getByRole('button', { name: /Play best line/ }).click()
  await expect(page.locator('.variation-bar')).toContainText('Viewing the best line')
  await page.getByRole('button', { name: 'Next move' }).click()
  const firstBest = (await page.locator('.move.current').textContent())!.trim()
  expect(firstBest).not.toBe('Nf6')

  await page.locator('.variation-bar').getByRole('button', { name: 'Back to game' }).click()
  await expect(page.locator('.variation-bar')).toHaveCount(0)
  await expect(page.locator('.move.current')).toContainText('Nf6')
})

test('move details: clicking a count jumps to that move; the panel never scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: ANALYSIS_TIMEOUT })

  await page.getByText('Move details').click()
  await page.getByRole('button', { name: 'Black Blunder: 1' }).click()
  await expect(page.locator('.move.current')).toContainText('Nf6')
  await expect(page.getByTestId('move-details')).toBeHidden() // pop-up closes after jumping

  const overflow = await page.locator('.panel').evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(overflow).toBe(0)
})

test('rejects bad PGNs with a friendly message', async ({ page }) => {
  await importPgn(page, '1. e4 e5 2. Ke3 *')
  await expect(page.getByRole('alert')).toContainText("Couldn't read that PGN")
  await page.getByLabel('PGN').fill('')
  await page.getByRole('button', { name: 'Import & analyse' }).click()
  await expect(page.getByRole('alert')).toContainText('Paste a PGN first')
})

test('header text from a PGN is shown as text, never as HTML', async ({ page }) => {
  await importPgn(page, '[White "<img src=x onerror=window.__xss=1>"]\n\n1. e4 e5 *')
  await expect(page.locator('.players')).toContainText('<img src=x')
  await expect(page.locator('.players img')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
})

test('exploring off the game line keeps the game; close returns to a free board', async ({ page }) => {
  await importPgn(page, SCHOLARS_MATE)
  await expect(page.getByTestId('review')).toBeVisible({ timeout: ANALYSIS_TIMEOUT })
  await page.getByTestId('move-list').getByRole('button', { name: 'Nc6' }).click()
  await play(page, 'g1f3') // a different 3rd move for White (board is Black-oriented; helper handles it)
  await expect(page.getByTestId('move-list').locator('.move')).toHaveText(['e4', 'e5', /^Qh5/, 'Nc6', 'Nf3'])
  await expect(page.getByTestId('review')).toBeVisible() // the game review is still there

  await page.getByRole('button', { name: 'Close game' }).click()
  await expect(page.getByRole('button', { name: 'Import PGN' })).toBeVisible()
  await expect(page.getByTestId('move-list')).toHaveCount(0)
})
