// Lichess "standard" sound set (lichess-org/lila public/sound/standard, AGPL-3.0+).
const FILES = { move: '/sounds/Move.mp3', capture: '/sounds/Capture.mp3', error: '/sounds/Error.mp3' } as const

export type SoundKind = keyof typeof FILES

const cache = new Map<SoundKind, HTMLAudioElement>()

/** Picks the sound for a move from its SAN ("exd5" → capture). Lichess has no distinct check sound. */
export const soundForSan = (san: string): SoundKind => (san.includes('x') ? 'capture' : 'move')

export function playSound(kind: SoundKind, volume: number) {
  if (volume <= 0) return
  let audio = cache.get(kind)
  if (!audio) cache.set(kind, (audio = new Audio(FILES[kind])))
  audio.volume = Math.min(1, volume)
  audio.currentTime = 0
  audio.play().catch((err: DOMException) => {
    // Expected before the first user gesture (browser autoplay policy); anything else is worth seeing.
    if (err.name !== 'NotAllowedError') console.warn('[sound] playback failed', { kind, err })
  })
}
