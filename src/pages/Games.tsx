import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { isUsername, useSettings } from '../app/settings'
import { useSetting } from '../db/useSetting'
import { analysisQueue, useAnalysisQueue } from '../games/analysisQueue'
import { formatTimeControl, type Outcome, type StoredGame, type TimeClass } from '../games/chesscom'
import { dbSyncDeps, useGames } from '../games/store'
import { SyncError, syncGames, type SyncProgress } from '../games/sync'
import { timeAgo, useNow } from '../lib/time'

const PAGE = 50
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const CLASSES: TimeClass[] = ['rapid', 'blitz', 'bullet', 'daily']
const RESULT_LABEL: Record<Outcome, string> = { win: 'W', loss: 'L', draw: 'D' }

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export function Games() {
  const { username, setUsername } = useSettings()
  const [nameDraft, setNameDraft] = useState('')
  const games = useGames()
  const queue = useAnalysisQueue()
  const now = useNow()
  const [lastSync, setLastSync] = useSetting('lastSync', 0, isNumber)
  const [syncing, setSyncing] = useState<SyncProgress | 'starting' | null>(null)
  const [message, setMessage] = useState<{ tone: 'error' | 'good'; text: string } | null>(null)
  const [timeClass, setTimeClass] = useState<TimeClass | 'all'>('rapid')
  const [result, setResult] = useState<Outcome | 'all'>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const ctrl = useRef<AbortController | null>(null)

  useEffect(() => () => ctrl.current?.abort(), [])

  async function sync(name = username) {
    if (!isUsername(name)) return
    ctrl.current?.abort()
    const c = (ctrl.current = new AbortController())
    setSyncing('starting')
    setMessage(null)
    try {
      const r = await syncGames(name, dbSyncDeps, { signal: c.signal, onProgress: setSyncing })
      setLastSync(Date.now())
      setMessage({ tone: 'good', text: r.newGames ? `${r.newGames} new game${r.newGames === 1 ? '' : 's'} imported.` : 'Already up to date.' })
    } catch (err) {
      if (c.signal.aborted) return
      if (!(err instanceof SyncError)) console.error('[games] sync failed', err)
      // unknown player: ask for the name again, keeping the typo to fix
      else if (err.notFound) {
        setNameDraft(name)
        setUsername('')
      }
      setMessage({ tone: 'error', text: err instanceof Error && err instanceof SyncError ? err.message : 'Sync failed. Try again.' })
    } finally {
      if (!c.signal.aborted) setSyncing(null)
    }
  }

  const all = games ?? []
  const unanalysed = all.filter((g) => !g.analysis)
  const presentClasses = CLASSES.filter((c) => all.some((g) => g.timeClass === c))
  const q = query.trim().toLowerCase()
  const shown = all.filter(
    (g) =>
      (timeClass === 'all' || g.timeClass === timeClass) &&
      (result === 'all' || g.outcome === result) &&
      (!q || opponent(g).name.toLowerCase().includes(q) || (g.opening ?? '').toLowerCase().includes(q)),
  )
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const current = Math.min(page, pages - 1)
  const rows = shown.slice(current * PAGE, (current + 1) * PAGE)

  return (
    <div className="games-page">
      <header className="openings-head">
        <div>
          <h1>Your games</h1>
          <p className="muted">
            {isUsername(username) ? (
              <>
                Chess.com · <strong>{username}</strong>
                {!syncing && (
                  <>
                    {' '}
                    <button type="button" className="link" onClick={() => (setNameDraft(username), setUsername(''), setMessage(null))}>
                      Change
                    </button>
                  </>
                )}
                {lastSync > 0 && ` · last synced ${timeAgo(new Date(lastSync), now)}`}
              </>
            ) : (
              'Enter your Chess.com username to import your games.'
            )}
          </p>
        </div>
        {isUsername(username) ? (
          <div className="games-actions">
            <button type="button" className="primary" onClick={() => sync()} disabled={!!syncing} data-testid="sync">
              {syncing ? (syncing === 'starting' ? 'Connecting…' : `Fetching ${syncing.label} (${syncing.month}/${syncing.months})…`) : '⟳ Sync from Chess.com'}
            </button>
          </div>
        ) : (
          <form
            className="games-actions"
            onSubmit={(e) => {
              e.preventDefault()
              const name = nameDraft.trim()
              if (!isUsername(name)) return
              setUsername(name)
              void sync(name)
            }}
          >
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Chess.com username"
              aria-label="Chess.com username"
              maxLength={25}
              spellCheck={false}
              autoComplete="off"
              autoFocus
            />
            <button type="submit" className="primary" disabled={!isUsername(nameDraft.trim())} data-testid="save-username">
              Save &amp; sync
            </button>
          </form>
        )}
      </header>

      {message && (
        <p className={`notice ${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'} data-testid="sync-message">
          {message.text}
        </p>
      )}

      {all.length > 0 && (
        <section className="queue-bar" data-testid="queue-bar">
          {queue.status === 'idle' ? (
            unanalysed.length ? (
              <>
                <span>
                  <strong>{unanalysed.length}</strong> game{unanalysed.length === 1 ? '' : 's'} not analysed yet · about {Math.ceil((unanalysed.length * 10) / 60)} min at Fast depth
                </span>
                <button type="button" className="primary" onClick={() => analysisQueue.enqueue(unanalysed.map((g) => g.id))}>
                  Analyse all ({unanalysed.length})
                </button>
              </>
            ) : (
              <span className="good-text">✔ All {all.length} games analysed</span>
            )
          ) : (
            <>
              <span>
                {queue.status === 'paused' ? 'Paused' : 'Analysing'} game {Math.min(queue.done + 1, queue.total)} of {queue.total}
                {queue.failed > 0 && ` · ${queue.failed} failed`}
              </span>
              <div className="bar" role="progressbar" aria-label="Analysis progress" aria-valuenow={queue.done} aria-valuemax={queue.total}>
                <div style={{ width: `${((queue.done + (queue.current?.progress ?? 0)) / Math.max(1, queue.total)) * 100}%` }} />
              </div>
              {queue.status === 'running' ? (
                <button type="button" onClick={analysisQueue.pause}>
                  ❚❚ Pause
                </button>
              ) : (
                <button type="button" className="primary" onClick={analysisQueue.resume}>
                  ▶ Resume
                </button>
              )}
              <button type="button" className="link" onClick={analysisQueue.clear}>
                Stop
              </button>
            </>
          )}
        </section>
      )}

      {games && all.length === 0 && (
        <div className="empty-state">
          <h2>No games yet</h2>
          <p className="muted">Sync to import your Chess.com games. Only public game archives are read.</p>
        </div>
      )}

      {all.length > 0 && (
        <>
          <div className="openings-filters games-filters">
            <div className="segmented" role="radiogroup" aria-label="Time class">
              {(['all', ...presentClasses] as const).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={timeClass === c} onClick={() => (setTimeClass(c), setPage(0))}>
                  {c === 'all' ? 'All' : c[0].toUpperCase() + c.slice(1)}
                </button>
              ))}
            </div>
            <div className="segmented" role="radiogroup" aria-label="Result">
              {(['all', 'win', 'loss', 'draw'] as const).map((r) => (
                <button key={r} type="button" role="radio" aria-checked={result === r} onClick={() => (setResult(r), setPage(0))}>
                  {r === 'all' ? 'All results' : r === 'win' ? 'Wins' : r === 'loss' ? 'Losses' : 'Draws'}
                </button>
              ))}
            </div>
            <input
              type="search"
              placeholder="Opponent or opening…"
              value={query}
              onChange={(e) => (setQuery(e.target.value), setPage(0))}
              aria-label="Search games"
            />
          </div>

          <table className="games-table" data-testid="games-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Opponent</th>
                <th>Result</th>
                <th>Time</th>
                <th>Opening</th>
                <th>Your accuracy</th>
                <th>Your errors</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => {
                const opp = opponent(g)
                const mine = g.analysis?.counts[g.userSide]
                return (
                  <tr key={g.id} data-testid="game-row">
                    <td className="muted">{fmtDate(g.endTime)}</td>
                    <td>
                      <span className={`side-dot ${g.userSide === 'w' ? 'b' : 'w'}`} title={g.userSide === 'w' ? 'Opponent had Black' : 'Opponent had White'} />
                      {opp.name} <span className="muted">({opp.rating})</span>
                    </td>
                    <td>
                      <span className={`result-chip ${g.outcome}`}>{RESULT_LABEL[g.outcome]}</span>
                    </td>
                    <td className="muted">{formatTimeControl(g.timeControl)}</td>
                    <td className="opening-cell" title={g.opening ?? ''}>
                      {g.opening ?? '—'}
                    </td>
                    <td>{g.analysis?.accuracy ? `${g.analysis.accuracy[g.userSide].toFixed(1)}%` : queue.current?.id === g.id ? 'Analysing…' : '—'}</td>
                    <td className="errors">
                      {mine ? (
                        <>
                          <span className="err blunder" title="Blunders">
                            {mine.blunder}??
                          </span>
                          <span className="err mistake" title="Mistakes">
                            {mine.mistake}?
                          </span>
                          <span className="err inaccuracy" title="Inaccuracies">
                            {mine.inaccuracy}?!
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <Link className="button small primary" to={`/analysis?game=${encodeURIComponent(g.id)}`}>
                        Review
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {shown.length === 0 && <p className="muted">No games match these filters.</p>}
          {pages > 1 && (
            <div className="pager">
              <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
                ← Newer
              </button>
              <span className="muted small">
                Page {current + 1} of {pages} · {shown.length} games
              </span>
              <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                Older →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

const opponent = (g: StoredGame) => (g.userSide === 'w' ? g.black : g.white)
