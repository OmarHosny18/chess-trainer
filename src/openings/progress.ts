import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { db, type Progress } from '../db/db'
import { nextCard } from '../lib/srs'
import { bumpActivity } from '../training/activity'

export { nextCard, ratingFor } from '../lib/srs'
export const progressKey = (course: string, item: string) => `${course}:${item}`

export const isDue = (p: Progress | undefined, now = new Date()) => !!p?.card && p.card.due <= now

async function upsert(course: string, item: string, kind: Progress['kind'], change: (p: Progress) => Progress) {
  const key = progressKey(course, item)
  await db.transaction('rw', db.progress, async () => {
    const current = (await db.progress.get(key)) ?? { key, course, item, kind, seen: false, learned: false, updated: 0 }
    await db.progress.put({ ...change(current), updated: Date.now() })
  })
}

/** Finished the Learn walkthrough. */
export const markSeen = async (course: string, item: string, kind: Progress['kind']) => {
  await upsert(course, item, kind, (p) => ({ ...p, seen: true }))
  await bumpActivity({ openings: 1 })
}

/** A practice / drill / trap run finished: update the schedule and the learned flag. */
export const recordRun = async (course: string, item: string, kind: Progress['kind'], mistakes: number, hints: number) => {
  await upsert(course, item, kind, (p) => ({
    ...p,
    learned: p.learned || (mistakes === 0 && hints === 0),
    lastMistakes: mistakes,
    card: nextCard(p.card, mistakes, hints),
  }))
  await bumpActivity({ openings: 1 })
}

/** Live progress of one course (re-renders when any of it changes). */
export function useCourseProgress(course: string | undefined) {
  const [map, setMap] = useState<Map<string, Progress> | null>(null)
  useEffect(() => {
    if (!course) return
    const sub = liveQuery(() => db.progress.where('course').equals(course).toArray()).subscribe({
      next: (rows) => setMap(new Map(rows.map((r) => [r.item, r]))),
      error: (err) => console.error('[progress] read failed', { course, err }),
    })
    return () => sub.unsubscribe()
  }, [course])
  return map
}

/** Learned / in-progress line counts for every course (for the course grid). */
export function useCourseCounts() {
  const [counts, setCounts] = useState<Record<string, { learned: number; inProgress: number }>>({})
  useEffect(() => {
    const sub = liveQuery(() => db.progress.filter((p) => p.kind === 'line').toArray()).subscribe({
      next: (rows) => {
        const acc: Record<string, { learned: number; inProgress: number }> = {}
        for (const r of rows) {
          const c = (acc[r.course] ??= { learned: 0, inProgress: 0 })
          if (r.learned) c.learned++
          else if (r.seen || r.card) c.inProgress++
        }
        setCounts(acc)
      },
      error: (err) => console.error('[progress] read failed', err),
    })
    return () => sub.unsubscribe()
  }, [])
  return counts
}

export type ItemStatus = 'new' | 'learning' | 'learned' | 'due'

/** New → Learning (Learn done, or practised with help) → Learned (one clean practice) → Review due. */
export function statusOf(p: Progress | undefined, now = new Date()): ItemStatus {
  if (isDue(p, now)) return 'due'
  if (p?.learned) return 'learned'
  if (p?.seen || p?.card) return 'learning'
  return 'new'
}

/** Course totals for the progress bar and the Drill buttons. */
export function courseStats(ids: string[], lineIds: string[], progress: Map<string, Progress>, now = new Date()) {
  const lines = lineIds.map((id) => progress.get(id))
  const scheduled = ids.map((id) => progress.get(id)).filter((p): p is Progress & { card: NonNullable<Progress['card']> } => !!p?.card)
  const upcoming = scheduled.filter((p) => p.card.due > now).map((p) => p.card.due)
  return {
    learned: lines.filter((p) => p?.learned).length,
    inProgress: lines.filter((p) => p && !p.learned && (p.seen || p.card)).length,
    due: scheduled.length - upcoming.length,
    /** Lines/traps that have been practised at least once (can be reviewed any time). */
    practised: scheduled.length,
    nextDue: upcoming.length ? new Date(Math.min(...upcoming.map((d) => d.getTime()))) : null,
  }
}

/** All opening progress rows, live (Home page totals). */
export function useAllProgress() {
  const [rows, setRows] = useState<Progress[] | null>(null)
  useEffect(() => {
    const sub = liveQuery(() => db.progress.toArray()).subscribe({
      next: setRows,
      error: (err) => console.error('[progress] read failed', err),
    })
    return () => sub.unsubscribe()
  }, [])
  return rows
}
