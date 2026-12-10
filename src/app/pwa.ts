import { useSyncExternalStore } from 'react'

// ---- online / offline ----
const subscribeOnline = (cb: () => void) => {
  addEventListener('online', cb)
  addEventListener('offline', cb)
  return () => {
    removeEventListener('online', cb)
    removeEventListener('offline', cb)
  }
}
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine)

// ---- install prompt (Chromium's beforeinstallprompt; not in lib.dom) ----
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
let deferred: InstallPromptEvent | null = null
const installListeners = new Set<() => void>()
const notify = () => installListeners.forEach((l) => l())
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // show our own button instead of the browser's mini-infobar
  deferred = e as InstallPromptEvent
  notify()
})
addEventListener('appinstalled', () => {
  deferred = null
  notify()
})
const subscribeInstall = (cb: () => void) => {
  installListeners.add(cb)
  return () => installListeners.delete(cb)
}

/** Install button state: null when the browser can't offer installation (already installed, unsupported…). */
export function useInstall() {
  const available = useSyncExternalStore(subscribeInstall, () => deferred !== null)
  if (!available) return null
  return async () => {
    const e = deferred
    if (!e) return
    await e.prompt()
    await e.userChoice
    deferred = null
    notify()
  }
}
