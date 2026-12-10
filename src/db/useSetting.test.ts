import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSetting } from './useSetting'

const isString = (v: unknown): v is string => typeof v === 'string'
const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('readSetting', () => {
  it('returns the stored value when valid', () => {
    store.set('chess-trainer:pieceSet', '"merida"')
    expect(readSetting('pieceSet', 'cburnett', isString)).toBe('merida')
  })

  it('falls back when missing, the wrong type, or corrupt JSON', () => {
    expect(readSetting('pieceSet', 'cburnett', isString)).toBe('cburnett')
    store.set('chess-trainer:pieceSet', '42')
    expect(readSetting('pieceSet', 'cburnett', isString)).toBe('cburnett')
    store.set('chess-trainer:pieceSet', '{not json')
    expect(readSetting('pieceSet', 'cburnett', isString)).toBe('cburnett')
  })

  it('falls back when storage is unavailable (e.g. blocked site data)', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('SecurityError') } })
    expect(readSetting('pieceSet', 'cburnett', isString)).toBe('cburnett')
  })
})
