/**
 * Course structure (what the user asked for). Only the chapter *starting moves* are fixed here —
 * every move after them comes from Lichess club games + Stockfish (tree.ts). Names are checked
 * against the Lichess opening list at build time.
 */
export interface ChapterDef {
  id: string
  name: string
  /** Starting moves in SAN. */
  root: string
  /** Opponent replies at the root covered by another chapter (SAN). */
  exclude?: string[]
}

export interface CourseDef {
  id: string
  name: string
  side: 'w' | 'b'
  chapters: ChapterDef[]
}

export const COURSES: CourseDef[] = [
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    side: 'w',
    chapters: [
      { id: 'accepted', name: "Queen's Gambit Accepted", root: 'd4 d5 c4 dxc4' },
      { id: 'declined', name: "Queen's Gambit Declined", root: 'd4 d5 c4 e6' },
      { id: 'slav', name: 'Slav Defense', root: 'd4 d5 c4 c6' },
      { id: 'albin', name: 'Albin Countergambit', root: 'd4 d5 c4 e5' },
    ],
  },
  {
    id: 'london',
    name: 'London System',
    side: 'w',
    chapters: [
      { id: 'vs-d5', name: 'London vs …d5', root: 'd4 d5 Bf4' },
      { id: 'vs-nf6', name: 'London vs …Nf6', root: 'd4 Nf6 Bf4', exclude: ['g6'] },
      { id: 'vs-kid', name: "London vs King's Indian setup", root: 'd4 Nf6 Bf4 g6' },
    ],
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defense',
    side: 'b',
    chapters: [
      { id: 'advance', name: 'Advance Variation', root: 'e4 c6 d4 d5 e5' },
      { id: 'exchange', name: 'Exchange Variation', root: 'e4 c6 d4 d5 exd5 cxd5', exclude: ['c4'] },
      { id: 'panov', name: 'Panov Attack', root: 'e4 c6 d4 d5 exd5 cxd5 c4' },
      { id: 'classical', name: 'Classical Variation', root: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
      { id: 'two-knights', name: 'Two Knights Attack', root: 'e4 c6 Nc3 d5 Nf3' },
    ],
  },
  {
    id: 'qgd',
    name: "Queen's Gambit Declined",
    side: 'b',
    chapters: [
      { id: 'exchange', name: 'Exchange Variation', root: 'd4 d5 c4 e6 Nc3 Nf6 cxd5' },
      { id: 'bf4', name: '5.Bf4 Variation', root: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4' },
      { id: 'orthodox', name: 'Orthodox (4.Bg5)', root: 'd4 d5 c4 e6 Nc3 Nf6 Bg5' },
      { id: 'nf3', name: '3.Nf3 lines', root: 'd4 d5 c4 e6 Nf3' },
    ],
  },
]

/** Lines per course, split evenly over its chapters (chessreps "Essentials" size: 10–30). */
export const LINES_PER_COURSE = 24
/** Lines continue this many plies past the chapter root. */
export const PLIES_PAST_ROOT = 12
