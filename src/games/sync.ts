import { archiveListUrl, isMonthComplete, parseArchiveList, parseGames, type ArchiveRef, type StoredGame } from './chesscom'

export class SyncError extends Error {
  readonly notFound: boolean
  constructor(message: string, notFound = false) {
    super(message)
    this.notFound = notFound
  }
}

export interface SyncDeps {
  fetchJson(url: string, signal: AbortSignal): Promise<unknown>
  /** True when this archive was fetched after its month had ended. */
  isArchiveDone(url: string): Promise<boolean>
  markArchive(url: string, complete: boolean): Promise<void>
  /** Saves games (keeping existing analyses); returns how many were new. */
  saveGames(games: StoredGame[]): Promise<number>
}

export interface SyncProgress {
  month: number
  months: number
  label: string
  newGames: number
}

/**
 * Fetches the player's archives one month at a time (chess.com asks for serial requests).
 * Finished months are fetched once; the current month is re-fetched every sync.
 */
export async function syncGames(
  username: string,
  deps: SyncDeps,
  opts: { signal: AbortSignal; onProgress?: (p: SyncProgress) => void; now?: Date },
): Promise<{ months: number; newGames: number }> {
  const archives = parseArchiveList(await deps.fetchJson(archiveListUrl(username), opts.signal), username)
  const todo: ArchiveRef[] = []
  for (const a of archives) if (!(await deps.isArchiveDone(a.url))) todo.push(a)

  let newGames = 0
  for (const [i, a] of todo.entries()) {
    if (opts.signal.aborted) break
    opts.onProgress?.({ month: i + 1, months: todo.length, label: `${a.year}-${String(a.month).padStart(2, '0')}`, newGames })
    const games = parseGames(await deps.fetchJson(a.url, opts.signal), username)
    newGames += await deps.saveGames(games)
    await deps.markArchive(a.url, isMonthComplete(a, opts.now))
  }
  return { months: todo.length, newGames }
}

/** fetch → JSON with friendly errors for the cases a user can act on. */
export async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, { signal })
  } catch (err) {
    if (signal.aborted) throw err
    throw new SyncError(navigator.onLine ? "Couldn't reach Chess.com. Check your internet connection." : "You're offline. Connect to the internet to sync your games.")
  }
  if (res.status === 404) throw new SyncError('No Chess.com player with that username.', true)
  if (res.status === 429) throw new SyncError('Chess.com is rate-limiting requests. Try again in a minute.')
  if (!res.ok) throw new SyncError(`Chess.com returned an error (HTTP ${res.status}). Try again later.`)
  return res.json()
}
