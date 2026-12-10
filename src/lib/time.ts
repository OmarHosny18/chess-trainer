import { useEffect, useState } from 'react'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/** "now", "in 8 min", "in 3 h", "in 2 days" (rounded up so "in 0 min" never shows). */
export function relTime(when: Date, now: Date): string {
  const ms = when.getTime() - now.getTime()
  if (ms <= 0) return 'now'
  if (ms < HOUR) return `in ${Math.ceil(ms / MIN)} min`
  if (ms < DAY) return `in ${Math.ceil(ms / HOUR)} h`
  const days = Math.ceil(ms / DAY)
  return `in ${days} day${days === 1 ? '' : 's'}`
}

/** The current time, refreshed every `everyMs` (for live "in 8 min" labels). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}
