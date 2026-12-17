import type { Page } from '@playwright/test'
import { expect, play, test } from './helpers'

interface Trap {
  id: string
  kind: 'punish' | 'avoid'
  path: string[]
  bad: string
  safe: string | null
  line: string[]
}
interface CourseJson {
  id: string
  side: 'w' | 'b'
  lines: { id: string; moves: string[]; name: string }[]
  traps: Trap[]
}

const COURSE = 'queens-gambit' // White course: the user moves first

async function course(page: Page, id = COURSE) {
  return (await (await page.request.get(`/data/openings/${id}.json`)).json()) as CourseJson
}

/** The user's moves of a line from move 1 (White's for a White course). */
const userMoves = (moves: string[], side: 'w' | 'b') => moves.filter((_, i) => (i % 2 === 0) === (side === 'w'))

const status = (page: Page) => page.getByTestId('trainer-status')
const ready = /Your move|Play the arrow move|Play the move shown by the arrow|Play the opening up to the trap/

async function playMoves(page: Page, moves: string[]) {
  for (const m of moves) {
    await expect(status(page)).toHaveText(ready, { timeout: 5_000 })
    await play(page, m)
  }
}

/** A trap exercise from move 1, as the trainer builds it. */
function trapLine(t: Trap, side: 'w' | 'b') {
  if (t.kind === 'avoid') return [...t.path, t.safe!]
  const line = [...t.path, t.bad, ...t.line]
  const lastIsYours = (line.length % 2 === 1) === (side === 'w')
  return lastIsYours ? line : line.slice(0, -1)
}

test('course grid: cards, side filter and search', async ({ page }) => {
  const index = (await (await page.request.get('/data/openings/index.json')).json()) as { side: 'w' | 'b' }[]
  await page.getByRole('link', { name: 'Openings' }).click()
  const cards = page.getByTestId('course-card')
  await expect(cards).toHaveCount(index.length)
  await expect(cards.first()).toContainText('0 learned')

  await page.getByRole('radio', { name: 'Black' }).click()
  await expect(cards).toHaveCount(index.filter((c) => c.side === 'b').length)
  await page.getByRole('radio', { name: 'White' }).click()
  await expect(cards).toHaveCount(index.filter((c) => c.side === 'w').length)

  await page.getByRole('radio', { name: 'All' }).click()
  await page.getByLabel('Search openings').fill('london')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('London System')
})

test('course page explains progress, shows steps, traps per line and the Drill state', async ({ page }) => {
  await page.goto(`/openings/${COURSE}`)
  await expect(page.getByTestId('course-learned')).toContainText('0 learned')
  await expect(page.getByTestId('drill-button')).toContainText('practise a line first')
  await page.getByText('How progress and Drill work').click()
  await expect(page.getByText('no mistakes and no hints').first()).toBeVisible()

  const first = page.getByTestId('line-row').first()
  await expect(first.locator('.step')).toHaveText(['① Learn', '② Practice'])
  // traps are shown inside the lines they belong to
  await expect(page.locator('.line-row .trap-chip').first()).toBeVisible()
})

test('learn → practice cleanly → learned; the bar, steps and Drill update', async ({ page }) => {
  const data = await course(page)
  const line = data.lines[0]

  await page.goto(`/openings/${COURSE}/train?mode=learn&item=${line.id}`)
  await expect(page.locator('.board-frame .cg-shapes line')).toHaveCount(1) // Learn shows arrows
  await playMoves(page, userMoves(line.moves, data.side))
  await expect(status(page)).toContainText('Step 1 of 2 done')

  await page.getByRole('link', { name: /Practice it now/ }).click()
  await expect(status(page)).toHaveText('Your move.')
  await expect(page.locator('.board-frame .cg-shapes line')).toHaveCount(0) // no arrows
  await playMoves(page, userMoves(line.moves, data.side))
  await expect(status(page)).toContainText('Line learned!')
  await expect(page.getByTestId('trainer-progress')).toContainText(`1/${data.lines.length} learned`)

  await page.getByRole('link', { name: 'Back to course' }).click()
  await expect(page.getByTestId('course-learned')).toContainText('1 learned')
  await expect(page.getByTestId('line-row').filter({ hasText: '✓ Practice' })).toHaveCount(1)
  await expect(page.getByTestId('drill-button')).toContainText('next review in')

  // Review all works any time
  await page.getByRole('link', { name: /Review all \(1\)/ }).click()
  await expect(page.locator('.mode-chip')).toHaveText('Review all')
  await playMoves(page, userMoves(line.moves, data.side))
  await expect(status(page)).toContainText('Perfect')
})

