import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Color, Dests, Key } from '@lichess-org/chessground/types'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EvalGraph } from '../analysis/EvalGraph'
import { GameSummary } from '../analysis/GameSummary'
import { ImportPgnButton } from '../analysis/ImportPgnDialog'
import { LearnPanel } from '../analysis/LearnPanel'
import type { Side } from '../analysis/judge'
import { MoveCard } from '../analysis/MoveCard'
import { boardBadgeSvg } from '../analysis/moveIcons'
import { parsePgn, type ParsedGame } from '../analysis/pgn'
import { reviewGame, sideOfPly, type MoveKind } from '../analysis/review'
import { useGameAnalysis } from '../analysis/useGameAnalysis'
import { useLearn } from '../analysis/useLearn'
import { IconFlip } from '../app/icons'
import { ANALYSIS_DEPTHS, useSettings } from '../app/settings'
import { Board } from '../board/Board'
import { EvalBar } from '../board/EvalBar'
import { MoveList } from '../board/MoveList'
import { NavBar } from '../board/NavBar'
import { PromotionPicker } from '../board/PromotionPicker'
import { useLine } from '../board/useLine'
import { formatScore } from '../engine/uci'
import { useEngineLines } from '../engine/useEngine'
import { isPromotion, parseUci, pvToMoves, pvToSan, toDests, turnColor } from '../lib/chess'
import { replay, type MoveInput, type Ply } from '../lib/line'
import { useDrill } from '../trainer/useDrill'
import type { SavedAnalysis } from '../games/chesscom'
import { buildSavedAnalysis, getGame, saveAnalysis } from '../games/store'

const LIVE_DEPTH = 18
const NO_MOVES: Dests = new Map()

interface Game extends ParsedGame {
  key: string
  /** Set when the game comes from the synced chess.com games (its analysis gets saved there). */
  storedId?: string
  pgn?: string
  plies: Ply[]
  /** fens[i] = position after i moves (fens[0] = start). */
  fens: string[]
}

const arrowShape = (uci: string, brush: string): DrawShape => {
  const { from, to } = parseUci(uci)
  return { orig: from, dest: to, brush }
}

