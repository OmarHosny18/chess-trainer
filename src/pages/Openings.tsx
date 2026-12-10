import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Board } from '../board/Board'
import { loadIndex, type CourseSummary } from '../openings/data'
import { ProgressBar } from '../openings/ProgressBar'
import { useCourseCounts } from '../openings/progress'

type SideFilter = 'all' | 'w' | 'b'

export function Openings() {
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [side, setSide] = useState<SideFilter>('all')
  const [query, setQuery] = useState('')
  const counts = useCourseCounts()

  useEffect(() => {
    loadIndex()
      .then(setCourses)
      .catch((err) => {
        console.error('[openings] index failed', err)
        setError("Couldn't load the opening courses.")
      })
  }, [])

  const q = query.trim().toLowerCase()
  const shown = (courses ?? []).filter((c) => (side === 'all' || c.side === side) && (!q || c.name.toLowerCase().includes(q)))

  return (
    <div className="openings-page">
      <header className="openings-head">
        <div>
          <h1>Opening courses</h1>
          <p className="muted">Lines from real club games (Lichess 1200–1800), checked by Stockfish.</p>
        </div>
        <div className="openings-filters">
          <div className="segmented" role="radiogroup" aria-label="Side">
            {(['all', 'w', 'b'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)}>
                {s === 'all' ? 'All' : s === 'w' ? 'White' : 'Black'}
              </button>
            ))}
          </div>
          <input type="search" placeholder="Search openings…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search openings" />
        </div>
      </header>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!courses && !error && <p className="muted">Loading…</p>}

      <div className="course-grid">
        {shown.map((c) => {
          const { learned: done = 0, inProgress = 0 } = counts[c.id] ?? {}
          return (
            <Link key={c.id} to={`/openings/${c.id}`} className="course-card" data-testid="course-card">
              <div className="mini-board" aria-hidden="true">
                <Board fen={c.previewFen} orientation={c.side === 'w' ? 'white' : 'black'} turnColor="white" />
              </div>
              <div className="course-info">
                <div className="course-title">
                  <h2>{c.name}</h2>
                  <span className={`side-badge ${c.side}`}>{c.side === 'w' ? 'White' : 'Black'}</span>
                </div>
                <p className="muted small">
                  {c.chapters} chapters · {c.lines} lines · {c.traps} traps
                </p>
                <ProgressBar learned={done} inProgress={inProgress} total={c.lines} />
                <span className="start-link">{done || inProgress ? 'Continue →' : 'Start learning →'}</span>
              </div>
            </Link>
          )
        })}
      </div>
      {courses && shown.length === 0 && <p className="muted">No courses match.</p>}
    </div>
  )
}
