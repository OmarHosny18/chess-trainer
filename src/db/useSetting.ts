import { useCallback, useState } from 'react'

const PREFIX = 'chess-trainer:'

export function readSetting<T>(key: string, fallback: T, isValid: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw === null) return fallback
    const value: unknown = JSON.parse(raw)
    return isValid(value) ? value : fallback
  } catch (err) {
    console.warn('[settings] unreadable value, using default', { key, err })
    return fallback
  }
}

/**
 * A small persisted preference. localStorage (synchronous) rather than IndexedDB: no flash of
 * defaults on load and no lost write if the page closes right after a change.
 * `isValid` guards against stale or hand-edited stored values.
 */
export function useSetting<T>(key: string, fallback: T, isValid: (v: unknown) => v is T) {
  const [value, setValue] = useState<T>(() => readSetting(key, fallback, isValid))

  const update = useCallback(
    (v: T) => {
      setValue(v)
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(v))
      } catch (err) {
        console.error('[settings] could not save', { key, err })
      }
    },
    [key],
  )

  return [value, update] as const
}
