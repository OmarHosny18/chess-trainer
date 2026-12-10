import type { PositionEval } from './analyzeGame'
import { winPercent } from './judge'
import { MOVE_ICONS } from './moveIcons'
import type { MoveKind } from './review'

const MARKED: ReadonlySet<MoveKind> = new Set(['great', 'mistake', 'miss', 'blunder'])

const W = 600
const H = 90

interface Props {
  evals: (PositionEval | undefined)[]
  /** Classification of the move leading to each position (index = position). */
  marks: (MoveKind | null | undefined)[]
  current: number
  onSelect: (index: number) => void
}

/** White-advantage area chart (Lichess-style). One SVG path, no chart library. */
export function EvalGraph({ evals, marks, current, onSelect }: Props) {
  const n = Math.max(1, evals.length - 1)
  const x = (i: number) => (i / n) * W
  const y = (ev: PositionEval) => H - (winPercent(ev.score) / 100) * H

  const points: string[] = []
  evals.forEach((ev, i) => ev && points.push(`${x(i).toFixed(1)},${y(ev).toFixed(1)}`))
  const area = points.length ? `M0,${H} L${points.join(' L')} L${x(evals.findLastIndex(Boolean)).toFixed(1)},${H} Z` : ''

  function pick(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
  }

  return (
    <svg className="eval-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={pick} role="img" aria-label="Evaluation graph" data-testid="eval-graph">
      <rect width={W} height={H} className="graph-bg" />
      {area && <path d={area} className="graph-white" />}
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="graph-mid" />
      {marks.map((m, i) =>
        m && MARKED.has(m) && evals[i] ? <circle key={i} cx={x(i)} cy={y(evals[i]!)} r={4} className="graph-mark" fill={MOVE_ICONS[m].color} /> : null,
      )}
      <line x1={x(current)} x2={x(current)} y1={0} y2={H} className="graph-cursor" />
    </svg>
  )
}
