import { useRef, useState } from 'react'
import { IconClose } from '../app/icons'
import { MAX_PGN_BYTES, parsePgn, PgnError, type ParsedGame } from './pgn'

export function ImportPgnButton({ onImport }: { onImport: (game: ParsedGame) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit() {
    try {
      onImport(parsePgn(text))
      setText('')
      setError(null)
      dialog.current?.close()
    } catch (err) {
      if (!(err instanceof PgnError)) console.error('[import] unexpected PGN failure', err)
      setError(err instanceof PgnError ? err.message : "Couldn't read that PGN.")
    }
  }

  return (
    <>
      <button type="button" className="primary" onClick={() => dialog.current?.showModal()}>
        Import PGN
      </button>
      <dialog ref={dialog} className="modal" aria-labelledby="import-title" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <header>
          <h2 id="import-title">Import a game</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}>
            <IconClose />
          </button>
        </header>
        <form
          className="modal-body"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_PGN_BYTES}
            rows={12}
            spellCheck={false}
            placeholder={'[Event "Live Chess"]\n...\n\n1. e4 e5 2. Nf3 ...'}
            aria-label="PGN"
            aria-invalid={!!error}
          />
          {error && (
            <p className="error small" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="submit" className="primary">
              Import &amp; analyse
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
