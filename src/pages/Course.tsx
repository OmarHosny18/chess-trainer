import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Progress } from '../db/db'
import { relTime, useNow } from '../lib/time'
import { loadCourse, trapsOfLine, unlinkedTraps, type Course as CourseData, type OpeningLine, type OpeningTrap } from '../openings/data'
import { ProgressBar } from '../openings/ProgressBar'
import { courseStats, statusOf, useCourseProgress, type ItemStatus } from '../openings/progress'

const STATUS_LABEL: Record<ItemStatus, string> = { new: 'New', learning: 'Learning', learned: 'Learned', due: 'Review due' }

/** Moves after the chapter's starting position, numbered ("5.Nf3 Nc6 6.e3"). */
function movesText(sans: string[], from: number) {
  return sans
    .slice(from)
    .map((s, i) => {
      const ply = from + i
      return ply % 2 === 0 ? `${ply / 2 + 1}.${s}` : i === 0 ? `${Math.floor(ply / 2) + 1}…${s}` : s
    })
    .join(' ')
}

const stripEco = (name: string) => name.replace(/^[A-E]\d\d · /, '')

/** "Learned · review in 2 days" / "Review due" / "New" … */
function StatusChip({ p, now }: { p: Progress | undefined; now: Date }) {
  const st = statusOf(p, now)
  const when = st !== 'due' && p?.card ? ` · review ${relTime(p.card.due, now)}` : ''
  return (
    <span className={`status-chip ${st}`} data-testid="status-chip">
      {STATUS_LABEL[st]}
      {when}
    </span>
  )
}

