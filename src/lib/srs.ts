import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs'

/** Spaced repetition (FSRS via ts-fsrs), shared by openings and puzzles. */
const scheduler = fsrs()

/**
 * Rating from how a run went: any wrong move → Again (comes back soon),
 * needed a hint → Hard, clean → Good.
 */
export const ratingFor = (mistakes: number, hints: number) => (mistakes > 0 ? Rating.Again : hints > 0 ? Rating.Hard : Rating.Good)

export function nextCard(card: Card | undefined, mistakes: number, hints: number, now = new Date()): Card {
  return scheduler.next(card ?? createEmptyCard(now), now, ratingFor(mistakes, hints)).card
}
