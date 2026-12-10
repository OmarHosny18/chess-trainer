import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { evaluate } from '../analysis/analyzeGame'
import { MoveIcon } from '../analysis/MoveIcon'
import { MOVE_ICONS } from '../analysis/moveIcons'
import { isGoodEnough } from '../analysis/review'
import { Board } from '../board/Board'
import { PromotionPicker } from '../board/PromotionPicker'
import { getEngine } from '../engine/stockfish'
import { isPromotion, parseUci, toDests } from '../lib/chess'
import type { MoveInput } from '../lib/line'
import { relTime, useNow } from '../lib/time'
import { loadCourse, loadIndex, type Course } from '../openings/data'
import { mistakeQueue, recordMistakeAttempt, useTrainingData } from '../training/mistakes'
import { isTrainableMistake, sanOf, type Phase, type UserMove } from '../training/positions'
import { buildRepertoire, findDeviation, groupDeviations } from '../training/repertoire'
import { useDrill } from '../trainer/useDrill'

const CHECK_DEPTH = 14
const NO_MOVES: Dests = new Map()
type Tab = 'practice' | 'habits'
type KindFilter = 'all' | 'blunder' | 'mistake' | 'miss'

export function Mistakes() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'habits' ? 'habits' : 'practice'
  const data = useTrainingData()

  const tabs = (
    <div className="puzzle-tabs segmented" role="tablist" aria-label="My mistakes">
      <button type="button" role="tab" aria-selected={tab === 'practice'} onClick={() => setParams({})}>
        Practice
      </button>
      <button type="button" role="tab" aria-selected={tab === 'habits'} onClick={() => setParams({ tab: 'habits' })}>
        Opening habits
      </button>
    </div>
  )

  if (!data.games || !data.moves || !data.records) return <p className="muted course-page">Loading…</p>
  if (data.games.length === 0)
    return (
      <EmptyState tabs={tabs}>
        No games yet. <Link to="/games">Sync your Chess.com games</Link> first.
      </EmptyState>
    )
  if (tab === 'habits') return <Habits tabs={tabs} games={data.games} />
  if (data.analysed === 0)
    return (
      <EmptyState tabs={tabs}>
        None of your games are analysed yet. <Link to="/games">Analyse them on the Games page</Link> to unlock your mistakes.
      </EmptyState>
    )
  return <Practice tabs={tabs} moves={data.moves} records={data.records} />
}

