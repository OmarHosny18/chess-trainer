import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { db, type Activity } from '../db/db'

export type ActivityKind = Exclude<keyof Activity, 'day'>

/** Local calendar day, YYYY-MM-DD (training days follow the user's clock, not UTC). */
export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const empty = (day: string): Activity => ({ day, openings: 0, puzzles: 0, ratedPuzzles: 0, mistakes: 0, blunderRounds: 0 })

/** Adds to today's counters. Failures are logged, never thrown (training must not break over a counter). */
export async function bumpActivity(changes: Partial<Record<ActivityKind, number>>, now = new Date()) {
  const day = localDay(now)
  try {
    await db.transaction('rw', db.activity, async () => {
      const cur = (await db.activity.get(day)) ?? empty(day)
      const next = { ...cur }
      for (const [k, n] of Object.entries(changes) as [ActivityKind, number][]) next[k] = (next[k] ?? 0) + n
      await db.activity.put(next)
    })
  } catch (err) {
    console.error('[activity] could not record', err)
  }
}

/** Consecutive days with any training, ending today (or yesterday, if today hasn't started yet). */
export function streak(days: Iterable<Activity>, now = new Date()): number {
  const active = new Set([...days].filter((a) => a.openings + a.puzzles + a.mistakes + a.blunderRounds > 0).map((a) => a.day))
  const d = new Date(now)
  if (!active.has(localDay(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (active.has(localDay(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** All activity days, live. */
export function useActivity() {
  const [days, setDays] = useState<Activity[] | null>(null)
  useEffect(() => {
    const sub = liveQuery(() => db.activity.toArray()).subscribe({
      next: setDays,
      error: (err) => console.error('[activity] read failed', err),
    })
    return () => sub.unsubscribe()
  }, [])
  return days
}

export const todayOf = (days: Activity[] | null, now = new Date()) => days?.find((a) => a.day === localDay(now)) ?? empty(localDay(now))

/** Daily targets (user-approved defaults). Opening reviews: everything due. */
export const DAILY = { mistakes: 5, blunderRounds: 1, ratedPuzzles: 10 } as const
