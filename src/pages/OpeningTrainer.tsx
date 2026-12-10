import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Board } from '../board/Board'
import { PromotionPicker } from '../board/PromotionPicker'
import type { Progress } from '../db/db'
import { isPromotion, parseUci, toDests } from '../lib/chess'
import type { MoveInput } from '../lib/line'
import { relTime, useNow } from '../lib/time'
import { loadCourse, trapsOfLine, type Course, type OpeningLine, type OpeningTrap } from '../openings/data'
import { courseStats, isDue, markSeen, recordRun, useCourseProgress } from '../openings/progress'
import { fenAt, newDrill } from '../trainer/drill'
import { useDrill, type DrillInit } from '../trainer/useDrill'

type Mode = 'learn' | 'practice' | 'drill' | 'review' | 'trap'
const MODES: Mode[] = ['learn', 'practice', 'drill', 'review', 'trap']
const NO_MOVES: Dests = new Map()
const MODE_LABEL: Record<Mode, string> = { learn: 'Learn', practice: 'Practice', drill: 'Drill', review: 'Review all', trap: 'Trap' }

type Item = { kind: 'line'; line: OpeningLine } | { kind: 'trap'; trap: OpeningTrap }
const itemId = (i: Item) => (i.kind === 'line' ? i.line.id : i.trap.id)
const stripEco = (name: string) => name.replace(/^[A-E]\d\d · /, '')
const START = new Chess().fen()

/**
 * Every exercise starts from move 1, like a line. For a trap you play the opening up to the trap position,
 * then: punish — the opponent's mistake is played for you and you play the punishment;
 * avoid — you must play the safe move instead of the tempting one.
 */
function exercise(item: Item, side: 'w' | 'b'): DrillInit {
  if (item.kind === 'line') return { start: START, line: item.line.moves, side }
  const t = item.trap
  if (t.kind === 'avoid') return { start: START, line: [...t.path, t.safe ?? ''], side }
  // the punishment must end on your move: drop a final opponent move
  const line = [...t.path, t.bad, ...t.line]
  const lastIsYours = (line.length % 2 === 1) === (side === 'w')
  return { start: START, line: lastIsYours ? line : line.slice(0, -1), side }
}

function buildQueue(course: Course, progress: Map<string, Progress>, mode: Mode, requested: string | null): Item[] {
  const all: Item[] = [
    ...course.lines.map((line) => ({ kind: 'line' as const, line })),
    ...course.traps.map((trap) => ({ kind: 'trap' as const, trap })),
  ]
  if (mode !== 'drill' && mode !== 'review') return all.filter((i) => itemId(i) === requested)
  const dueAt = (i: Item) => +progress.get(itemId(i))!.card!.due
  const pick = mode === 'drill' ? (i: Item) => isDue(progress.get(itemId(i))) : (i: Item) => !!progress.get(itemId(i))?.card
  return all.filter(pick).sort((a, b) => dueAt(a) - dueAt(b))
}

/** Keyed by the query string so switching mode/item (e.g. Learn → Practice) starts fresh. */
export function OpeningTrainerPage() {
  const [params] = useSearchParams()
  return <OpeningTrainer key={params.toString()} />
}

function OpeningTrainer() {
  const { courseId } = useParams()
  const [params] = useSearchParams()
  const mode = (MODES.includes(params.get('mode') as Mode) ? params.get('mode') : 'practice') as Mode
  const [course, setCourse] = useState<Course | null>(null)
  const [error, setError] = useState<string | null>(null)
  const progress = useCourseProgress(courseId)

  useEffect(() => {
    if (!courseId) return
    loadCourse(courseId)
      .then(setCourse)
      .catch((err) => {
        console.warn('[trainer] load failed', { courseId, err })
        setError("Couldn't load this course.")
      })
  }, [courseId])

  if (error)
    return (
      <p className="error course-page" role="alert">
        {error} <Link to="/openings">Back to courses</Link>
      </p>
    )
  if (!course || !progress) return <p className="muted course-page">Loading…</p>
  return <Session course={course} progress={progress} mode={mode} requested={params.get('item')} />
}