export function Analysis() {
  const settings = useSettings()
  const [game, setGame] = useState<Game | null>(null)
  const [sideOverride, setSideOverride] = useState<Side | null>(null)
  const [orientation, setOrientation] = useState<Color>('white')
  const [pending, setPending] = useState<{ from: Key; to: Key } | null>(null)
  const [revision, setRevision] = useState(0)
  const [engineOpen, setEngineOpen] = useState(true)
  /** Ply index of the game move whose best line is being shown on the board. */
  const [variationOf, setVariationOf] = useState<number | null>(null)
  /** Ply (position) whose best move the user revealed in the move card. */
  const [revealedAt, setRevealedAt] = useState<number | null>(null)

  const analysis = useGameAnalysis(game?.key ?? '')
  const startSide: Side = game?.startFen.split(' ')[1] === 'b' ? 'b' : 'w'
  const review = useMemo(
    () => (game ? reviewGame(game.plies, analysis.evals, game.startFen, startSide, analysis.book?.plies ?? 0) : null),
    [game, analysis.evals, startSide, analysis.book],
  )

  const me = settings.username.toLowerCase()
  const detectedSide: Side | null = !game ? null : game.headers.White?.toLowerCase() === me ? 'w' : game.headers.Black?.toLowerCase() === me ? 'b' : null
  const userSide = sideOverride ?? detectedSide ?? 'w'

  const learn = useLearn({
    plies: game?.plies ?? [],
    fens: game?.fens ?? [],
    evals: analysis.evals,
    reviews: review?.moves ?? [],
    side: userSide,
  })
  const drill = useDrill()
  const line = useLine({ keys: !learn.active })

  // How much of the explored line still follows the game (analysis applies only there).
  const matchLen = useMemo(() => {
    if (!game || line.startFen !== game.startFen) return 0
    let i = 0
    while (i < line.plies.length && i < game.plies.length && line.plies[i].uci === game.plies[i].uci) i++
    return i
  }, [game, line.startFen, line.plies])
  const onGame = !!game && line.ply <= matchLen
  const storedEval = onGame ? analysis.evals[line.ply] : undefined
  const moveReview = onGame && line.ply > 0 ? review?.moves[line.ply - 1] : null

  const liveFen = learn.active || analysis.status === 'running' ? null : line.fen
  const { lines, error: engineError } = useEngineLines(liveFen, LIVE_DEPTH, 3)

  // ----- game lifecycle -----
  const analysedDepth = useRef(ANALYSIS_DEPTHS[settings.analysisDepth])
  function startAnalysis(g: Game) {
    const sans = g.startFen === DEFAULT_POSITION ? g.plies.map((p) => p.san) : [] // book only from the initial position
    analysedDepth.current = ANALYSIS_DEPTHS[settings.analysisDepth]
    analysis.start(g.key, g.fens, analysedDepth.current, sans)
  }

  /** Opens a game; a saved analysis is shown instantly instead of re-running the engine. */
  function onImport(parsed: ParsedGame, from?: { id: string; pgn: string; saved?: SavedAnalysis }) {
    const plies = replay(parsed.moves, parsed.startFen)
    const g: Game = {
      ...parsed,
      key: crypto.randomUUID(),
      plies,
      fens: [parsed.startFen, ...plies.map((p) => p.fen)],
      storedId: from?.id,
      pgn: from?.pgn,
    }
    if (!from) setParams({}, { replace: true })
    learn.stop()
    drill.stop()
    setSideOverride(null)
    setVariationOf(null)
    setGame(g)
    line.load(parsed.moves, parsed.startFen)
    const black = parsed.headers.Black?.toLowerCase() === me && parsed.headers.White?.toLowerCase() !== me
    setOrientation(black ? 'black' : 'white')
    if (from?.saved && from.saved.evals.length === g.fens.length) analysis.restore(g.key, from.saved.evals, from.saved.book)
    else startAnalysis(g)
  }

  // ----- synced games: /?game=<chess.com uuid> -----
  const [params, setParams] = useSearchParams()
  const gameParam = params.get('game')
  const [loadError, setLoadError] = useState<string | null>(null)
  const openStored = useEffectEvent(onImport)
  const badLink = !!gameParam && !/^[0-9a-f-]{8,64}$/i.test(gameParam)
  const openError = badLink ? 'That game link is not valid.' : loadError
  useEffect(() => {
    if (!gameParam || badLink) return
    let alive = true
    getGame(gameParam)
      .then((stored) => {
        if (!alive) return
        if (!stored) return setLoadError('Game not found. Sync your games on the Games page.')
        setLoadError(null)
        openStored(parsePgn(stored.pgn), { id: stored.id, pgn: stored.pgn, saved: stored.analysis })
      })
      .catch((err) => {
        console.error('[analysis] could not open stored game', { gameParam, err })
        if (alive) setLoadError("Couldn't open that game.")
      })
    return () => {
      alive = false
    }
  }, [gameParam, badLink])

  // Save a fresh analysis of a synced game once it finishes (an external write).
  const savedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!game?.storedId || !game.pgn || analysis.status !== 'done' || analysis.restored || savedFor.current === game.key) return
    savedFor.current = game.key
    const evals = analysis.evals
    if (evals.some((e) => !e)) return
    saveAnalysis(game.storedId, buildSavedAnalysis(game.pgn, evals as NonNullable<(typeof evals)[number]>[], analysis.book, analysedDepth.current)).catch((err) =>
      console.error('[analysis] could not save analysis', err),
    )
  }, [game, analysis.status, analysis.restored, analysis.evals, analysis.book])

  function closeGame() {
    setParams({}, { replace: true })
    analysis.cancel()
    learn.stop()
    drill.stop()
    setVariationOf(null)
    setGame(null)
    line.load([])
  }

  /** Back to the game itself at position `ply`. */
  function toGame(ply: number) {
    if (!game) return
    line.stop()
    setVariationOf(null)
    line.load(game.moves, game.startFen, ply)
  }

  /** Shows the engine's best line instead of game move `i`, at `step` moves into it. */
  function showBestLine(i: number, step: number) {
    const ev = analysis.evals[i]
    if (!game || !ev) return
    const best = pvToMoves(game.fens[i], ev.pv)
    line.stop()
    line.load([...game.moves.slice(0, i), ...best], game.startFen, i + Math.min(step, best.length))
    setVariationOf(i)
  }

  function jumpTo(kind: MoveKind, side: Side) {
    if (!review) return
    const hits = review.moves.flatMap((m, i) => (m?.kind === kind && sideOfPly(i, startSide) === side ? [i] : []))
    const nextHit = hits.find((i) => i + 1 > line.ply) ?? hits[0]
    if (nextHit !== undefined) toGame(nextHit + 1)
  }

  // ----- learn mode -----
  function startLearning() {
    drill.stop()
    setOrientation(userSide === 'w' ? 'white' : 'black')
    learn.start()
  }
  function playLearnLine(watch: boolean) {
    const i = learn.moveIndex
    const ev = i !== undefined ? analysis.evals[i] : undefined
    if (i === undefined || !ev || !learn.fenBefore) return
    drill.start(learn.fenBefore, ev.pv.slice(0, 10), userSide, watch)
  }
  const stopLearning = () => (drill.stop(), learn.stop())
  const nextMistake = () => (drill.stop(), learn.next())

  // ----- board: drill > learn > explored line -----
  const boardFen = drill.active && drill.fen ? drill.fen : learn.active && learn.fen ? learn.fen : line.fen
  const chess = useMemo(() => new Chess(boardFen), [boardFen])
  const turn = turnColor(chess)
  const drillUserTurn = drill.active && !drill.watching && !drill.done && chess.turn() === userSide
  const canMove = drill.active ? drillUserTurn : !learn.active || learn.phase === 'find'
  const dests = useMemo(() => toDests(chess), [chess])

  const learnPrev = learn.moveIndex !== undefined && learn.moveIndex > 0 ? game?.plies[learn.moveIndex - 1] : undefined
  const lastMove: Key[] | undefined = drill.active
    ? drill.lastMove
    : learn.active
      ? (learn.tryMove ?? (learnPrev ? [learnPrev.from, learnPrev.to] : undefined))
      : line.current
        ? [line.current.from, line.current.to]
        : undefined

  // What to draw on the board, as a stable string key (avoids re-drawing on every engine update).
  const bad = moveReview && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(moveReview.kind)
  const nextInVariation = variationOf !== null && line.ply >= variationOf ? line.plies[line.ply]?.uci : undefined
  const shapesKey = (() => {
    if (drill.active) return drill.arrow ? `g:${drill.arrow}` : ''
    if (learn.active) {
      const best = learn.review?.bestUci
      if (learn.phase === 'revealed' && best) return `g:${best}`
      if (learn.hint && best) return `h:${best.slice(0, 2)}`
      return ''
    }
    const parts: string[] = []
    if (nextInVariation) parts.push(`g:${nextInVariation}`)
    else if (bad && moveReview.bestUci) {
      if (revealedAt === line.ply) parts.push(`g:${moveReview.bestUci}`)
    } else {
      const bestHere = storedEval?.best ?? lines[0]?.pv[0]
      if (bestHere) parts.push(`b:${bestHere}`)
    }
    if (moveReview && line.current) parts.push(`k:${moveReview.kind}@${line.current.to}`)
    return parts.join('|')
  })()
  const shapes = useMemo(
    () =>
      shapesKey
        .split('|')
        .filter((p) => p && !p.startsWith('h:'))
        .map((p): DrawShape => {
          const [t, v] = [p[0], p.slice(2)]
          if (t === 'k') {
            const [kind, square] = v.split('@') as [MoveKind, Key]
            return { orig: square, customSvg: { html: boardBadgeSvg(kind) } }
          }
          return arrowShape(v, t === 'g' ? 'green' : 'blue')
        }),
    [shapesKey],
  )
  const hintSquare = shapesKey.startsWith('h:') ? (shapesKey.slice(2) as Key) : undefined
  const wrong = drill.wrong
  const highlights = useMemo(() => {
    const m = new Map<Key, string>()
    if (hintSquare) m.set(hintSquare, 'hint')
    if (wrong) wrong.forEach((k) => m.set(k, 'wrong'))
    return m
  }, [hintSquare, wrong])

  function play(move: MoveInput) {
    if (drill.active) {
      if (!drill.attempt(move)) setRevision((r) => r + 1) // wrong: undo (the square flashes red)
      return
    }
    if (learn.active) {
      void learn.attempt(move)
      return
    }
    if (!line.play(move)) setRevision((r) => r + 1)
  }

  function onMove(from: Key, to: Key) {
    if (isPromotion(chess, from, to)) setPending({ from, to })
    else play({ from, to })
  }

  const evalScore = learn.active ? null : (storedEval?.score ?? lines[0]?.score ?? null)
  const kinds = useMemo(() => {
    if (!review) return undefined
    return line.plies.map((_, i) => (i < matchLen ? review.moves[i]?.kind : undefined))
  }, [review, line.plies, matchLen])
  const graphMarks = useMemo(() => [null, ...(review?.moves.map((m) => m?.kind) ?? [])], [review])
  const fullMove = Number(line.startFen.split(' ')[5]) || 1
  const learnKind = learn.moveIndex !== undefined ? review?.moves[learn.moveIndex]?.kind : undefined

  return (
    <div className="analysis-layout">
      <EvalBar score={evalScore} orientation={orientation} />
      <div className="board-frame">
        <Board
          fen={boardFen}
          orientation={orientation}
          turnColor={turn}
          dests={pending || !canMove ? NO_MOVES : dests}
          lastMove={lastMove}
          check={chess.inCheck()}
          arrows={shapes}
          highlights={highlights}
          revision={revision}
          onMove={onMove}
        />
        {pending && (
          <PromotionPicker
            color={turn}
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
        <section className="game">
          {learn.active && learn.phase && learn.progress && game ? (
            <LearnPanel
              phase={learn.phase}
              progress={learn.progress}
              playedSan={learn.moveIndex !== undefined ? game.plies[learn.moveIndex].san : ''}
              kind={learnKind}
              bestSan={learn.review?.bestSan}
              side={userSide}
              hintUsed={learn.hint}
              drill={{
                active: drill.active,
                watching: drill.watching,
                done: drill.done,
                userTurn: drillUserTurn,
                wrong: !!drill.wrong,
                progress: drill.progress,
              }}
              onHint={learn.showHint}
              onReveal={learn.reveal}
              onSkip={learn.skip}
              onRetry={learn.retry}
              onPlayLine={() => playLearnLine(false)}
              onWatchLine={() => playLearnLine(true)}
              onStopLine={drill.stop}
              onNext={nextMistake}
              onStop={stopLearning}
            />
          ) : game ? (
            <>
              <GameSummary
                headers={game.headers}
                status={analysis.status}
                progress={analysis.progress}
                review={review}
                book={analysis.book}
                userSide={userSide}
                onUserSide={setSideOverride}
                learnable={learn.available}
                onAnalyse={() => startAnalysis(game)}
                onCancel={analysis.cancel}
                onLearn={startLearning}
                onClose={closeGame}
                onJump={jumpTo}
              />
              <EvalGraph evals={analysis.evals} marks={graphMarks} current={onGame ? line.ply : -1} onSelect={toGame} />
            </>
          ) : (
            <div className="empty-game">
              <div>
                <h2>Analysis board</h2>
                <p className="muted small">
                  Play freely, import a PGN, or open one of <Link to="/games">your Chess.com games</Link>.
                </p>
                {openError && !game && (
                  <p className="error small" role="alert">
                    {openError}
                  </p>
                )}
              </div>
              <ImportPgnButton onImport={onImport} />
            </div>
          )}
        </section>

        {!learn.active && (
          <section className="engine">
            <header className="section-head">
              <button type="button" className="collapse-toggle" aria-expanded={engineOpen} onClick={() => setEngineOpen((o) => !o)}>
                <h2>Engine {engineOpen ? '▾' : '▸'}</h2>
              </button>
              <span className="muted">
                {analysis.status === 'running' ? 'Busy with full analysis…' : `Stockfish 19 · depth ${lines[0]?.depth ?? 0}/${LIVE_DEPTH}`}
              </span>
            </header>
            {!engineOpen ? null : engineError ? (
              <p className="error" role="alert">
                The engine couldn't start. Reload the page to try again.
              </p>
            ) : (
              <ol className="engine-lines" data-testid="engine-lines">
                {lines.slice(0, game ? 1 : 3).map((l) => (
                  <li key={l.multipv}>
                    <strong className={'mate' in l.score ? (l.score.mate > 0 ? 'pos' : 'neg') : l.score.cp >= 0 ? 'pos' : 'neg'}>
                      {formatScore(l.score)}
                    </strong>
                    <span>{pvToSan(line.fen, l.pv, 8).join(' ')}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        <section className="moves">
          <header className="section-head">
            <h2>Moves</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="Flip board"
              title="Flip board"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            >
              <IconFlip />
            </button>
          </header>
          {variationOf !== null && !learn.active && (
            <div className="variation-bar" role="status">
              <span>Viewing the best line</span>
              <button type="button" className="primary" onClick={() => toGame(variationOf + 1)}>
                Back to game
              </button>
            </div>
          )}
          <MoveList
            plies={line.plies}
            ply={line.ply}
            onSelect={(p) => (line.stop(), line.goTo(p))}
            kinds={kinds}
            startSide={line.startFen.split(' ')[1] === 'b' ? 'b' : 'w'}
            startMoveNumber={fullMove}
          />
          {moveReview && !learn.active && line.current && (
            <MoveCard
              san={line.current.san}
              review={moveReview}
              revealed={revealedAt === line.ply}
              onReveal={() => setRevealedAt((r) => (r === line.ply ? null : line.ply))}
              onPlayLine={(step) => showBestLine(line.ply - 1, step)}
            />
          )}
          {!learn.active && (
            <NavBar ply={line.ply} length={line.plies.length} playing={line.playing} onGo={(p) => (line.stop(), line.goTo(p))} onTogglePlay={line.togglePlay} />
          )}
        </section>
      </aside>
    </div>
  )
}
