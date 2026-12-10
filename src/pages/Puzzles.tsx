import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Board } from '../board/Board'
import { PromotionPicker } from '../board/PromotionPicker'
import type { PuzzleLog } from '../db/db'
import { useSetting } from '../db/useSetting'
import { isPromotion, parseUci, toDests } from '../lib/chess'
import type { MoveInput } from '../lib/line'
import { relTime, useNow } from '../lib/time'
import { bandsFor, fromRow, loadBand, loadPuzzleIndex, pickRandom, solverSide, themeLabel, type Puzzle, type PuzzleIndex } from '../puzzles/data'
import { START_RATING, targetRange, updateRating } from '../puzzles/rating'
import { dueForReview, isClean, nextReviewAt, recordAttempt, usePuzzleRecords } from '../puzzles/store'
import { advance, createSet, formatDuration, isWoodpeckerSet, WOODPECKER_SIZE, type WoodpeckerSet } from '../puzzles/woodpecker'
import { useDrill } from '../trainer/useDrill'

type Mode = PuzzleLog['mode']
const MODES: { id: Mode; label: string }[] = [
  { id: 'rated', label: 'Rated' },
  { id: 'theme', label: 'Themes' },
  { id: 'review', label: 'Review' },
  { id: 'woodpecker', label: 'Woodpecker' },
]
const RANGES: { id: string; label: string; range?: [number, number] }[] = [
  { id: 'mine', label: 'My level' },
  { id: '500', label: '500–1000', range: [500, 1000] },
  { id: '1000', label: '1000–1500', range: [1000, 1500] },
  { id: '1500', label: '1500–2000', range: [1500, 2000] },
]
const NO_MOVES: Dests = new Map()
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isString = (v: unknown): v is string => typeof v === 'string'

interface Result {
  mistakes: number
  hints: number
  revealed: boolean
  ms: number
}

