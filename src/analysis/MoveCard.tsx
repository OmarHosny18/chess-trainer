import { MoveIcon } from './MoveIcon'
import { MOVE_ICONS } from './moveIcons'
import type { MoveKind, MoveReview } from './review'

const KIND_TEXT: Record<MoveKind, string> = {
  book: 'is a book move.',
  great: 'is great — the only good move!',
  best: 'is the best move.',
  excellent: 'is excellent.',
  good: 'is good.',
  inaccuracy: 'is an inaccuracy.',
  mistake: 'is a mistake.',
  miss: 'is a miss — it lets your opponent off the hook.',
  blunder: 'is a blunder.',
}

const BAD: ReadonlySet<MoveKind> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])

interface Props {
  san: string
  review: MoveReview
  revealed: boolean
  onReveal: () => void
  /** Opens the best line on the board at the given move of it (1 = after the best move). */
  onPlayLine: (step: number) => void
}

/** Verdict for the current move. Bad moves get buttons to reveal and play the engine's line. */
export function MoveCard({ san, review, revealed, onReveal, onPlayLine }: Props) {
  const bad = BAD.has(review.kind) && !!review.bestSan
  return (
    <div className="move-card" style={{ borderColor: MOVE_ICONS[review.kind].color }} data-testid="move-comment">
      <p className="move-card-title">
        <MoveIcon kind={review.kind} />
        <span>
          <strong>{san}</strong> {KIND_TEXT[review.kind]}
          {!bad && review.bestSan && review.kind !== 'book' && <span className="muted"> {review.bestSan} was best.</span>}
        </span>
      </p>

      {bad && (
        <>
          <div className="card-actions">
            <button type="button" onClick={onReveal} aria-pressed={revealed}>
              {revealed ? 'Hide best move' : '👁 Show best move'}
            </button>
            <button type="button" className="primary" onClick={() => onPlayLine(0)}>
              ▶ Play best line
            </button>
          </div>
          {revealed && (
            <div className="best-line" aria-label="Best line">
              <span className="muted small">Best:</span>
              {review.bestLine.map((m, i) => (
                <button key={i} type="button" className={`chip ${i === 0 ? 'best' : ''}`} onClick={() => onPlayLine(i + 1)}>
                  {m}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
