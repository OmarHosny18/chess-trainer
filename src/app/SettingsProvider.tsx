import type { ReactNode } from 'react'
import { SettingsContext, useSettingsState } from './settings'

/** App-wide look & sound settings, persisted in IndexedDB. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  return <SettingsContext value={useSettingsState()}>{children}</SettingsContext>
}
