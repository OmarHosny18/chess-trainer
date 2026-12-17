import type { Page } from '@playwright/test'
import { Chess } from 'chess.js'
import { expect, play, test } from './helpers'

type Row = [string, string, string, number, string, string]

/** Looks up the puzzle on screen in the built data (to know its solution). */
async function currentPuzzle(page: Page) {
  const status = page.getByTestId('puzzle-status')
  await expect(status).toHaveText(/Your turn/, { timeout: 15_000 })
  const id = (await status.getAttribute('data-puzzle'))!
  const index = (await (await page.request.get('/data/puzzles/index.json')).json()) as { bands: { file: string }[] }
  for (const b of index.bands) {
    const rows = (await (await page.request.get(`/data/puzzles/${b.file}`)).json()) as Row[]
    const row = rows.find((r) => r[0] === id)
    if (row) return { id, fen: row[1], moves: row[2].split(' '), rating: row[3], themes: row[4].split(' ') }
  }
  throw new Error(`puzzle ${id} not found`)
}

/** Plays the solver's moves (odd indices), waiting for the opponent between them. */
async function solve(page: Page, moves: string[]) {
  for (let i = 1; i < moves.length; i += 2) {
    await expect(page.getByTestId('puzzle-status')).toHaveText(/Your turn|Keep going/, { timeout: 5_000 })
    await play(page, moves[i])
  }
}

const rating = (page: Page) => page.getByTestId('puzzle-rating').locator('strong')

test('rated: solving gains rating and reveals the puzzle info; next loads another', async ({ page }) => {
  await page.goto('/puzzles')
  await expect(rating(page)).toHaveText('1000')
  const p = await currentPuzzle(page)
  expect(p.rating).toBeGreaterThanOrEqual(900)
  expect(p.rating).toBeLessThanOrEqual(1100)
  await solve(page, p.moves)
  await expect(page.getByTestId('puzzle-status')).toHaveText('Solved! ✔')
  await expect(page.getByTestId('puzzle-rating').locator('.delta')).toHaveText(/^\+\d+$/)
  expect(Number(await rating(page).textContent())).toBeGreaterThan(1000)
  await expect(page.getByTestId('puzzle-meta')).toContainText(String(p.rating))

  await page.getByRole('button', { name: /Next puzzle/ }).click()
  const next = await currentPuzzle(page)
  expect(next.id).not.toBe(p.id)
})

test('a wrong move fails the puzzle; show solution; it comes back in Review', async ({ page }) => {
  await page.goto('/puzzles')
  const p = await currentPuzzle(page)
  // a legal move that is neither the solution nor a checkmate (and not a promotion, to skip the picker)
  const c = new Chess(p.fen)
  c.move({ from: p.moves[0].slice(0, 2), to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] })
  const wrong = c.moves({ verbose: true }).find((m) => m.lan !== p.moves[1] && !m.promotion && !m.san.endsWith('#'))!
  const status = page.getByTestId('puzzle-status')
  await play(page, wrong.from + wrong.to)
  await expect(status).toHaveText("That's not the move. Try again.")
  await expect(page.locator('.board-frame square.wrong')).toHaveCount(2)
  await page.getByRole('button', { name: /Show solution/ }).click()
  await expect(status).toHaveText('Solution shown.', { timeout: 15_000 })
  expect(Number(await rating(page).textContent())).toBeLessThan(1000)
  await page.getByRole('tab', { name: /Review/ }).click()
  await expect(page.getByTestId('puzzle-empty')).toContainText(/Next one in \d+ min/)
})

test('hint marks the piece to move and makes the solve count as missed', async ({ page }) => {
  await page.goto('/puzzles')
  const p = await currentPuzzle(page)
  await page.getByRole('button', { name: /Hint/ }).click()
  await expect(page.locator('.board-frame square.hint')).toHaveCount(1)
  await solve(page, p.moves)
  await expect(page.getByTestId('puzzle-status')).toContainText('counts as missed')
})

test('themes: pick a theme and range; the puzzle has that theme', async ({ page }) => {
  await page.goto('/puzzles?mode=theme')
  await page.getByLabel('Theme', { exact: true }).selectOption('mateIn1')
  await page.getByLabel('Rating range').selectOption('500')
  const p = await currentPuzzle(page)
  expect(p.themes).toContain('mateIn1')
  expect(p.rating).toBeLessThanOrEqual(1000)
  await solve(page, p.moves)
  await expect(page.getByTestId('puzzle-meta').locator('.chip', { hasText: 'Mate in 1' })).toBeVisible()
})

test('woodpecker: create a set, solving advances the cycle position', async ({ page }) => {
  await page.goto('/puzzles?mode=woodpecker')
  await page.getByRole('button', { name: /Create a set of 100/ }).click()
  await expect(page.getByTestId('woodpecker-info')).toContainText('Cycle 1 · puzzle 1/100')
  const p = await currentPuzzle(page)
  await solve(page, p.moves)
  await page.getByRole('button', { name: /Next puzzle/ }).click()
  await expect(page.getByTestId('woodpecker-info')).toContainText('puzzle 2/100')
  await expect(page.getByTestId('woodpecker-info')).toContainText('1 solved')
})
