import { IconClose, IconRefresh } from '../app/icons'
import type { BookInfo } from './book'
import type { Side } from './judge'
import { MoveIcon } from './MoveIcon'
import { MOVE_ICONS } from './moveIcons'
import { MOVE_KINDS, type GameReview, type MoveKind } from './review'
import type { AnalysisStatus } from './useGameAnalysis'

interface Props {
  headers: Record<string, string>
  status: AnalysisStatus
  progress: number
  review: GameReview | null
  book: BookInfo | null
  userSide: Side
  onUserSide: (s: Side) => void
  learnable: number
  onAnalyse: () => void
  onCancel: () => void
  onLearn: () => void
  onClose: () => void
  /** Jump to the next move of this kind by this side. */
  onJump: (kind: MoveKind, side: Side) => void
}

/** Points scored by each side from the PGN result. */
const SCORE: Record<string, Record<Side, string>> = {
  '1-0': { w: '1', b: '0' },
  '0-1': { w: '0', b: '1' },
  '1/2-1/2': { w: '½', b: '½' },
}

function Player(p: { h: Record<string, string>; side: Side; you: boolean; accuracy?: number; onPick: () => void }) {
  const c = p.side === 'w' ? 'White' : 'Black'
  const score = SCORE[p.h.Result ?? '']?.[p.side]
  return (
    <button
      type="button"
      className={`player ${p.side === 'w' ? 'white-dot' : 'black-dot'}`}
      title={p.you ? 'You played this side' : 'Click if this was you'}
      aria-pressed={p.you}
      onClick={p.onPick}
    >
      <span className="name">{p.h[c] || c}</span>
      {p.h[`${c}Elo`] && <span className="elo">{p.h[`${c}Elo`]}</span>}
      {p.you && <span className="you-tag">You</span>}
      {p.accuracy !== undefined && (
        <span className="acc-chip" title="Accuracy">
          {p.accuracy.toFixed(1)}%
        </span>
      )}
      {score && <span className="score">{score}</span>}
    </button>
  )
}

export function GameSummary(p: Props) {
  const h = p.headers
  const r = p.review
  return (
    <div className="game-summary">
      <header className="section-head">
        <h2>Game review</h2>
        <div className="head-actions">
          {r?.accuracy && (
            <details className="kinds">
              <summary>Move details</summary>
              <table className="kinds-pop" data-testid="move-details">
                <tbody>
                  {MOVE_KINDS.map((k) => (
                    <tr key={k}>
                      <td className="kind-label">{MOVE_ICONS[k].label}</td>
                      {(['w', 'b'] as const).map((s) => (
                        <td key={s} className={s === 'b' ? 'with-icon' : undefined}>
                          {s === 'b' && <MoveIcon kind={k} />}
                          <button
                            type="button"
                            className="count"
                            style={{ color: MOVE_ICONS[k].color }}
                            disabled={r.counts[s][k] === 0}
                            aria-label={`${s === 'w' ? 'White' : 'Black'} ${MOVE_ICONS[k].label}: ${r.counts[s][k]}`}
                            onClick={(e) => {
                              p.onJump(k, s)
                              e.currentTarget.closest('details')?.removeAttribute('open')
                            }}
                          >
                            {r.counts[s][k]}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {p.status !== 'running' && (
            <button type="button" className="icon-btn" aria-label="Re-analyse" title="Re-analyse" onClick={p.onAnalyse}>
              <IconRefresh />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Close game" title="Close game" onClick={p.onClose}>
            <IconClose />
          </button>
        </div>
      </header>

      <div className="players" data-testid={r?.accuracy ? 'review' : undefined}>
        <Player h={h} side="w" you={p.userSide === 'w'} accuracy={r?.accuracy?.w} onPick={() => p.onUserSide('w')} />
        <Player h={h} side="b" you={p.userSide === 'b'} accuracy={r?.accuracy?.b} onPick={() => p.onUserSide('b')} />
      </div>

      {p.book?.opening && (
        <p className="opening">
          <MoveIcon kind="book" size={16} /> {p.book.opening.eco} · {p.book.opening.name}
        </p>
      )}

      {p.status === 'running' && (
        <div className="analysis-progress">
          <div className="bar" role="progressbar" aria-valuenow={Math.round(p.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Analysis progress">
            <div style={{ width: `${p.progress * 100}%` }} />
          </div>
          <span className="muted small">{Math.round(p.progress * 100)}%</span>
          <button type="button" className="link" onClick={p.onCancel}>
            Cancel
          </button>
        </div>
      )}
      {p.status === 'error' && (
        <p className="error small" role="alert">
          Analysis stopped because of an engine error. Try again.
        </p>
      )}

      {p.status === 'done' && (
        <button type="button" className="primary wide" disabled={p.learnable === 0} onClick={p.onLearn}>
          {p.learnable ? `Learn from your mistakes (${p.learnable})` : 'No big mistakes to learn from'}
        </button>
      )}
    </div>
  )
}
