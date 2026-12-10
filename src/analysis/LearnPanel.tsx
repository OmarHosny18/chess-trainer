import { IconClose } from '../app/icons'
import { MoveIcon } from './MoveIcon'
import { MOVE_ICONS } from './moveIcons'
import type { MoveKind } from './review'
import type { LearnOutcome, LearnPhase } from './useLearn'

interface DrillInfo {
  active: boolean
  watching: boolean
  done: boolean
  userTurn: boolean
  wrong: boolean
  progress: { index: number; total: number } | null
}

interface Props {
  phase: LearnPhase
  progress: { k: number; total: number; outcomes: (LearnOutcome | undefined)[] }
  playedSan: string
  kind: MoveKind | undefined
  bestSan?: string
  side: 'w' | 'b'
  hintUsed: boolean
  drill: DrillInfo
  onHint: () => void
  onReveal: () => void
  onSkip: () => void
  onRetry: () => void
  onPlayLine: () => void
  onWatchLine: () => void
  onStopLine: () => void
  onNext: () => void
  onStop: () => void
}

const STATUS: Partial<Record<LearnPhase, string>> = {
  checking: 'Checking your move…',
  fail: "Not good enough — that still loses too much. Try again.",
  played: "That's the move you played in the game. Find another one.",
  solved: 'Correct! 🎉',
}

export function LearnPanel(p: Props) {
  const { k, total, outcomes } = p.progress
  const solvedCount = outcomes.filter((o) => o === 'solved').length
  const sideName = p.side === 'w' ? 'White' : 'Black'
  const finding = p.phase === 'find' || p.phase === 'fail' || p.phase === 'played'

  return (
    <div className="learn-panel" data-testid="learn-panel">
      <header className="section-head">
        <h2>Learn from your mistakes</h2>
        <button type="button" className="icon-btn" aria-label="Stop learning" title="Stop" onClick={p.onStop}>
          <IconClose />
        </button>
      </header>

      <ol className="learn-dots" aria-label={`Mistake ${Math.min(k + 1, total)} of ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <li key={i} className={`${outcomes[i] ?? ''} ${i === k && p.phase !== 'done' ? 'current' : ''}`} title={outcomes[i] ?? (i === k ? 'current' : 'to do')} />
        ))}
      </ol>

      {p.phase === 'done' ? (
        <div className="learn-card">
          <p className="learn-title">Finished!</p>
          <p className="muted">
            You found {solvedCount} of {total} on your own.
          </p>
          <button type="button" className="primary wide" onClick={p.onStop}>
            Back to the review
          </button>
        </div>
      ) : (
        <div className="learn-card">
          <p className="learn-title">
            {p.kind && <MoveIcon kind={p.kind} />}
            <span>
              Mistake {k + 1} of {total}: you played <strong>{p.playedSan}</strong>
              {p.kind && ` (${MOVE_ICONS[p.kind].label.toLowerCase()})`}.
            </span>
          </p>

          {p.drill.active ? (
            <p className={`learn-msg ${p.drill.wrong ? 'fail' : p.drill.done ? 'win' : ''}`} role="status">
              {p.drill.done
                ? 'Line complete!'
                : p.drill.watching
                  ? `Watching the best line… (${p.drill.progress?.index ?? 0}/${p.drill.progress?.total ?? 0})`
                  : p.drill.wrong
                    ? 'Wrong move — try again.'
                    : p.drill.userTurn
                      ? `Your move (${p.drill.progress?.index ?? 0}/${p.drill.progress?.total ?? 0})`
                      : 'Opponent is replying…'}
            </p>
          ) : (
            <p className={`learn-msg ${p.phase}`} role="status">
              {p.phase === 'revealed' ? `The best move was ${p.bestSan ?? '?'}.` : (STATUS[p.phase] ?? `Find a better move for ${sideName}.`)}
            </p>
          )}

          {finding && (
            <div className="learn-actions">
              {p.phase !== 'find' && (
                <button type="button" onClick={p.onRetry}>
                  ↺ Try again
                </button>
              )}
              <button type="button" onClick={p.onHint} disabled={p.hintUsed || p.phase !== 'find'}>
                💡 Hint
              </button>
              <button type="button" onClick={p.onReveal}>
                👁 Show move
              </button>
              <button type="button" onClick={p.onSkip}>
                ⏭ Skip
              </button>
            </div>
          )}

          {(p.phase === 'solved' || p.phase === 'revealed') && (
            <div className="learn-actions">
              {p.drill.active ? (
                <button type="button" onClick={p.onStopLine}>
                  ■ Stop line
                </button>
              ) : (
                <>
                  <button type="button" onClick={p.onPlayLine}>
                    ▶ Play the best line
                  </button>
                  <button type="button" onClick={p.onWatchLine}>
                    👁 Watch it
                  </button>
                </>
              )}
              <button type="button" className="primary" onClick={p.onNext}>
                {k + 1 < total ? 'Next mistake →' : 'Finish'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
