/**
 * App icons from the cburnett white knight (GPL-2.0+, already used for the board):
 *   node scripts/make-icons.ts
 * Writes public/icon.svg (also the favicon) and PNGs for the web manifest, rendered with Playwright's Chromium.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const knight = readFileSync('public/pieces/cburnett/wN.svg', 'utf8')
  .replace(/^<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')

/** `pad` = share of the side left empty around the knight (maskable icons need a ~20% safe zone). */
const icon = (pad: number, rounded: boolean) => {
  const inner = 512 * (1 - 2 * pad)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${rounded ? 96 : 0}" fill="#171b22"/>
<rect x="24" y="24" width="464" height="464" rx="${rounded ? 76 : 0}" fill="#4f8ff7" opacity=".16"/>
<svg x="${512 * pad}" y="${512 * pad}" width="${inner}" height="${inner}" viewBox="0 0 45 45">${knight}</svg>
</svg>`
}

writeFileSync('public/icon.svg', icon(0.14, true))

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size, pad, rounded] of [
  ['public/icon-192.png', 192, 0.14, true],
  ['public/icon-512.png', 512, 0.14, true],
  ['public/icon-maskable-512.png', 512, 0.22, false],
  ['public/apple-touch-icon.png', 180, 0.14, false],
] as const) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon(pad, rounded)}`)
  await page.screenshot({ path: file, omitBackground: true })
  console.log(`wrote ${file}`)
}
await browser.close()