/** A training session: a fixed queue (computed once, so finishing items doesn't reshuffle it). */
function Session({ course, progress, mode, requested }: { course: Course; progress: Map<string, Progress>; mode: Mode; requested: string | null }) {
  const [queue] = useState(() => buildQueue(course, progress, mode, requested))
  const [pos, setPos] = useState(0)
  const [results, setResults] = useState<number[]>([])
  const back = `/openings/${course.id}`

  if (queue.length === 0)
    return (
      <div className="course-page empty-state">
        <h1>{mode === 'drill' ? 'Nothing to review right now 🎉' : mode === 'review' ? 'Nothing practised yet' : 'Exercise not found'}</h1>
        {(mode === 'drill' || mode === 'review') && (
          <p className="muted">Lines get a review time after your first Practice. Learn and practise a line first.</p>
        )}
        <Link className="button primary" to={back}>
          Back to {course.name}
        </Link>
      </div>
    )

  const item = queue[pos]
  return (
    <Exercise
      key={itemId(item)}
      course={course}
      progress={progress}
      item={item}
      mode={mode}
      position={{ index: pos, total: queue.length }}
      reviewed={results}
      onFinish={(mistakes) => setResults((r) => [...r, mistakes])}
      onNext={() => setPos((p) => p + 1)}
    />
  )
}

interface ExerciseProps {
  course: Course
  /** Live progress from the course's database subscription (updates as runs are saved). */
  progress: Map<string, Progress>
  item: Item
  mode: Mode
  position: { index: number; total: number }
  reviewed: number[]
  onFinish: (mistakes: number) => void
  onNext: () => void
}

