import { current, expect, expectMoves, play, test } from './helpers'

test('engine analyses the position and updates after a move', async ({ page }) => {
  const lines = page.getByTestId('engine-lines').locator('li')
  await expect(lines).toHaveCount(3, { timeout: 20_000 })
  await expect(page.getByTestId('eval')).not.toHaveText('…')

  await play(page, 'e2e4')
  await expect(current(page)).toHaveText('e4')
  await expect(lines).toHaveCount(3, { timeout: 20_000 })

  // illegal move is ignored
  await play(page, 'e7e4')
  await expectMoves(page, ['e4'])
})

test('move list, navigation buttons, keyboard and branching', async ({ page }) => {
  await play(page, 'e2e4', 'e7e5', 'g1f3', 'b8c6') // quick back-to-back moves must all register
  await expectMoves(page, ['e4', 'e5', 'Nf3', 'Nc6'])
  await expect(current(page)).toHaveText('Nc6')

  await page.getByRole('button', { name: 'First move' }).click()
  await expect(current(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Previous move' })).toBeDisabled()

  await page.keyboard.press('ArrowRight')
  await expect(current(page)).toHaveText('e4')
  await page.keyboard.press('End')
  await expect(current(page)).toHaveText('Nc6')
  await page.keyboard.press('ArrowLeft')
  await expect(current(page)).toHaveText('Nf3')
  await page.getByRole('button', { name: 'Last move' }).click()
  await expect(page.getByRole('button', { name: 'Next move' })).toBeDisabled()

  // click a move in the list, then branch with a different reply
  await page.getByTestId('move-list').getByRole('button', { name: 'e4' }).click()
  await play(page, 'c7c5')
  await expectMoves(page, ['e4', 'c5'])

  // replaying the existing next move keeps the line
  await page.keyboard.press('Home')
  await play(page, 'e2e4')
  await expectMoves(page, ['e4', 'c5'])

  // autoplay walks to the end
  await page.keyboard.press('Home')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(current(page)).toHaveText('c5', { timeout: 5_000 })
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
})

test('promotion picker promotes to the chosen piece, cancel snaps back', async ({ page }) => {
  await play(page, 'h2h4', 'g7g5', 'h4g5', 'g8f6', 'g5f6', 'a7a6', 'f6e7', 'a6a5')

  await play(page, 'e7d8')
  const picker = page.getByRole('dialog', { name: 'Choose promotion piece' })
  await expect(picker).toBeVisible()
  await picker.click({ position: { x: 5, y: 5 } }) // click outside the choices = cancel
  await expect(picker).toBeHidden()
  await expect(page.getByTestId('move-list').locator('.move')).toHaveCount(8)

  await play(page, 'e7d8')
  await page.getByRole('button', { name: 'Promote to n' }).click()
  await expect(page.getByTestId('move-list').locator('.move').last()).toHaveText('exd8=N')
})

test('settings dialog: theme, pieces and sound persist across reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog).toBeVisible()

  await dialog.getByRole('radio', { name: 'Ocean' }).click()
  await dialog.getByTestId('piece-set').selectOption('merida')
  await dialog.getByLabel('Move sounds').uncheck()
  await expect(dialog.getByLabel('Volume')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.board-frame .board')).toHaveAttribute('style', /pieces\/merida\/wK\.svg/)

  await page.reload()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(dialog.getByRole('radio', { name: 'Ocean' })).toHaveAttribute('aria-checked', 'true')
  await expect(dialog.getByTestId('piece-set')).toHaveValue('merida')
  await expect(dialog.getByLabel('Move sounds')).not.toBeChecked()
})

test('keyboard shortcuts are ignored while the settings dialog is open', async ({ page }) => {
  await play(page, 'e2e4')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await expect(current(page)).toHaveText('e4')
})

test('smaller windows: board and panel scale to fit, no sideways scroll; stacked below 1200px', async ({ page }) => {
  await page.locator('.board-frame').waitFor()
  for (const [width, height, stacked] of [[1280, 600, false], [1199, 900, true], [960, 1000, true], [800, 900, true]] as const) {
    await page.setViewportSize({ width, height })
    const label = `${width}x${height}`
    // the board redraws a frame after a resize: wait for the layout to settle
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: label }).toBe(0)
    const board = (await page.locator('.board-frame').boundingBox())!
    const panel = (await page.locator('.panel').boundingBox())!
    expect(board.x, label).toBeGreaterThanOrEqual(0)
    expect(panel.y >= board.y + board.height, label).toBe(stacked)
  }
})
