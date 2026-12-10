import { IconFirst, IconLast, IconNext, IconPause, IconPlay, IconPrev } from '../app/icons'

interface Props {
  ply: number
  length: number
  playing: boolean
  onGo: (ply: number) => void
  onTogglePlay: () => void
}

export function NavBar({ ply, length, playing, onGo, onTogglePlay }: Props) {
  const atStart = ply === 0
  const atEnd = ply === length
  return (
    <div className="nav-bar" role="toolbar" aria-label="Move navigation">
      <button type="button" aria-label="First move" title="First move (Home)" disabled={atStart} onClick={() => onGo(0)}>
        <IconFirst />
      </button>
      <button type="button" aria-label="Previous move" title="Previous move (←)" disabled={atStart} onClick={() => onGo(ply - 1)}>
        <IconPrev />
      </button>
      <button
        type="button"
        className="play"
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
        disabled={length === 0}
        onClick={onTogglePlay}
      >
        {playing ? <IconPause /> : <IconPlay />}
      </button>
      <button type="button" aria-label="Next move" title="Next move (→)" disabled={atEnd} onClick={() => onGo(ply + 1)}>
        <IconNext />
      </button>
      <button type="button" aria-label="Last move" title="Last move (End)" disabled={atEnd} onClick={() => onGo(length)}>
        <IconLast />
      </button>
    </div>
  )
}
