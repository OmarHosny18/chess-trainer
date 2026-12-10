import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess } from 'chess.js'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Board } from '../board/Board'
import { PromotionPicker } from '../board/PromotionPicker'
import { isPromotion, parseUci, toDests } from '../lib/chess'
import type { MoveInput } from '../lib/line'
import { bumpActivity } from '../training/activity'
import { buildRound, ROUND_SIZE, type BlunderQuestion } from '../training/blunderCheck'
import { useTrainingData } from '../training/mistakes'
import { sanOf } from '../training/positions'
import { useDrill } from '../trainer/useDrill'

const NO_MOVES: Dests = new Map()

export function BlunderCheck() {
  const data = useTrainingData()
  const [round, setRound] = useState<BlunderQuestion[] | null>(null)
  const [pos, setPos] = useState(0)
  const [score, setScore] = useState(0)

  if (!data.moves) return <p className="muted course-page">Loading…</p>

  const start = () => {
    setRound(buildRound(data.moves!))
    setPos(0)
    setScore(0)
  }

  if (!round)
    return (
      <div className="course-page training-page">
        <h1>Blunder check</h1>
        <p className="intro">
          Before every move, ask: <strong>is it safe?</strong> This drill shows moves from your own games — some were fine, some lost material or the game.
          Decide, and when a move is unsafe, find how the opponent punishes it.
        </p>
        {data.analysed === 0 ? (
          <p className="muted" data-testid="blunder-empty">
            Needs analysed games. <Link to="/games">Sync and analyse your games</Link> first.
          </p>
        ) : (
          <button type="button" className="primary" onClick={start} data-testid="blunder-start">
            Start a round ({ROUND_SIZE} positions)
          </button>
        )}
      </div>
    )

  if (round.length === 0)
    return (
      <div className="course-page training-page">
        <h1>Blunder check</h1>
        <p className="muted" data-testid="blunder-empty">
          No mistakes found in your analysed games yet — analyse more games to build rounds.
        </p>
      </div>
    )

  if (pos >= round.length)
    return (
      <div className="course-page training-page">
        <h1>Blunder check</h1>
        <p className="finish-msg good" data-testid="blunder-score">
          Round done: {score}/{round.length} correct.
        </p>
        <button type="button" className="primary" onClick={start}>
          New round
        </button>
      </div>
    )

  return (
    <Question
      key={`${round[pos].move.id}-${pos}`}
      q={round[pos]}
      progress={`${pos + 1} / ${round.length}`}
      onAnswered={(correct) => correct && setScore((s) => s + 1)}
      onNext={async () => {
        // the round only counts once it is saved (bumpActivity logs its own failures)
        if (pos + 1 >= round.length) await bumpActivity({ blunderRounds: 1 })
        setPos((p) => p + 1)
      }}
    />
  )
}

type Step = 'ask' | 'punish' | 'explain'

