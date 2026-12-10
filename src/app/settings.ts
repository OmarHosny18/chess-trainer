import { createContext, use, useCallback } from 'react'
import { playSound, type SoundKind } from '../board/sound'
import { DEFAULT_BOARD, DEFAULT_PIECES } from '../board/themes'
import { useSetting } from '../db/useSetting'

const isString = (v: unknown): v is string => typeof v === 'string'
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isVolume = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1

/** Chess.com usernames: 3–25 letters, digits, '_' or '-'. Also guards the value before it goes into an API URL. */
export const isUsername = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{3,25}$/.test(v)

export const ANALYSIS_DEPTHS = { fast: 14, standard: 18 } as const
export type AnalysisDepth = keyof typeof ANALYSIS_DEPTHS
const isDepth = (v: unknown): v is AnalysisDepth => v === 'fast' || v === 'standard'

export function useSettingsState() {
  const [pieceSet, setPieceSet] = useSetting('pieceSet', DEFAULT_PIECES, isString)
  const [boardTheme, setBoardTheme] = useSetting('boardTheme', DEFAULT_BOARD, isString)
  const [soundOn, setSoundOn] = useSetting('soundOn', true, isBool)
  const [volume, setVolume] = useSetting('volume', 0.7, isVolume)
  const [username, setUsername] = useSetting('username', 'OmarH0sny', isUsername)
  const [analysisDepth, setAnalysisDepth] = useSetting<AnalysisDepth>('analysisDepth', 'standard', isDepth)
  return {
    pieceSet, setPieceSet, boardTheme, setBoardTheme, soundOn, setSoundOn, volume, setVolume,
    username, setUsername, analysisDepth, setAnalysisDepth,
  }
}

export type Settings = ReturnType<typeof useSettingsState>

export const SettingsContext = createContext<Settings | null>(null)

export function useSettings() {
  const s = use(SettingsContext)
  if (!s) throw new Error('useSettings must be used inside <SettingsProvider>')
  return s
}

/** Plays a sound respecting the user's sound settings. */
export function usePlaySound() {
  const { soundOn, volume } = useSettings()
  return useCallback((kind: SoundKind) => soundOn && playSound(kind, volume), [soundOn, volume])
}