export function Puzzles() {
  const [params, setParams] = useSearchParams()
  const mode = (MODES.find((m) => m.id === params.get('mode'))?.id ?? 'rated') as Mode
  const [index, setIndex] = useState<PuzzleIndex | null>(null)
  const [error, setError] = useState<string | null>(null)
  const records = usePuzzleRecords()
  const [rating, setRating] = useSetting('puzzleRating', START_RATING, isNumber)
  const [ratedCount, setRatedCount] = useSetting('puzzleRatedCount', 0, isNumber)
  const [theme, setTheme] = useSetting('puzzleTheme', 'fork', isString)
  const [rangeId, setRangeId] = useSetting('puzzleRange', 'mine', isString)
  const [wood, setWood] = useSetting<WoodpeckerSet | null>('woodpecker', null, isWoodpeckerSet)
  const [current, setCurrent] = useState<{ puzzle: Puzzle; key: number } | null>(null)
  const [empty, setEmpty] = useState<string | null>(null)
  const [delta, setDelta] = useState<number | null>(null)
  const counter = useRef(0)
  const now = useNow()

  useEffect(() => {
    loadPuzzleIndex()
      .then(setIndex)
      .catch((err) => {
        console.error('[puzzles] index failed', err)
        setError("Couldn't load the puzzles.")
      })
  }, [])

  const range: [number, number] = RANGES.find((r) => r.id === rangeId)?.range ?? [...targetRange(rating)]

  /** Finds the next puzzle for the current mode (no state changes — callers apply the result). */
  async function findNext(): Promise<{ puzzle: Puzzle | null; empty: string | null }> {
    if (!index || !records) return { puzzle: null, empty: null }
    if (mode === 'review') {
      const due = dueForReview(records.values())
      if (due[0]) return { puzzle: fromRow(due[0].row), empty: null }
      const next = nextReviewAt(records.values())
      return {
        puzzle: null,
        empty: next ? `No puzzles to review right now. Next one ${relTime(new Date(next), new Date())}.` : 'No missed puzzles yet — the ones you fail come back here.',
      }
    }
    if (mode === 'woodpecker') return wood ? { puzzle: fromRow(wood.rows[wood.pos]), empty: null } : { puzzle: null, empty: 'Create a Woodpecker set to start.' }
    const [lo, hi] = mode === 'rated' ? targetRange(rating) : range
    const all = (await Promise.all(bandsFor(index, lo, hi).map((i) => loadBand(index, i)))).flat()
    const pool = all.filter((p) => p.rating >= lo && p.rating <= hi && (mode === 'rated' || p.themes.includes(theme)))
    const puzzle = pickRandom(pool, new Set(records.keys()))
    return { puzzle, empty: puzzle ? null : 'You have solved every puzzle that matches. Pick another theme or range.' }
  }

  function showNext() {
    findNext()
      .then(({ puzzle, empty }) => {
        setEmpty(empty)
        setCurrent(puzzle ? { puzzle, key: ++counter.current } : null)
      })
      .catch((err) => {
        console.error('[puzzles] could not pick a puzzle', err)
        setError("Couldn't load puzzles. Check your connection and try again.")
      })
  }

  // A new puzzle whenever the data is ready or the mode/filters change (not on every records update).
  const pick = useEffectEvent(showNext)
  const ready = !!index && !!records
  const hasWood = wood !== null
  useEffect(() => {
    if (ready) pick()
  }, [ready, mode, theme, rangeId, hasWood])

  async function onDone(puzzle: Puzzle, r: Result) {
    const clean = isClean(r)
    const firstTry = !records?.has(puzzle.id)
    const rated = (mode === 'rated' || mode === 'theme') && firstTry
    const after = rated ? updateRating(rating, puzzle.rating, clean, ratedCount) : undefined
    if (after !== undefined) {
      setDelta(after - rating)
      setRating(after)
      setRatedCount(ratedCount + 1)
    }
    if (mode === 'woodpecker' && wood) setWood(advance(wood, clean, r.ms, Date.now()))
    const row = [puzzle.id, puzzle.fen, puzzle.moves.join(' '), puzzle.rating, puzzle.themes.join(' '), puzzle.openings.join(' ')] as const
    await recordAttempt({ row: [...row], mode, mistakes: r.mistakes, hints: r.hints, revealed: r.revealed, rated, ratingAfter: after, ms: r.ms }).catch((err) =>
      console.error('[puzzles] could not save attempt', err),
    )
  }

  async function newWoodpeckerSet() {
    if (!index) return
    const [lo, hi] = [Math.max(500, rating - 150), Math.max(600, rating)] // slightly below your level: speed matters
    const all = (await Promise.all(bandsFor(index, lo, hi).map((i) => loadBand(index, i)))).flat().filter((p) => p.rating >= lo && p.rating <= hi)
    const rows = all.map((p) => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.join(' '), p.openings.join(' ')] as [string, string, string, number, string, string])
    setWood(createSet(rows, Date.now()))
  }

  const due = records ? dueForReview(records.values(), now.getTime()).length : 0
  const themes = useMemo(() => (index ? Object.entries(index.themes).sort((a, b) => b[1] - a[1]) : []), [index])

  const header = (
    <section className="puzzle-head">
      <div className="puzzle-tabs segmented" role="tablist" aria-label="Puzzle mode">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => setParams({ mode: m.id })}>
            {m.label}
            {m.id === 'review' && due > 0 && <span className="badge">{due}</span>}
          </button>
        ))}
      </div>
      <div className="puzzle-rating" data-testid="puzzle-rating">
        <span className="muted small">Puzzle rating</span>
        <strong>{rating}</strong>
        {delta !== null && <span className={`delta ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? `+${delta}` : delta}</span>}
      </div>
      {mode === 'theme' && (
        <div className="puzzle-filters">
          <select value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Theme">
            {themes.map(([t, n]) => (
              <option key={t} value={t}>
                {themeLabel(t)} ({n})
              </option>
            ))}
          </select>
          <select value={rangeId} onChange={(e) => setRangeId(e.target.value)} aria-label="Rating range">
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id === 'mine' ? `My level (${targetRange(rating).join('–')})` : r.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {mode === 'woodpecker' && wood && (
        <p className="muted small woodpecker-info" data-testid="woodpecker-info">
          Cycle {wood.cycle} · puzzle {wood.pos + 1}/{wood.rows.length} · this cycle {formatDuration(wood.cycleMs)}, {wood.solvedThisCycle} solved
          {wood.history.length > 0 &&
            ` · last cycle ${formatDuration(wood.history.at(-1)!.ms)} (${wood.history.at(-1)!.solved}/${wood.history.at(-1)!.total})`}
        </p>
      )}
    </section>
  )

  if (error)
    return (
      <p className="error course-page" role="alert">
        {error}
      </p>
    )

  return current ? (
    <PuzzleExercise
      key={current.key}
      puzzle={current.puzzle}
      mode={mode}
      header={header}
      onDone={onDone}
      onNext={() => {
        setDelta(null)
        showNext()
      }}
    />
  ) : (
    <div className="analysis-layout trainer">
      <div className="board-frame empty-board">
        <Board fen={new Chess().fen()} orientation="white" turnColor="white" />
      </div>
      <aside className="panel">
        {header}
        <section className="trainer-body">
          {!index || !records ? (
            <p className="muted">Loading puzzles…</p>
          ) : (
            <>
              {empty && (
                <p className="muted" data-testid="puzzle-empty">
                  {empty}
                </p>
              )}
              {mode === 'woodpecker' && (
                <div className="woodpecker-start">
                  <p>
                    <strong>Woodpecker method:</strong> solve the same {WOODPECKER_SIZE} puzzles again and again. Each cycle you'll get faster — the
                    patterns become automatic.
                  </p>
                  <button type="button" className="primary" onClick={newWoodpeckerSet}>
                    Create a set of {WOODPECKER_SIZE} puzzles ({Math.max(500, rating - 150)}–{Math.max(600, rating)})
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </aside>
    </div>
  )
}

interface ExerciseProps {
  puzzle: Puzzle
  mode: Mode
  header: React.ReactNode
  onDone: (p: Puzzle, r: Result) => void
  onNext: () => void
}

function PuzzleExercise({ puzzle, mode, header, onDone, onNext }: ExerciseProps) {
  const side = solverSide(puzzle)
  const [init] = useState(() => ({ start: puzzle.fen, line: puzzle.moves, side, acceptMate: true }))
  const drill = useDrill(init)
  const [startedAt] = useState(() => Date.now())
  const [hints, setHints] = useState(0)
  const [hintAt, setHintAt] = useState<number | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [pending, setPending] = useState<{ from: Key; to: Key } | null>(null)
  const [revision, setRevision] = useState(0)
  const reported = useRef(false)

  const index = drill.progress?.index ?? 0
  const mistakes = drill.progress?.mistakes ?? 0
  const solvedNow = drill.done && !drill.watching && !revealed
  const finished = solvedNow || revealed

  function report(r: Result) {
    if (reported.current) return
    reported.current = true
    onDone(puzzle, r)
  }
  const reportSolved = useEffectEvent(() => report({ mistakes, hints, revealed: false, ms: Date.now() - startedAt }))
  useEffect(() => {
    if (solvedNow) reportSolved() // saving the attempt is an external write
  }, [solvedNow])

  function showSolution() {
    setRevealed(true)
    report({ mistakes, hints, revealed: true, ms: Date.now() - startedAt })
    drill.start(puzzle.fen, puzzle.moves, side, true)
  }

  const fen = drill.fen ?? puzzle.fen
  const chess = useMemo(() => new Chess(fen), [fen])
  const userTurn = drill.active && !drill.done && !drill.watching && chess.turn() === side
  const dests = useMemo(() => toDests(chess), [chess])
  const hintSquare = hintAt === index && drill.next ? (drill.next.slice(0, 2) as Key) : undefined
  const arrows = useMemo<DrawShape[]>(() => {
    if (!drill.arrow) return []
    const { from, to } = parseUci(drill.arrow)
    return [{ orig: from, dest: to, brush: 'green' }]
  }, [drill.arrow])
  const wrong = drill.wrong
  const highlights = useMemo(() => {
    const m = new Map<Key, string>()
    if (hintSquare) m.set(hintSquare, 'hint')
    if (wrong) wrong.forEach((k) => m.set(k, 'wrong'))
    return m
  }, [hintSquare, wrong])

  function play(move: MoveInput) {
    if (!drill.attempt(move)) setRevision((r) => r + 1)
  }
  function onMove(from: Key, to: Key) {
    if (isPromotion(chess, from, to)) setPending({ from, to })
    else play({ from, to })
  }

  const failed = mistakes > 0 || hints > 0 || revealed
  const status = revealed
    ? drill.done
      ? 'Solution shown.'
      : 'Showing the solution…'
    : solvedNow
      ? failed
        ? 'Solved — but with help, so it counts as missed and will come back in Review.'
        : 'Solved! ✔'
      : drill.wrong
        ? "That's not the move. Try again."
        : !userTurn
          ? 'Opponent is moving…'
          : index <= 1
            ? `Your turn: find the best move for ${side === 'w' ? 'White' : 'Black'}.`
            : 'Good! Keep going…'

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
        {header}
        <section className="trainer-body">
          <p className={`trainer-status ${drill.wrong ? 'wrong' : solvedNow && !failed ? 'done' : ''}`} role="status" data-testid="puzzle-status" data-puzzle={puzzle.id}>
            {status}
          </p>
          {finished && (
            <div className="puzzle-meta" data-testid="puzzle-meta">
              <span>
                Puzzle rating <strong>{puzzle.rating}</strong>
              </span>
              <div className="theme-chips">
                {puzzle.themes.map((t) => (
                  <span key={t} className="chip">
                    {themeLabel(t)}
                  </span>
                ))}
              </div>
              <a className="small" href={`https://lichess.org/training/${encodeURIComponent(puzzle.id)}`} target="_blank" rel="noreferrer noopener">
                View on Lichess ↗
              </a>
            </div>
          )}
          {mode === 'review' && !finished && <p className="muted small">A puzzle you missed before — solve it cleanly to push it further out.</p>}
        </section>
        <section className="trainer-actions">
          {!finished && (
            <>
              <button
                type="button"
                onClick={() => {
                  setHintAt(index)
                  setHints((h) => h + 1)
                }}
                disabled={!userTurn || hintAt === index}
              >
                💡 Hint
              </button>
              <button type="button" onClick={showSolution} disabled={drill.watching}>
                👁 Show solution
              </button>
            </>
          )}
          {finished && (
            <button type="button" className="primary" onClick={onNext} disabled={revealed && !drill.done}>
              Next puzzle →
            </button>
          )}
        </section>
      </aside>
    </div>
  )
}