function Exercise({ course, progress, item, mode, position, reviewed, onFinish, onNext }: ExerciseProps) {
  const side = course.side
  const [ex] = useState(() => exercise(item, side))
  const [wasLearned] = useState(() => !!progress.get(itemId(item))?.learned)
  const drill = useDrill(ex)
  const [hints, setHints] = useState(0)
  /** Move index at which the hint was asked (the arrow shows for that move only). */
  const [hintAt, setHintAt] = useState<number | null>(null)
  const [pending, setPending] = useState<{ from: Key; to: Key } | null>(null)
  const [revision, setRevision] = useState(0)
  const saved = useRef(false)
  const now = useNow()
  const back = `/openings/${course.id}`

  // Save the result once when the exercise is finished (an external write, hence the effect).
  const finished = drill.done && !drill.watching
  const mistakes = drill.progress?.mistakes ?? 0
  useEffect(() => {
    if (!finished || saved.current) return
    saved.current = true
    const id = itemId(item)
    const save = mode === 'learn' ? markSeen(course.id, id, item.kind) : recordRun(course.id, id, item.kind, mistakes, hints)
    save.catch((err) => console.error('[trainer] could not save progress', err))
    onFinish(mistakes)
  }, [finished, item, course.id, mode, mistakes, hints, onFinish])

  function restart() {
    saved.current = false
    setHints(0)
    setHintAt(null)
    drill.start(ex.start, ex.line, side)
  }

  // ----- board -----
  const fen = drill.fen ?? ex.start
  const chess = useMemo(() => new Chess(fen), [fen])
  const index = drill.progress?.index ?? 0
  const userTurn = drill.active && !drill.done && !drill.watching && chess.turn() === side
  const dests = useMemo(() => toDests(chess), [chess])
  const hintShown = hintAt === index
  const arrowUci = drill.arrow ?? (userTurn && (mode === 'learn' || hintShown) ? drill.next : undefined)
  const arrows = useMemo<DrawShape[]>(() => {
    if (!arrowUci) return []
    const { from, to } = parseUci(arrowUci)
    return [{ orig: from, dest: to, brush: 'green' }]
  }, [arrowUci])
  const wrong = drill.wrong
  const highlights = useMemo(() => new Map<Key, string>(wrong ? wrong.map((k) => [k, 'wrong']) : []), [wrong])

  function play(move: MoveInput) {
    if (!drill.attempt(move)) setRevision((r) => r + 1)
  }
  function onMove(from: Key, to: Key) {
    if (isPromotion(chess, from, to)) setPending({ from, to })
    else play({ from, to })
  }
  function hint() {
    setHintAt(index)
    setHints((h) => h + 1)
  }

  // ----- texts -----
  const chapter = course.chapters.find((c) => c.id === (item.kind === 'line' ? item.line.chapter : item.trap.chapter))
  const line = item.kind === 'line' ? item.line : null
  const trap = item.kind === 'trap' ? item.trap : null
  const trapBadSan = trap ? trap.sans[trap.path.length] : ''
  const atTrap = !!trap && index >= trap.path.length
  const note = line?.notes.filter(([ply]) => ply <= index).at(-1)?.[1]
  const playedSans = useMemo(() => {
    const c = new Chess(ex.start)
    return ex.line.slice(0, index).map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san)
  }, [ex, index])
  const isLast = position.index + 1 >= position.total
  const lineIds = course.lines.map((l) => l.id)
  const stats = courseStats(lineIds, lineIds, progress, now)
  const mine = progress.get(itemId(item))
  const nowLearned = !!mine?.learned
  const nextReview = mine?.card ? relTime(mine.card.due, now) : null
  const lineTraps = line ? trapsOfLine(line, course.traps) : []

  const finishMessage = (() => {
    if (mode === 'learn') return { tone: 'info', text: 'Step 1 of 2 done ✓ Now play it in Practice with no mistakes and no hints to mark it learned.' }
    const clean = mistakes === 0 && hints === 0
    const what = item.kind === 'line' ? 'Line' : 'Trap'
    if (clean && !wasLearned && nowLearned)
      return { tone: 'good', text: `✔ ${what} learned!${item.kind === 'line' ? ` ${stats.learned}/${course.lines.length} lines in this course.` : ''}` }
    if (clean) return { tone: 'good', text: `✔ Perfect.${nextReview ? ` Next review ${nextReview}.` : ''}` }
    const why = [mistakes ? `${mistakes} mistake${mistakes === 1 ? '' : 's'}` : '', hints ? `${hints} hint${hints === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')
    return wasLearned
      ? { tone: 'warn', text: `${why}. It will come back sooner${nextReview ? ` (${nextReview})` : ''}.` }
      : { tone: 'warn', text: `Not learned yet: ${why}. Play it once with no mistakes and no hints.` }
  })()

  const status = drill.watching
    ? drill.done
      ? 'That is how it gets punished.'
      : 'Watch…'
    : drill.done
      ? null
      : drill.wrong
        ? 'Not that move — try again.'
        : drill.arrow
          ? 'Play the move shown by the arrow.'
          : !userTurn
            ? 'Opponent is moving…'
            : trap && !atTrap
              ? 'Play the opening up to the trap.'
              : mode === 'learn'
                ? 'Play the arrow move.'
                : 'Your move.'

  return (
    <div className="analysis-layout trainer">
      <div className="board-frame">
        <Board
          fen={fen}
          orientation={side === 'w' ? 'white' : 'black'}
          turnColor={chess.turn() === 'w' ? 'white' : 'black'}
          dests={pending || !userTurn ? NO_MOVES : dests}
          lastMove={drill.lastMove}
          check={chess.inCheck()}
          arrows={arrows}
          highlights={highlights}
          revision={revision}
          onMove={onMove}
        />
        {pending && (
          <PromotionPicker
            color={side === 'w' ? 'white' : 'black'}
            onPick={(p) => {
              setPending(null)
              play({ ...pending, promotion: p })
            }}
            onCancel={() => {
              setPending(null)
              setRevision((r) => r + 1)
            }}
          />
        )}
      </div>

      <aside className="panel">
        <section className="trainer-head">
          <div className="trainer-title">
            <Link to={back} className="back-link">
              ← {course.name}
            </Link>
            <span className="small trainer-course-progress" data-testid="trainer-progress">
              <span className="dot learned" /> {stats.learned}/{course.lines.length} learned
            </span>
          </div>
          <div className="trainer-title">
            <span className={`mode-chip ${mode}`}>{MODE_LABEL[mode]}</span>
            {position.total > 1 && (
              <span className="muted small">
                {position.index + 1} / {position.total}
              </span>
            )}
          </div>
          <h2 className="trainer-name" data-testid="trainer-name">
            {trap ? `${trap.kind === 'punish' ? '⚔ Punish' : '⚠ Avoid'} ${trapBadSan}` : line ? stripEco(line.name) : ''}
          </h2>
          <p className="muted small">{chapter?.name}</p>
          {line && mode !== 'learn' && (
            <div className="steps" aria-label="Steps">
              <span className={`step ${mine?.seen ? 'done' : ''}`}>{mine?.seen ? '✓' : '①'} Learn</span>
              <span className="step-arrow">→</span>
              <span className={`step ${nowLearned ? 'done' : ''}`}>{nowLearned ? '✓' : '②'} Practice</span>
            </div>
          )}
        </section>

        <section className="trainer-body">
          {trap && (
            <p className={`trap-explain ${atTrap ? 'active' : ''}`}>
              {trap.kind === 'punish'
                ? `After the opening moves, club players often play ${trapBadSan} (${trap.games.toLocaleString()} games), but Stockfish says it loses. Find the punishment.`
                : `After the opening moves, ${trapBadSan} is a popular mistake (${trap.games.toLocaleString()} games). Play the safe move instead.`}
            </p>
          )}
          {note && (
            <p className="opening-note" data-testid="opening-note">
              📖 {note}
            </p>
          )}
          {status && (
            <p className={`trainer-status ${drill.wrong ? 'wrong' : ''}`} role="status" data-testid="trainer-status">
              {status}
            </p>
          )}
          {drill.done && !drill.watching && (
            <p className={`finish-msg ${finishMessage.tone}`} role="status" data-testid="trainer-status">
              {finishMessage.text}
            </p>
          )}
          <div className="played" aria-label="Moves so far">
            {playedSans.map((s, i) => (
              <span key={i} className={`chip ${trap && i >= trap.path.length ? 'trap-move' : ''}`}>
                {s}
              </span>
            ))}
          </div>
          {drill.progress && (
            <div className="bar slim" aria-hidden="true">
              <div style={{ width: `${(index / Math.max(1, drill.progress.total)) * 100}%` }} />
            </div>
          )}
          {drill.done && lineTraps.length > 0 && (
            <div className="line-traps" aria-label="Traps on this line">
              <span className="muted small">Traps on this line — train them next:</span>
              {lineTraps.map((t) => (
                <Link key={t.id} to={`${back}/train?mode=trap&item=${t.id}`} className={`trap-chip ${t.kind}`}>
                  <span aria-hidden="true">{t.kind === 'punish' ? '⚔' : '⚠'}</span> {t.kind === 'punish' ? 'Punish' : 'Avoid'} {t.sans[t.path.length]}?
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="trainer-actions">
          {!drill.done && mode !== 'learn' && (
            <button type="button" onClick={hint} disabled={!userTurn || hintShown || !!drill.arrow}>
              💡 Hint
            </button>
          )}
          <button type="button" onClick={restart}>
            ↺ Restart
          </button>
          {drill.done && trap?.kind === 'avoid' && !drill.watching && (
            <button
              type="button"
              onClick={() => drill.start(fenAt(newDrill(START, trap.path, side), trap.path.length), [trap.bad, ...trap.line], side, true)}
            >
              👁 Show why {trapBadSan} fails
            </button>
          )}
          {drill.done && mode === 'learn' && line && (
            <Link className="button primary" to={`${back}/train?mode=practice&item=${line.id}`}>
              Practice it now →
            </Link>
          )}
          {drill.done && mode !== 'learn' && !isLast && (
            <button type="button" className="primary" onClick={onNext}>
              Next →
            </button>
          )}
          {drill.done && (isLast || mode === 'learn') && (
            <Link className="button" to={back}>
              Back to course
            </Link>
          )}
        </section>

        {(mode === 'drill' || mode === 'review') && reviewed.length > 0 && (
          <p className="muted small trainer-score">
            Reviewed {reviewed.length}: {reviewed.filter((m) => m === 0).length} without mistakes
          </p>
        )}
      </aside>
    </div>
  )
}
