import type { Color } from '@lichess-org/chessground/types'
import { useSettings } from '../app/settings'
import type { Promotion } from '../lib/line'
import { findPieceSet } from './themes'

interface Props {
  color: Color
  onPick: (piece: Promotion) => void
  onCancel: () => void
}

export function PromotionPicker({ color, onPick, onCancel }: Props) {
  const set = findPieceSet(useSettings().pieceSet).id
  const c = color === 'white' ? 'w' : 'b'
  return (
    <div className="promotion" role="dialog" aria-label="Choose promotion piece" onClick={onCancel}>
      <div className="promotion-choices" onClick={(e) => e.stopPropagation()}>
        {(['q', 'r', 'b', 'n'] as const).map((p) => (
          <button key={p} type="button" aria-label={`Promote to ${p}`} onClick={() => onPick(p)}>
            <img src={`/pieces/${set}/${c}${p.toUpperCase()}.svg`} alt="" />
          </button>
        ))}
      </div>
    </div>
  )
}
