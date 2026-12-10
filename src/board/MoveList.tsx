import { useEffect, useRef } from 'react'
import { MoveIcon } from '../analysis/MoveIcon'
import { SIGNIFICANT } from '../analysis/moveIcons'
import type { MoveKind } from '../analysis/review'
import type { Ply } from '../lib/line'

interface Props {
  plies: Ply[]
  /** Number of moves played in the shown position (0 = start). */
  ply: number
  onSelect: (ply: number) => void
  /** Classification per move (same index as plies); significant ones get an icon. */
  kinds?: (MoveKind | undefined)[]
  /** Side to move and move number of the start position (for games starting from a FEN). */
  startSide?: 'w' | 'b'
  startMoveNumber?: number
}

export function MoveList({ plies, ply, onSelect, kinds, startSide = 'w', startMoveNumber = 1 }: Props) {
  const list = useRef<HTMLOListElement>(null)

  // Scroll only the list itself (scrollIntoView would also scroll the surrounding panel).
  useEffect(() => {
    const box = list.current
    const row = box?.querySelector<HTMLElement>('.current')?.parentElement
    if (!box || !row) return
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight
  }, [ply])

  if (plies.length === 0) return <p className="muted empty-moves">Make a move on the board, or import a game.</p>

  // Virtual slots: a game starting with Black to move gets an empty White slot first.
  const offset = startSide === 'b' ? 1 : 0
  const rows: number[] = []
  for (let v = 0; v < plies.length + offset; v += 2) rows.push(v)

  const cell = (v: number) => {
    const i = v - offset
    const p = plies[i]
    if (!p) return <span className="move-empty">{i < 0 ? '…' : ''}</span>
    const k = kinds?.[i]
    return (
      <button type="button" className={`move ${ply === i + 1 ? 'current' : ''} ${k ?? ''}`} onClick={() => onSelect(i + 1)}>
        {p.san}
        {k && SIGNIFICANT.has(k) && <MoveIcon kind={k} size={16} />}
      </button>
    )
  }

  return (
    <ol ref={list} className="move-list" data-testid="move-list">
      {rows.map((v) => (
        <li key={v}>
          <span className="move-no">{startMoveNumber + v / 2}.</span>
          {cell(v)}
          {cell(v + 1)}
        </li>
      ))}
    </ol>
  )
}
