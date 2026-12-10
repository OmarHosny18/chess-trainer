import type { Page } from '@playwright/test'
import { fakeChessCom } from './fakeChessCom'
import { expect, test } from './helpers'

/** Waits until the service worker is installed (precache done) and controls the page. */
async function swReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

test('installable: manifest, icons and theme colour', async ({ page }) => {
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(href).toBeTruthy()
  const manifest = await (await page.request.get(href!)).json()
  expect(manifest).toMatchObject({ name: 'Chess Trainer', display: 'standalone', start_url: '/', theme_color: '#0e1116' })
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512', '512x512'])
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  for (const i of manifest.icons) {
    const res = await page.request.get(i.src)
    expect(res.ok(), i.src).toBe(true)
    expect(res.headers()['content-type']).toContain('image/png')
  }
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0e1116')
})

test.describe('offline', () => {
  // the browser itself logs requests that fail while offline
  test.use({ expectedConsoleErrors: [/ERR_INTERNET_DISCONNECTED|Failed to load resource/] })

  test('home, analysis with the engine, and openings work offline; sync explains', async ({ page, context }) => {
    await fakeChessCom(page) // no real network calls if anything slips through
    await swReady(page)
    await context.setOffline(true)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible()
    await expect(page.locator('.offline-chip')).toBeVisible()

    await page.goto('/analysis')
    await expect(page.getByTestId('engine-lines').locator('li').first()).toBeVisible({ timeout: 20_000 }) // Stockfish from cache

    await page.goto('/openings')
    await expect(page.getByTestId('course-card').first()).toBeVisible()
    await page.goto('/openings/queens-gambit')
    await expect(page.getByTestId('line-row').first()).toBeVisible()

    await page.unroute('https://api.chess.com/**')
    await page.goto('/games')
    await page.getByTestId('sync').click()
    await expect(page.getByRole('alert')).toContainText("You're offline")
  })

  test('puzzle bands used once keep working offline', async ({ page, context }) => {
    await swReady(page)
    await page.goto('/puzzles')
    await expect(page.getByTestId('puzzle-status')).toHaveText(/Your turn/, { timeout: 15_000 })
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByTestId('puzzle-status')).toHaveText(/Your turn/, { timeout: 15_000 })
  })
})
