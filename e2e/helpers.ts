import { test as base, expect, type Page } from '@playwright/test'

/**
 * Every test fails if the page logs an error; each test starts on the analysis page.
 * A test that provokes errors on purpose lists them with `test.use({ expectedConsoleErrors: [...] })`.
 */
export const test = base.extend<{ consoleErrors: void; expectedConsoleErrors: RegExp[]; username: string }>({
  expectedConsoleErrors: [[], { option: true }],
  // Chess.com username stored before the page loads; '' = a new user with none set.
  username: ['OmarH0sny', { option: true }],
  consoleErrors: [
    async ({ page, expectedConsoleErrors, username }, use) => {
      if (username) await page.addInitScript((u) => localStorage.setItem('chess-trainer:username', JSON.stringify(u)), username)
      const errors: string[] = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('/analysis')
      await use()
      expect(errors.filter((e) => !expectedConsoleErrors.some((re) => re.test(e)))).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/** Clicks a square, respecting the board's orientation. */
export async function clickSquare(page: Page, square: string) {
  const wrap = page.locator('.board-frame .cg-wrap')
  const black = ((await wrap.getAttribute('class')) ?? '').includes('orientation-black')
  const box = (await page.locator('.board-frame cg-board').boundingBox())!
  const size = box.width / 8
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1])
  const col = black ? 7 - file : file
  const row = black ? rank - 1 : 8 - rank
  await page.mouse.click(box.x + (col + 0.5) * size, box.y + (row + 0.5) * size)
  // Machine-speed clicks (0 ms apart) outrun the board's own redraw; 20 ms is still far faster than a human.
  await page.waitForTimeout(20)
}

export async function play(page: Page, ...uci: string[]) {
  for (const m of uci) {
    await clickSquare(page, m.slice(0, 2))
    await clickSquare(page, m.slice(2, 4))
  }
}

/** Retrying assertion on the move list contents. */
export const expectMoves = (page: Page, sans: string[]) => expect(page.getByTestId('move-list').locator('.move')).toHaveText(sans)
export const current = (page: Page) => page.locator('.move.current')

/** Opens the import dialog, pastes a PGN and submits. */
export async function importPgn(page: Page, pgn: string) {
  await page.getByRole('button', { name: 'Import PGN' }).click()
  await page.getByLabel('PGN').fill(pgn)
  await page.getByRole('button', { name: 'Import & analyse' }).click()
}
