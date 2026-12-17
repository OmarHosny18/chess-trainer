import { useRef, useState } from 'react'
import { Board } from '../board/Board'
import { BOARD_THEMES, PIECE_SETS, findPieceSet } from '../board/themes'
import { IconClose, IconGear } from './icons'
import { useInstall } from './pwa'
import { ANALYSIS_DEPTHS, isUsername, usePlaySound, useSettings, type AnalysisDepth } from './settings'

const PREVIEW_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'

/** Gear button + native <dialog> (gives Esc-to-close, focus handling and a backdrop for free). */
export function SettingsButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const s = useSettings()
  const play = usePlaySound()
  const install = useInstall()
  const set = findPieceSet(s.pieceSet)
  const [nameDraft, setNameDraft] = useState(s.username)
  const nameValid = isUsername(nameDraft)

  return (
    <>
      <button type="button" className="icon-btn" aria-label="Settings" onClick={() => dialog.current?.showModal()}>
        <IconGear />
      </button>
      <dialog
        ref={dialog}
        className="settings"
        aria-labelledby="settings-title"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
      >
        <header>
          <h2 id="settings-title">Settings</h2>
          <button type="button" className="icon-btn" aria-label="Close settings" onClick={() => dialog.current?.close()}>
            <IconClose />
          </button>
        </header>

        <div className="settings-body">
          <div className="settings-preview">
            <Board fen={PREVIEW_FEN} orientation="white" turnColor="white" />
          </div>

          <div className="settings-fields">
            <h3>Board</h3>
            <div className="swatches" role="radiogroup" aria-label="Board theme">
              {BOARD_THEMES.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={s.boardTheme === b.id}
                  aria-label={b.name}
                  title={b.name}
                  className="swatch"
                  style={{ background: `linear-gradient(135deg, ${b.light} 50%, ${b.dark} 50%)` }}
                  onClick={() => s.setBoardTheme(b.id)}
                />
              ))}
            </div>

            <h3>Pieces</h3>
            <select value={s.pieceSet} onChange={(e) => s.setPieceSet(e.target.value)} aria-label="Piece set" data-testid="piece-set">
              {PIECE_SETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <p className="muted small">
              {set.name} by {set.author} · {set.license}
            </p>

            <h3>Chess.com account</h3>
            <input
              type="text"
              value={nameDraft}
              maxLength={25}
              spellCheck={false}
              autoComplete="off"
              aria-label="Chess.com username"
              aria-invalid={!nameValid}
              onChange={(e) => {
                setNameDraft(e.target.value)
                if (isUsername(e.target.value)) s.setUsername(e.target.value)
              }}
            />
            <p className={`small ${nameValid || !nameDraft ? 'muted' : 'error'}`}>
              {nameValid || !nameDraft ? 'Used to import your games and know which side you played.' : '3–25 letters, numbers, _ or -'}
            </p>

            <h3>Game analysis</h3>
            <select value={s.analysisDepth} onChange={(e) => s.setAnalysisDepth(e.target.value as AnalysisDepth)} aria-label="Analysis depth">
              <option value="fast">Fast · depth {ANALYSIS_DEPTHS.fast} (~10 s per game)</option>
              <option value="standard">Standard · depth {ANALYSIS_DEPTHS.standard} (~1 min per game)</option>
            </select>

            {install && (
              <>
                <h3>App</h3>
                <button type="button" className="primary" onClick={() => void install()}>
                  Install Chess Trainer as an app
                </button>
              </>
            )}

            <h3>Sound</h3>
            <label className="row">
              <input type="checkbox" checked={s.soundOn} onChange={(e) => s.setSoundOn(e.target.checked)} />
              Move sounds
            </label>
            <label className="row">
              Volume
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.volume}
                disabled={!s.soundOn}
                onChange={(e) => s.setVolume(Number(e.target.value))}
                onPointerUp={() => play('move')}
                aria-label="Volume"
              />
            </label>
          </div>
        </div>
      </dialog>
    </>
  )
}
