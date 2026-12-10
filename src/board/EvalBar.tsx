import type { Color } from '@lichess-org/chessground/types'
import { formatScore, winningChances, type Score } from '../engine/uci'

/** Vertical bar; `score` is from White's point of view. */
export function EvalBar({ score, orientation }: { score: Score | null; orientation: Color }) {
  const whiteShare = score ? 50 + 50 * winningChances(score) : 50
  return (
    <div className={`eval-bar ${orientation === 'black' ? 'flipped' : ''}`} aria-label="Evaluation">
      <div className="eval-white" style={{ height: `${whiteShare}%` }} />
      <span className="eval-text" data-testid="eval">
        {score ? formatScore(score) : '…'}
      </span>
    </div>
  )
}