function Question({ q, progress, onAnswered, onNext }: { q: BlunderQuestion; progress: string; onAnswered: (correct: boolean) => void; onNext: () => void }) {
  const m = q.move
  const opp = m.side === 'w' ? 'b' : 'w'
  const [chosen, setStep] = useState<Step>('ask')
  const [answer, setAnswer] = useState<boolean | null>(null)
  const drill = useDrill()
  const [pending, setPending] = useState<{ from: Key; to: Key } | null>(null)
  const [revision, setRevision] = useState(0)
  const answered = useRef(false)

  function choose(saysUnsafe: boolean) {
    if (answered.current) return
    answered.current = true
    const correct = saysUnsafe === q.unsafe
    setAnswer(saysUnsafe)
    onAnswered(correct)
    if (correct && q.unsafe) {
      // now find the punishment: the user plays the opponent's best reply
      drill.start(m.fenAfter, [m.reply!], opp, false, true)
      setStep('punish')
    } else setStep('explain')
  }

  // once the punishment is found, explain
  const step: Step = chosen === 'punish' && drill.done ? 'explain' : chosen

  const fen = step === 'ask' ? m.fenBefore : step === 'punish' ? (drill.fen ?? m.fenAfter) : drill.active && drill.fen ? drill.fen : m.fenAfter
  const chess = useMemo(() => new Chess(fen), [fen])
  const canMove = step === 'punish' && !drill.done
  const dests = useMemo(() => toDests(chess), [chess])
  const playedSan = m.played.san
  const replySan = m.reply ? sanOf(m.fenAfter, m.reply) : ''
  const arrows = useMemo<DrawShape[]>(() => {
    if (step === 'ask') {
      const { from, to } = parseUci(m.played.uci)
      return [{ orig: from, dest: to, brush: 'blue' }]
    }
    if (step === 'punish' && drill.arrow) {
      const { from, to } = parseUci(drill.arrow)
      return [{ orig: from, dest: to, brush: 'green' }]
    }
    if (step === 'explain' && q.unsafe && m.reply && !drill.done) {
      const { from, to } = parseUci(m.reply)
      return [{ orig: from, dest: to, brush: 'red' }]
    }
    return []
  }, [step, drill.arrow, drill.done, q.unsafe, m.reply, m.played.uci])
  const wrong = drill.wrong
  const highlights = useMemo(() => new Map<Key, string>(wrong ? wrong.map((k) => [k, 'wrong']) : []), [wrong])
  const lastMove: Key[] | undefined = step === 'ask' ? undefined : (drill.lastMove ?? [m.played.uci.slice(0, 2) as Key, m.played.uci.slice(2, 4) as Key])

  function play(move: MoveInput) {
    if (!drill.attempt(move)) setRevision((r) => r + 1)
  }

  const correct = answer !== null && answer === q.unsafe
  const explanation = q.unsafe
    ? `${playedSan} was unsafe (${m.kind}): ${replySan} punishes it.`
    : `${playedSan} was safe — Stockfish rated it ${m.kind === 'excellent' ? 'excellent' : m.kind === 'great' ? 'a great move' : 'the best move'}.`

  return (
    <div className="analysis-layout trainer">
      <div className="board-frame">
        <Board
          fen={fen}
          orientation={m.side === 'w' ? 'white' : 'black'}
          turnColor={chess.turn() === 'w' ? 'white' : 'black'}
          dests={pending || !canMove ? NO_MOVES : dests}
          lastMove={lastMove}
          check={chess.inCheck()}
          arrows={arrows}
          highlights={highlights}
          revision={revision}
          onMove={(from, to) => (isPromotion(chess, from, to) ? setPending({ from, to }) : play({ from, to }))}
        />
        {pending && (
          <PromotionPicker
            color={opp === 'w' ? 'white' : 'black'}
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
            <span className="mode-chip drill">Blunder check</span>
            <span className="muted small">{progress}</span>
          </div>
          <p className="muted small">
            vs {m.opponent}, move {m.moveNumber}
          </p>
        </section>
        <section className="trainer-body">
          {step === 'ask' && (
            <p className="trainer-status" data-testid="blunder-question" data-move={m.id}>
              You're about to play <strong>{playedSan}</strong>. Is it safe?
            </p>
          )}
          {step === 'punish' && (
            <p className={`trainer-status ${drill.wrong ? 'wrong' : ''}`} role="status" data-testid="blunder-status">
              {drill.wrong ? 'Not that one — how does the opponent punish it?' : `Right, it's unsafe! Now play the opponent's punishing move.`}
            </p>
          )}
          {step === 'explain' && (
            <p className={`finish-msg ${correct ? 'good' : 'warn'}`} role="status" data-testid="blunder-status">
              {correct ? '✔ Correct. ' : '✘ Not quite. '}
              {explanation}
            </p>
          )}
        </section>
        <section className="trainer-actions">
          {step === 'ask' && (
            <>
              <button type="button" className="primary" onClick={() => choose(false)}>
                ✓ Safe
              </button>
              <button type="button" className="danger" onClick={() => choose(true)}>
                ⚠ Unsafe
              </button>
            </>
          )}
          {step === 'explain' && q.unsafe && m.reply && (
            <button type="button" onClick={() => drill.start(m.fenAfter, [m.reply!], opp, true)} disabled={drill.active && !drill.done}>
              ▶ Show the punishment
            </button>
          )}
          {step === 'explain' && (
            <button type="button" className="primary" onClick={onNext}>
              Next →
            </button>
          )}
        </section>
      </aside>
    </div>
  )
}
