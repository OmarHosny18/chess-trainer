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

/** "just now", "5 min ago", "3 h ago", "2 days ago" (rounded down). */
export function timeAgo(when: Date, now: Date): string {
  const mins = Math.floor((now.getTime() - when.getTime()) / MIN)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.floor(mins / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  return `${d} day${d === 1 ? '' : 's'} ago`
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