function EmptyState({ tabs, children }: { tabs: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="course-page training-page">
      {tabs}
      <p className="muted empty-note" data-testid="mistakes-empty">
        {children}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------- practice

function Practice({ tabs, moves, records }: { tabs: React.ReactNode; moves: UserMove[]; records: NonNullable<ReturnType<typeof useTrainingData>['records']> }) {
  const [phase, setPhase] = useState<Phase | 'all'>('all')
  const [kind, setKind] = useState<KindFilter>('all')
  const now = useNow()
  const match = (m: UserMove, ph: Phase | 'all', k: KindFilter) => (ph === 'all' || m.phase === ph) && (k === 'all' || m.kind === k)
  const first = (ph: Phase | 'all', k: KindFilter, exclude?: string) =>
    mistakeQueue(
      moves.filter((m) => match(m, ph, k)),
      records,
    ).find((m) => m.id !== exclude) ?? null
  // the exercise on screen is frozen (its record changes when answered, which would drop it from the queue)
  const [current, setCurrent] = useState<UserMove | null>(() => first('all', 'all'))

  const filtered = useMemo(() => moves.filter((m) => match(m, phase, kind)), [moves, phase, kind])
  const queue = useMemo(() => mistakeQueue(filtered, records, now.getTime()), [filtered, records, now])
  const total = filtered.filter(isTrainableMistake).length
  const due = queue.filter((m) => records.has(m.id)).length
  const fresh = queue.length - due
  const nextDue = Math.min(...[...records.values()].flatMap((r) => (r.due && r.due > now.getTime() ? [r.due] : [])))


  const header = (
    <section className="puzzle-head">
      {tabs}
      <p className="muted small" data-testid="mistakes-counts">
        {total} mistakes in your analysed games · <strong>{due}</strong> due · <strong>{fresh}</strong> new
      </p>
      <div className="puzzle-filters">
        <select
          value={phase}
          onChange={(e) => {
            const v = e.target.value as Phase | 'all'
            setPhase(v)
            setCurrent(first(v, kind))
          }}
          aria-label="Game phase"
        >
          <option value="all">All phases</option>
          <option value="opening">Opening</option>
          <option value="middlegame">Middlegame</option>
          <option value="endgame">Endgame</option>
        </select>
        <select
          value={kind}
          onChange={(e) => {
            const v = e.target.value as KindFilter
            setKind(v)
            setCurrent(first(phase, v))
          }}
          aria-label="Mistake kind"
        >
          <option value="all">All kinds</option>
          <option value="blunder">Blunders</option>
          <option value="mistake">Mistakes</option>
          <option value="miss">Misses</option>
        </select>
      </div>
    </section>
  )

  if (!current)
    return (
      <div className="course-page training-page">
        {header}
        <p className="muted empty-note" data-testid="mistakes-empty">
          {total === 0
            ? 'No mistakes match these filters. 🎉'
            : `Nothing to practise right now.${Number.isFinite(nextDue) ? ` Next review ${relTime(new Date(nextDue), now)}.` : ''}`}
        </p>
      </div>
    )
  return <MistakeExercise key={current.id} m={current} header={header} onNext={() => setCurrent(first(phase, kind, current.id))} />
}

type ExPhase = 'find' | 'checking' | 'played' | 'fail' | 'solved' | 'revealed'

function MistakeExercise({ m, header, onNext }: { m: UserMove; header: React.ReactNode; onNext: () => void }) {
  const [ph, setPh] = useState<ExPhase>('find')
  const [tryFen, setTryFen] = useState<string | null>(null)
  const [tryMove, setTryMove] = useState<[Key, Key] | null>(null)
  const [mistakes, setMistakes] = useState(0)
  const [hints, setHints] = useState(0)
  const [pending, setPending] = useState<{ from: Key; to: Key } | null>(null)
  const [revision, setRevision] = useState(0)
  const saved = useRef(false)
  const drill = useDrill()

  const done = ph === 'solved' || ph === 'revealed'
  function finish(next: 'solved' | 'revealed', mist = mistakes) {
    setPh(next)
    if (saved.current) return
    saved.current = true
    recordMistakeAttempt(m.id, { mistakes: mist, hints, revealed: next === 'revealed' }).catch((err) => console.error('[mistakes] could not save attempt', err))
  }

  async function attempt(move: MoveInput) {
    if (ph !== 'find') return
    let fenAfter: string
    let uci: string
    let mate: boolean
    try {
      const c = new Chess(m.fenBefore)
      uci = c.move(move).lan
      fenAfter = c.fen()
      mate = c.isCheckmate()
    } catch {
      setRevision((r) => r + 1)
      return
    }
    setTryFen(fenAfter)
    setTryMove([move.from, move.to])
    if (uci === m.best?.uci || mate) return finish('solved')
    if (uci === m.played.uci) {
      setMistakes((n) => n + 1)
      return setPh('played')
    }
    setPh('checking')
    try {
      const ev = await evaluate(getEngine(), fenAfter, CHECK_DEPTH)
      if (!ev) return setPh('find') // superseded
      if (isGoodEnough(m.evalBefore, ev, m.side)) finish('solved')
      else {
        setMistakes((n) => n + 1)
        setPh('fail')
      }
    } catch (err) {
      console.error('[mistakes] could not check move', err)
      setPh('find')
      setTryFen(null)
      setTryMove(null)
    }
  }

  function retry() {
    setPh('find')
    setTryFen(null)
    setTryMove(null)
  }

  const fen = drill.active && drill.fen ? drill.fen : (tryFen ?? m.fenBefore)
  const chess = useMemo(() => new Chess(fen), [fen])
  const canMove = ph === 'find' && !drill.active
  const dests = useMemo(() => toDests(chess), [chess])
  const showBest = ph === 'revealed' && !drill.active && m.best
  const arrows = useMemo<DrawShape[]>(() => {
    if (!showBest) return []
    const { from, to } = parseUci(m.best!.uci)
    return [{ orig: from, dest: to, brush: 'green' }]
  }, [showBest, m.best])
  const highlights = useMemo(() => new Map<Key, string>(hints > 0 && ph === 'find' && m.best ? [[m.best.uci.slice(0, 2) as Key, 'hint']] : []), [hints, ph, m.best])
  const replySan = m.reply ? sanOf(m.fenAfter, m.reply) : ''
  const sideName = m.side === 'w' ? 'White' : 'Black'

  function onMove(from: Key, to: Key) {
    if (isPromotion(chess, from, to)) setPending({ from, to })
    else void attempt({ from, to })
  }

  const status = drill.active
    ? drill.done
      ? 'That was the engine’s line.'
      : 'Watching the best line…'
    : {
        find: `Move ${m.moveNumber}: find a better move for ${sideName}.`,
        checking: 'Checking your move…',
        played: "That's the move you played in the game. Find a better one.",
        fail: 'Not good enough — Stockfish says it still loses too much.',
        solved: mistakes === 0 && hints === 0 ? 'Correct! ✔' : 'Correct — it will come back sooner because you needed help.',
        revealed: `The best move was ${m.best?.san ?? '?'}.`,
      }[ph]

  return (
    <div className="analysis-layout trainer">
      <div className="board-frame">
        <Board
          fen={fen}
          orientation={m.side === 'w' ? 'white' : 'black'}
          turnColor={chess.turn() === 'w' ? 'white' : 'black'}
          dests={pending || !canMove ? NO_MOVES : dests}
          lastMove={drill.active ? drill.lastMove : (tryMove ?? undefined)}
          check={chess.inCheck()}
          arrows={arrows}
          highlights={highlights}
          revision={revision}
          onMove={onMove}
        />
        {pending && (
          <PromotionPicker
            color={m.side === 'w' ? 'white' : 'black'}
            onPick={(p) => {
              setPending(null)
              void attempt({ ...pending, promotion: p })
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
          <p className="learn-title">
            <MoveIcon kind={m.kind} />
            <span>
              vs {m.opponent}, move {m.moveNumber}: you played <strong>{m.played.san}</strong> ({MOVE_ICONS[m.kind].label.toLowerCase()}).
            </span>
          </p>
          <p className={`trainer-status ${ph === 'fail' || ph === 'played' ? 'wrong' : ph === 'solved' ? 'done' : ''}`} role="status" data-testid="mistake-status" data-mistake={m.id}>
            {status}
          </p>
          {done && (
            <p className="muted small" data-testid="mistake-context">
              Best was <strong>{m.best?.san}</strong>. In the game, {m.played.san}
              {replySan ? ` was answered by ${replySan}.` : '.'}
            </p>
          )}
        </section>
        <section className="trainer-actions">
          {(ph === 'fail' || ph === 'played') && (
            <button type="button" onClick={retry}>
              ↺ Try again
            </button>
          )}
          {!done && (
            <>
              <button type="button" onClick={() => setHints((h) => h + 1)} disabled={ph !== 'find' || hints > 0}>
                💡 Hint
              </button>
              <button type="button" onClick={() => finish('revealed', mistakes)} disabled={ph === 'checking'}>
                👁 Show move
              </button>
            </>
          )}
          {done && m.bestPv.length > 0 && (
            <button type="button" onClick={() => drill.start(m.fenBefore, m.bestPv.slice(0, 8), m.side, true)} disabled={drill.active && !drill.done}>
              ▶ Watch the best line
            </button>
          )}
          {done && (
            <Link className="button" to={`/analysis?game=${encodeURIComponent(m.gameId)}`}>
              Open game
            </Link>
          )}
          {done && (
            <button type="button" className="primary" onClick={onNext}>
              Next mistake →
            </button>
          )}
        </section>
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------- opening habits

function Habits({ tabs, games }: { tabs: React.ReactNode; games: NonNullable<ReturnType<typeof useTrainingData>['games']> }) {
  const [courses, setCourses] = useState<Course[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    loadIndex()
      .then((idx) => Promise.all(idx.map((c) => loadCourse(c.id))))
      .then(setCourses)
      .catch((err) => {
        console.error('[habits] could not load courses', err)
        setError("Couldn't load your opening courses.")
      })
  }, [])

  const groups = useMemo(() => {
    if (!courses) return null
    const rep = buildRepertoire(courses)
    return groupDeviations(games.flatMap((g) => findDeviation(g, rep) ?? []))
  }, [courses, games])

  return (
    <div className="course-page training-page">
      {tabs}
      <p className="muted small">Where you left your opening courses in real games, most frequent first. Practise the course line to fix the habit.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!groups && !error && <p className="muted">Checking your games…</p>}
      {groups?.length === 0 && (
        <p className="muted empty-note" data-testid="mistakes-empty">
          No deviations found — you followed your repertoire (or your opponents left it first). 🎉
        </p>
      )}
      <ul className="line-list habits" data-testid="habits">
        {groups?.map((g) => (
          <li key={g.key} className="line-row" data-testid="habit-row">
            <div className="line-main">
              <span className="habit-count" title="Games">
                ×{g.count}
              </span>
              <div className="line-text">
                <span className="line-name">
                  Move {g.moveNumber} ({g.side === 'w' ? 'White' : 'Black'}): you played <span className="bad-move">{g.played}</span>, your course plays{' '}
                  <span className="good-move">{g.expected.san}</span>
                </span>
                <span className="muted small">
                  {g.expected.courseName} · {g.expected.lineName.replace(/^[A-E]\d\d · /, '')}
                </span>
              </div>
              <Link className="button small" to={`/analysis?game=${encodeURIComponent(g.gameIds[0])}`}>
                Last game
              </Link>
              <Link className="button small primary" to={`/openings/${g.expected.courseId}/train?mode=practice&item=${g.expected.lineId}`}>
                Practise line
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
