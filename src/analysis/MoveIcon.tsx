import { MOVE_ICONS, badgeSvg } from './moveIcons'
import type { MoveKind } from './review'

/** Round move-quality badge. Markup comes from the static icon table only (no user data). */
export function MoveIcon({ kind, size = 18 }: { kind: MoveKind; size?: number }) {
  return (
    <svg
      className="move-icon"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      role="img"
      aria-label={MOVE_ICONS[kind].label}
      dangerouslySetInnerHTML={{ __html: badgeSvg(kind) }}
    />
  )
}
