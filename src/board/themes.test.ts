import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BOARD_THEMES, PIECE_SETS, findBoardTheme, findPieceSet, themeVars } from './themes'

describe('themes', () => {
  it('every piece set has all 12 SVGs on disk', () => {
    for (const set of PIECE_SETS)
      for (const c of ['w', 'b'])
        for (const p of 'KQRBNP') expect(existsSync(`public/pieces/${set.id}/${c}${p}.svg`), `${set.id}/${c}${p}`).toBe(true)
  })

  it('ids are unique', () => {
    expect(new Set(PIECE_SETS.map((p) => p.id)).size).toBe(PIECE_SETS.length)
    expect(new Set(BOARD_THEMES.map((b) => b.id)).size).toBe(BOARD_THEMES.length)
  })

  it('falls back to defaults for unknown (stale or tampered) ids', () => {
    expect(findPieceSet('nope').id).toBe(PIECE_SETS[0].id)
    expect(findBoardTheme('nope').id).toBe(BOARD_THEMES[0].id)
    const vars = themeVars('../../evil', 'x') as Record<string, string>
    expect(vars['--wK']).toBe('url(/pieces/cburnett/wK.svg)')
    expect(vars['--sq-light']).toBe(BOARD_THEMES[0].light)
  })
})
