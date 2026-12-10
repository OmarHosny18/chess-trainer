/**
 * Puzzle rating: classic Elo against the puzzle's Lichess rating.
 * K = 40 for the first 30 rated puzzles (find your level fast), then 20. Start 1000 (user's choice).
 */
export const START_RATING = 1000
export const PROVISIONAL_GAMES = 30

export const expectedScore = (player: number, puzzle: number) => 1 / (1 + 10 ** ((puzzle - player) / 400))

export function updateRating(player: number, puzzle: number, solved: boolean, ratedCount: number): number {
  const k = ratedCount < PROVISIONAL_GAMES ? 40 : 20
  const next = player + k * ((solved ? 1 : 0) - expectedScore(player, puzzle))
  return Math.round(Math.max(400, Math.min(3000, next)))
}

/** The puzzle range to draw from for a player (slightly around their rating). */
export const targetRange = (player: number) => [Math.max(500, player - 100), Math.min(2000, player + 100)] as const
