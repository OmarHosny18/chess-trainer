import { Link, Navigate, useSearchParams } from 'react-router'
import { useSettings } from '../app/settings'
import { useSetting } from '../db/useSetting'
import { useNow } from '../lib/time'
import { isDue, useAllProgress } from '../openings/progress'
import { START_RATING } from '../puzzles/rating'
import { DAILY, streak, todayOf, useActivity } from '../training/activity'
import { useTrainingData } from '../training/mistakes'
import { isTrainableMistake } from '../training/positions'

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

interface PlanItem {
  id: string
  label: string
  detail: string
  done: boolean
  to: string
  disabled?: string
}

export function Home() {
  const [params] = useSearchParams()
  const { username } = useSettings()
  const activity = useActivity()
  const progress = useAllProgress()
  const training = useTrainingData()
  const [rating] = useSetting('puzzleRating', START_RATING, isNumber)
  const now = useNow()

  // old links (/?game=…) moved to /analysis
  const game = params.get('game')
  if (game) return <Navigate to={`/analysis?game=${encodeURIComponent(game)}`} replace />

  const today = todayOf(activity, now)
  const days = streak(activity ?? [], now)
  const games = training.games ?? []
  const unanalysed = games.filter((g) => !g.analysis).length
  const openingsDue = progress?.filter((p) => isDue(p, now)).length ?? 0
  const linesLearned = progress?.filter((p) => p.kind === 'line' && p.learned).length ?? 0
  const mistakesDue = (training.moves ?? []).filter((m) => isTrainableMistake(m) && (training.records?.get(m.id)?.due ?? Infinity) <= now.getTime()).length
  const noAnalysis = training.analysed === 0 ? 'Analyse your games first' : undefined

  const plan: PlanItem[] = [
    {
      id: 'openings',
      label: 'Opening reviews',
      detail: openingsDue ? `${openingsDue} due` : today.openings ? `${today.openings} done today` : 'Nothing due',
      done: openingsDue === 0,
      to: '/openings',
    },
    {
      id: 'mistakes',
      label: 'Your mistakes',
      detail: `${Math.min(today.mistakes, DAILY.mistakes)}/${DAILY.mistakes}${mistakesDue ? ` · ${mistakesDue} due` : ''}`,
      done: today.mistakes >= DAILY.mistakes,
      to: '/mistakes',
      disabled: noAnalysis,
    },
    {
      id: 'blunder',
      label: 'Blunder check',
      detail: `${Math.min(today.blunderRounds, DAILY.blunderRounds)}/${DAILY.blunderRounds} round`,
      done: today.blunderRounds >= DAILY.blunderRounds,
      to: '/blunder-check',
      disabled: noAnalysis,
    },
    {
      id: 'puzzles',
      label: 'Rated puzzles',
      detail: `${Math.min(today.ratedPuzzles, DAILY.ratedPuzzles)}/${DAILY.ratedPuzzles}`,
      done: today.ratedPuzzles >= DAILY.ratedPuzzles,
      to: '/puzzles',
    },
  ]
  const doneCount = plan.filter((p) => p.done && !p.disabled).length

  const cards = [
    { to: '/analysis', title: 'Analysis', text: 'Review a game or explore positions with Stockfish.' },
    { to: '/games', title: 'Games', text: games.length ? `${games.length} games · ${unanalysed} not analysed` : 'Import your Chess.com games.' },
    { to: '/openings', title: 'Openings', text: `${linesLearned} lines learned${openingsDue ? ` · ${openingsDue} due` : ''}` },
    { to: '/puzzles', title: 'Puzzles', text: `Puzzle rating ${rating}` },
    { to: '/mistakes', title: 'My mistakes', text: training.analysed ? `${mistakesDue} due · opening habits` : 'From your analysed games.' },
    { to: '/blunder-check', title: 'Blunder check', text: 'Is this move safe? Spot the punishment.' },
  ]

  return (
    <div className="home-page">
      <header className="home-head">
        <div>
          <h1>{username ? `Welcome back, ${username}` : 'Welcome'}</h1>
          <p className="muted">Goal: 950 → 1200. A little every day beats a lot once a week.</p>
        </div>
        <div className="streak" data-testid="streak" title="Days in a row with any training">
          <strong>{days}</strong>
          <span>day streak 🔥</span>
        </div>
      </header>

      {games.length === 0 && training.games && (
        <p className="notice good" data-testid="nudge">
          Start by importing your games: <Link to="/games">Sync from Chess.com</Link> — personal training is built from them.
        </p>
      )}
      {games.length > 0 && unanalysed > 0 && (
        <p className="notice good" data-testid="nudge">
          {unanalysed} game{unanalysed === 1 ? '' : 's'} not analysed yet. <Link to="/games">Analyse them</Link> to train on your own mistakes.
        </p>
      )}

      <section className="today" aria-label="Today's plan">
        <h2>
          Today's plan <span className="muted small">{doneCount}/{plan.length} done</span>
        </h2>
        <ol className="plan" data-testid="plan">
          {plan.map((p) => (
            <li key={p.id} className={`plan-item ${p.done && !p.disabled ? 'done' : ''}`} data-testid={`plan-${p.id}`}>
              <span className="check" aria-hidden="true">
                {p.done && !p.disabled ? '✓' : ''}
              </span>
              <div className="plan-text">
                <strong>{p.label}</strong>
                <span className="muted small">{p.disabled ?? p.detail}</span>
              </div>
              {p.disabled ? (
                <Link className="button small" to="/games">
                  Games
                </Link>
              ) : (
                <Link className={`button small ${p.done ? '' : 'primary'}`} to={p.to}>
                  {p.done ? 'More' : 'Start'}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="home-cards" aria-label="Sections">
        {cards.map((c) => (
          <Link key={c.to} to={c.to} className="home-card">
            <h3>{c.title}</h3>
            <p className="muted small">{c.text}</p>
          </Link>
        ))}
      </section>
    </div>
  )
}