test('practice with mistakes: red flash, arrow after two misses, "not learned yet"', async ({ page }) => {
  const data = await course(page)
  const line = data.lines[0]
  await page.goto(`/openings/${COURSE}/train?mode=practice&item=${line.id}`)
  await expect(status(page)).toHaveText('Your move.')

  await play(page, 'h2h3')
  await expect(status(page)).toContainText('Not that move')
  await expect(page.locator('.board-frame square.wrong')).toHaveCount(2)
  await expect(page.locator('.board-frame .cg-shapes line')).toHaveCount(0)
  await play(page, 'a2a3')
  await expect(page.locator('.board-frame .cg-shapes line')).toHaveCount(1) // 2 strikes → arrow

  await playMoves(page, userMoves(line.moves, data.side))
  await expect(status(page)).toContainText('Not learned yet: 2 mistakes')
})

test('hint shows the arrow for the current move', async ({ page }) => {
  const data = await course(page)
  await page.goto(`/openings/${COURSE}/train?mode=practice&item=${data.lines[0].id}`)
  await page.getByRole('button', { name: /Hint/ }).click()
  await expect(page.locator('.board-frame .cg-shapes line')).toHaveCount(1)
})

test('punish trap starts from move 1: play the opening, the mistake is played for you, then punish it', async ({ page }) => {
  const data = await course(page)
  const trap = data.traps.find((t) => t.kind === 'punish')
  test.skip(!trap, 'no punish trap in this course data')
  await page.goto(`/openings/${COURSE}/train?mode=trap&item=${trap!.id}`)
  await expect(page.getByTestId('trainer-name')).toContainText('Punish')
  await expect(status(page)).toHaveText('Play the opening up to the trap.')
  await playMoves(page, userMoves(trapLine(trap!, data.side), data.side))
  await expect(status(page)).toContainText('✔')
  await expect(page.locator('.played .chip.trap-move').first()).toBeVisible()
})

test('avoid trap: play the opening, refuse the tempting move, then see why it fails', async ({ page }) => {
  const data = await course(page)
  const trap = data.traps.find((t) => t.kind === 'avoid')
  test.skip(!trap, 'no avoid trap in this course data')
  await page.goto(`/openings/${COURSE}/train?mode=trap&item=${trap!.id}`)
  await expect(page.getByTestId('trainer-name')).toContainText('Avoid')
  const mine = userMoves(trapLine(trap!, data.side), data.side)
  await playMoves(page, mine.slice(0, -1)) // up to the trap position
  await expect(status(page)).toHaveText(ready)
  await play(page, trap!.bad) // the tempting move is rejected
  await expect(status(page)).toContainText('Not that move')
  await play(page, trap!.safe!)
  await expect(status(page)).toContainText('Not learned yet: 1 mistake')
  await page.getByRole('button', { name: /Show why/ }).click()
  await expect(status(page)).toContainText('That is how it gets punished', { timeout: 15_000 })
})

test('drill with nothing due shows a friendly empty state', async ({ page }) => {
  await page.goto(`/openings/${COURSE}/train?mode=drill`)
  await expect(page.getByRole('heading', { name: /Nothing to review/ })).toBeVisible()
})

test('unknown course ids are rejected without fetching', async ({ page }) => {
  await page.goto('/openings/..%2F..%2Fsecret')
  await expect(page.getByRole('alert')).toContainText("Couldn't load")
})
