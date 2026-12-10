import type { CSSProperties } from 'react'

export interface PieceSet {
  id: string
  name: string
  author: string
  license: string
}

/** SVGs in public/pieces/<id>, taken from lichess-org/lila (licenses per lila COPYING.md). */
export const PIECE_SETS: PieceSet[] = [
  { id: 'cburnett', name: 'CBurnett', author: 'Colin M.L. Burnett', license: 'GPL-2.0+' },
  { id: 'merida', name: 'Merida', author: 'Armando Hernandez Marroquin', license: 'GPL-2.0+' },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', license: 'Apache-2.0' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'celtic', name: 'Celtic', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'spatial', name: 'Spatial', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'california', name: 'California', author: 'Jerry S.', license: 'CC BY-NC-SA 4.0' },
  { id: 'maestro', name: 'Maestro', author: 'sadsnake1', license: 'CC BY-NC-SA 4.0' },
  { id: 'staunty', name: 'Staunty', author: 'sadsnake1', license: 'CC BY-NC-SA 4.0' },
]

export interface BoardTheme {
  id: string
  name: string
  light: string
  dark: string
}

/** Own colour schemes; the board is drawn with CSS, no images. */
export const BOARD_THEMES: BoardTheme[] = [
  { id: 'icy', name: 'Icy', light: '#e4edf3', dark: '#7fa2bf' },
  { id: 'frost', name: 'Frost', light: '#eef4f8', dark: '#a9c3d7' },
  { id: 'ocean', name: 'Ocean', light: '#d6e4ee', dark: '#4f7da6' },
  { id: 'slate', name: 'Slate', light: '#b9c2cc', dark: '#5c6773' },
  { id: 'wood', name: 'Wood', light: '#f0d9b5', dark: '#b58863' },
  { id: 'meadow', name: 'Meadow', light: '#ebecd0', dark: '#739552' },
  { id: 'lavender', name: 'Lavender', light: '#e6deef', dark: '#8f78b1' },
]

export const DEFAULT_PIECES = 'cburnett'
export const DEFAULT_BOARD = 'icy'

export const findPieceSet = (id: string) => PIECE_SETS.find((p) => p.id === id) ?? PIECE_SETS[0]
export const findBoardTheme = (id: string) => BOARD_THEMES.find((b) => b.id === id) ?? BOARD_THEMES[0]

const PIECES = ['K', 'Q', 'R', 'B', 'N', 'P'] as const

/** CSS custom properties consumed by board.css (piece images + square colours). */
export function themeVars(pieceSetId: string, boardId: string): CSSProperties {
  const set = findPieceSet(pieceSetId).id
  const board = findBoardTheme(boardId)
  const vars: Record<string, string> = { '--sq-light': board.light, '--sq-dark': board.dark }
  for (const c of ['w', 'b']) for (const p of PIECES) vars[`--${c}${p}`] = `url(/pieces/${set}/${c}${p}.svg)`
  return vars as CSSProperties
}
