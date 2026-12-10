import { useRegisterSW } from 'virtual:pwa-register/react'
import { useOnline } from './pwa'

export function OfflineChip() {
  const online = useOnline()
  if (online) return null
  return (
    <span className="offline-chip" role="status" title="Sync and opening-book lookups need the internet; everything else works offline.">
      Offline
    </span>
  )
}

/** "Update available" bar: a new version only takes over when the user says so (never mid-drill). */
export function UpdateBar() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisterError: (err) => console.error('[pwa] service worker registration failed', err) })
  if (!needRefresh) return null
  return (
    <div className="update-bar" role="status" data-testid="update-bar">
      <span>A new version of Chess Trainer is available.</span>
      <button type="button" className="primary" onClick={() => void updateServiceWorker()}>
        Reload
      </button>
      <button type="button" className="link" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  )
}
