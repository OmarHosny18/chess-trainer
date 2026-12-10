import type { MoveKind } from './review'

interface IconDef {
  label: string
  color: string
  /** White glyph drawn in a 20×20 box centred on (10, 10). Static markup only — never user data. */
  glyph: string
}

const text = (t: string, size = 11) =>
  `<text x="10" y="10.5" text-anchor="middle" dominant-baseline="central" font-family="system-ui,sans-serif" font-weight="800" font-size="${size}" fill="#fff">${t}</text>`
const stroke = (d: string, w = 2.2) =>
  `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`

export const MOVE_ICONS: Record<MoveKind, IconDef> = {
  book: { label: 'Book', color: '#a88764', glyph: stroke('M4.5 6.5q2.75-1.5 5.5.5 2.75-2 5.5-.5v7.5q-2.75-1.5-5.5.5-2.75-2-5.5-.5zM10 7v7.5', 1.6) },
  great: { label: 'Great', color: '#5b8bb0', glyph: text('!', 13) },
  best: {
    label: 'Best',
    color: '#7fb042',
    glyph: '<path d="M10 3.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L10 13.4l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#fff"/>',
  },
  excellent: {
    label: 'Excellent',
    color: '#8fba45',
    glyph: '<path d="M5.5 9h2.2v6.3H5.5zM8.6 15.3h4.6c.6 0 1.1-.4 1.3-1l1-3.4c.2-.8-.4-1.6-1.2-1.6h-2.6l.5-2.5c.1-.7-.4-1.3-1.1-1.3L8.6 9z" fill="#fff"/>',
  },
  good: { label: 'Good', color: '#8aa07f', glyph: stroke('M6 10.4l2.7 2.7L14.2 7.4') },
  inaccuracy: { label: 'Inaccuracy', color: '#e6c35c', glyph: text('?!', 10) },
  mistake: { label: 'Mistake', color: '#e69a4a', glyph: text('?', 13) },
  miss: { label: 'Miss', color: '#e66a5c', glyph: stroke('M7 7l6 6M13 7l-6 6') },
  blunder: { label: 'Blunder', color: '#d9412f', glyph: text('??', 10) },
}

/** Kinds worth flagging in the move list (the board badge shows every kind). */
export const SIGNIFICANT: ReadonlySet<MoveKind> = new Set(['great', 'inaccuracy', 'mistake', 'miss', 'blunder'])

/** Inner SVG for a badge in a 20×20 box. */
export const badgeSvg = (kind: MoveKind) => `<circle cx="10" cy="10" r="10" fill="${MOVE_ICONS[kind].color}"/>${MOVE_ICONS[kind].glyph}`

/**
 * Chessground customSvg markup: 100 units = one square, origin at the square's top-left corner
 * (measured in the browser). The 34-unit badge is centred near the top-right corner, like chess.com.
 */
export const boardBadgeSvg = (kind: MoveKind) =>
  `<g transform="translate(73 -7) scale(1.7)" style="filter: drop-shadow(0 1px 1px rgb(0 0 0 / .5))">${badgeSvg(kind)}</g>`