export function Course() {
  const { courseId } = useParams()
  const [course, setCourse] = useState<CourseData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const progress = useCourseProgress(courseId)
  const now = useNow()

  useEffect(() => {
    if (!courseId) return
    loadCourse(courseId)
      .then(setCourse)
      .catch((err) => {
        console.warn('[course] load failed', { courseId, err })
        setError("Couldn't load this course.")
      })
  }, [courseId])

  if (error)
    return (
      <div className="course-page">
        <p className="error" role="alert">
          {error} <Link to="/openings">Back to courses</Link>
        </p>
      </div>
    )
  if (!course || !progress) return <p className="muted course-page">Loading…</p>

  const lineIds = course.lines.map((l) => l.id)
  const stats = courseStats([...lineIds, ...course.traps.map((t) => t.id)], lineIds, progress, now)
  const trapsTrained = course.traps.filter((t) => progress.get(t.id)?.card).length
  const nextNew = course.lines.find((l) => !progress.get(l.id)?.seen)
  const train = (mode: string, item?: string) => `/openings/${course.id}/train?mode=${mode}${item ? `&item=${item}` : ''}`
  const orphanTraps = unlinkedTraps(course)

  const trapChip = (t: OpeningTrap) => {
    const st = statusOf(progress.get(t.id), now)
    const badSan = t.sans[t.path.length]
    return (
      <Link key={t.id} to={train('trap', t.id)} className={`trap-chip ${t.kind}`} data-testid="trap-chip" title={t.kind === 'punish' ? 'Your opponent’s popular mistake: find the punishment' : 'A popular mistake for your side: learn the safe move'}>
        <span className="trap-icon" aria-hidden="true">
          {t.kind === 'punish' ? '⚔' : '⚠'}
        </span>
        <span>
          {t.kind === 'punish' ? 'Punish' : 'Avoid'} <strong>{movesText(t.sans.slice(0, t.path.length + 1), t.path.length)}?</strong>
          {t.name?.toLowerCase().includes('trap') && <em> · {t.name.replace(/^.*?: /, '')}</em>}
        </span>
        <span className={`status-dot ${st}`} title={STATUS_LABEL[st]} />
        <span className="sr-only">{badSan}</span>
      </Link>
    )
  }

  return (
    <div className="course-page">
      <Link to="/openings" className="back-link">
        ← All courses
      </Link>
      <header className="course-header">
        <div className="course-header-main">
          <h1>
            {course.name} <span className={`side-badge ${course.side}`}>{course.side === 'w' ? 'White' : 'Black'}</span>
          </h1>
          <ProgressBar learned={stats.learned} inProgress={stats.inProgress} total={course.lines.length} />
          <p className="muted small">
            ⚔⚠ {course.traps.length} traps · {trapsTrained} trained
          </p>
          <details className="how-it-works">
            <summary>ⓘ How progress and Drill work</summary>
            <ol>
              <li>
                <strong>Learn</strong> a line: arrows show every move. The line is now <em>in progress</em> (blue).
              </li>
              <li>
                <strong>Practice</strong> it with no arrows. Finish once with <strong>no mistakes and no hints</strong> and it counts as{' '}
                <em>learned</em> (green, fills the bar).
              </li>
              <li>
                From your first Practice on, each line has a <strong>review time</strong>: about 10 min after a clean run, then days, then weeks. A
                run with mistakes brings it back within minutes.
              </li>
              <li>
                <strong>Drill</strong> plays every line whose review time has come, from move 1, with no help. <strong>Review all</strong> lets
                you go through everything you've practised whenever you like.
              </li>
            </ol>
          </details>
        </div>
        <div className="course-actions">
          {stats.due > 0 ? (
            <Link className="button primary" to={train('drill')} data-testid="drill-button">
              Drill · {stats.due} due now
            </Link>
          ) : (
            <span className="button disabled" data-testid="drill-button" title="Drill plays lines whose review time has come">
              {stats.nextDue ? `Drill · next review ${relTime(stats.nextDue, now)}` : 'Drill · practise a line first'}
            </span>
          )}
          {stats.practised > 0 && (
            <Link className="button" to={train('review')}>
              Review all ({stats.practised})
            </Link>
          )}
          {nextNew && (
            <Link className="button" to={train('learn', nextNew.id)}>
              Learn next new line
            </Link>
          )}
        </div>
      </header>

      {course.chapters.map((ch) => {
        const lines = course.lines.filter((l) => l.chapter === ch.id)
        const others = orphanTraps.filter((t) => t.chapter === ch.id)
        const rootLen = ch.root.split(' ').length
        return (
          <section key={ch.id} className="chapter">
            <header className="chapter-head">
              <h2>{ch.name}</h2>
              <span className="muted small">{movesText(ch.root.split(' '), 0)}</span>
            </header>
            <ul className="line-list">
              {lines.map((l: OpeningLine) => {
                const p = progress.get(l.id)
                const seen = !!p?.seen
                const learned = !!p?.learned
                const traps = trapsOfLine(l, course.traps)
                return (
                  <li key={l.id} className="line-row" data-testid="line-row">
                    <div className="line-main">
                      <span className={`status-dot ${statusOf(p, now)}`} />
                      <div className="line-text">
                        <span className="line-name">{stripEco(l.name)}</span>
                        <span className="muted small">{movesText(l.sans, rootLen)}</span>
                      </div>
                      <div className="steps" aria-label="Steps">
                        <span className={`step ${seen ? 'done' : ''}`}>{seen ? '✓' : '①'} Learn</span>
                        <span className="step-arrow">→</span>
                        <span className={`step ${learned ? 'done' : ''}`}>{learned ? '✓' : '②'} Practice</span>
                      </div>
                      <StatusChip p={p} now={now} />
                      <Link className={`button small ${!seen ? 'primary' : ''}`} to={train('learn', l.id)}>
                        Learn
                      </Link>
                      <Link className={`button small ${seen ? 'primary' : ''}`} to={train('practice', l.id)}>
                        Practice
                      </Link>
                    </div>
                    {traps.length > 0 && (
                      <div className="line-traps" aria-label="Traps on this line">
                        <span className="muted small">Traps on this line:</span>
                        {traps.map(trapChip)}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {others.length > 0 && (
              <div className="line-traps other">
                <span className="muted small">Other traps in this chapter:</span>
                {others.map(trapChip)}
              </div>
            )}
          </section>
        )
      })}
      <p className="muted small source">
        Data: {course.source.engine}; club games from the Lichess opening explorer (1200–1800); names from {course.source.names}. Built {course.source.built}.
      </p>
    </div>
  )
}
