/** Two-colour course bar: green = learned, blue = started but not learned yet. */
export function ProgressBar({ learned, inProgress, total }: { learned: number; inProgress: number; total: number }) {
  const pct = (n: number) => `${(n / Math.max(1, total)) * 100}%`
  return (
    <div className="course-progress">
      <div className="bar stacked" role="progressbar" aria-valuenow={learned} aria-valuemin={0} aria-valuemax={total} aria-label="Lines learned">
        <div className="learned" style={{ width: pct(learned) }} />
        <div className="in-progress" style={{ width: pct(inProgress) }} />
      </div>
      <span className="small progress-legend" data-testid="course-learned">
        <span className="dot learned" /> {learned} learned
        {inProgress > 0 && (
          <>
            {' · '}
            <span className="dot in-progress" /> {inProgress} in progress
          </>
        )}
        {` · ${total} lines`}
      </span>
    </div>
  )
}
