# Architecture — how everything works

> Companion to `docs/PROGRESS.md` (status/next). Keep this in sync when a design changes.
> Last updated: 2026-12-10 (session 2, Phases 4–5)

## 1. Stack & layout
- **Vite 8 + React 19 + TypeScript 7** (strict), **React Router 8** (`createBrowserRouter`, lazy routes), **oxlint**, **Vitest 5** (unit), **Playwright 1.65** (e2e against `vite build && vite preview` on port 4174).
- Chess: **chess.js 1.4** (rules/PGN), **@lichess-org/chessground 10.5** (board UI, GPL), **stockfish 19** npm (WASM; lite single-threaded build copied to `public/engine/` by `scripts/copy-engine.mjs` on `postinstall`).
- Storage: **localStorage** for small settings, **Dexie 4 / IndexedDB** for training progress. Spaced repetition: **ts-fsrs 6**.
- Routes (`src/app/routes.tsx`, each page its own lazy chunk): `/` Analysis (`?game=<uuid>` opens a synced game) · `/games` Chess.com games · `/puzzles` (`?mode=rated|theme|review|woodpecker`) · `/openings` grid · `/openings/:courseId` course · `/openings/:courseId/train?mode=…&item=…` trainer.
- Layout (`src/app/Layout.tsx`): top bar (brand, nav, ⚙ settings) + `<Outlet/>`, wrapped in `SettingsProvider`.

```
src/
  app/       Layout, routes, settings (context + localStorage), SettingsDialog, icons
  board/     Board (chessground wrapper), themes, board.css, EvalBar, MoveList, NavBar, PromotionPicker, sound, useLine
  engine/    stockfish.ts (worker wrapper), uci.ts (parsing/score math), useEngine.ts (live lines hook)
  analysis/  judge, review (kinds), moveIcons, MoveIcon, pgn, analyzeGame, useGameAnalysis, book,
             useLearn, LearnPanel, GameSummary, MoveCard, EvalGraph, ImportPgnDialog
  trainer/   drill.ts (pure playable-line rules), useDrill.ts (timers/sounds/flash)
  openings/  data.ts (types, loader, trap↔line linking), progress.ts (Dexie + FSRS + stats), ProgressBar
  games/     chesscom.ts (API parsing/validation), sync.ts (month sync), store.ts (Dexie, saved analyses), analysisQueue.ts (background)
  puzzles/   data.ts (index/bands/rows), rating.ts (Elo), store.ts (attempts + review cards), woodpecker.ts
  lib/       chess.ts (dests, promotion, pv→SAN/moves), line.ts (replay/branching), time.ts (relTime, timeAgo, useNow), srs.ts (FSRS: ratingFor, nextCard)
  db/        db.ts (Dexie schema), useSetting.ts (localStorage setting hook)
  pages/     Analysis, Games, Puzzles, Openings, Course, OpeningTrainer
scripts/     build-openings.ts, openings/{courses,tree,sources,sf-worker}.ts, build-puzzles.ts, puzzles/lib.ts, copy-engine.mjs
public/      engine/ (copied), pieces/<set>/{w,b}{K,Q,R,B,N,P}.svg, sounds/*.mp3, openings/*.json, puzzles/{index,b500…b1900}.json
e2e/         helpers.ts (fixture fails a test on any console error; orientation-aware clicks), board/analysis/openings specs
```

## 2. Board layer (`src/board`)
- `Board.tsx`: creates chessground in a **layout effect** (must run before the config effect). Props → `api.set()` in a layout effect (position, orientation, dests, lastMove, check, highlights, `revision`). Arrows/badges go through a separate effect calling `api.setAutoShapes()` — a full `set()` while the engine streams would deselect a piece the user is holding. `revision` bump = force re-sync (snap back an illegal/cancelled move). `onMove` via `useEffectEvent`.
- Theme: CSS variables from `themeVars()` (`--sq-light/--sq-dark` + `--wK…--bP` piece URLs); board squares drawn with a `repeating-conic-gradient`. Custom square classes: `.wrong` (red flash), `.hint` (green frame).
- `useLine()`: a navigable move line `{startFen, moves, ply}` with `play` (validates; replaying the existing next move keeps the line, a different move truncates = branch), `load(moves, fen, at)`, `goTo`, autoplay (900 ms), keyboard (←/→/Home/End/Space; off when typing, a `<dialog>` is open, or `keys:false`), move sounds.
- `MoveList`: two columns, handles Black-to-move starts, icons for significant move kinds, scrolls **only itself** (manual scrollTop; `scrollIntoView` scrolled the whole panel).
- Sounds (`sound.ts`): Lichess standard Move/Capture/Error mp3 (AGPL); `usePlaySound()` respects settings; autoplay-policy rejections ignored, others warned.

## 3. Engine (`src/engine`)
- `Engine` class (Web Worker on `/engine/stockfish.js`): UCI handshake, **one search at a time**; a new `analyze()` cancels the running search and its late output is never delivered (job `cancelled` flag); FEN validated with chess.js `validateFen` before being put into a UCI string (no command injection). Resolves best move or `null` (cancelled / no legal move).
- `getEngine()` = shared live-analysis engine (lazy). Full-game analysis creates **its own** `Engine` so the two never fight.
- `uci.ts`: `parseInfo` (ignores bound-only scores), `toWhitePov`, `winningChances` (Lichess frontend formula: `2/(1+e^(-0.00368208·cp))−1`, cp clamped ±1000, mate → `(21−min(10,|m|))·100`), `formatScore`.
- `useEngineLines(fen|null, depth, multiPv)`: lines tagged with their FEN (no stale lines); `null` pauses it (used while full analysis or Learn runs).

## 4. Game analysis (`src/analysis`)
- **PGN** (`pgn.ts`): ≤200 KB, first game only, chess.js `loadPgn`, returns `{headers, startFen, moves}`; `PgnError` with friendly text.
- **Full analysis** (`analyzeGame.ts`, `useGameAnalysis.ts`): positions evaluated sequentially at depth 14/18 with **MultiPV 2** (`PositionEval {score (White POV), depth, best, pv, second?, terminal?}`); checkmate/stalemate scored without the engine (checkmate encoded as `{mate:±1}` for the winner). Results keyed by game key; AbortController cancel. **Book** (`book.ts`): walks the game in the Lichess **masters** explorer (no auth, CORS open), a move is book if masters played it ≥5 times (matched by SAN — explorer writes castling e1h1); collects the deepest opening name.
- **Judgements** (`judge.ts`) — ported 1:1 from lila `modules/tree/src/main/Advice.scala`: win-chance drop for the mover ≥0.3 blunder, ≥0.2 mistake, ≥0.1 inaccuracy (raw cp, no ceiling); mate rules (MateCreated / MateLost with −700/−999 and 700/999 cut-offs). **Accuracy** from `AccuracyPercent.scala`: per-move `103.1668·e^(−0.04354·winDiff) − 3.1669 + 1`, game accuracy = mean of volatility-weighted mean and harmonic mean (window = clamp((n−1)/10, 2, 8), weights = clamp(stddev, 0.5, 12)). Unit tests replay lila's AccuracyPercentTest vectors.
- **Move kinds** (`review.ts`, order of precedence): `book` (ply < book plies) → `miss` (mistake/blunder right after the opponent's mistake/blunder) → Lichess judgement → if played = engine best: `great` (non-capture AND 2nd-best loses ≥0.2 win chance) else `best` → loss < 0.04 `excellent` → else `good`. Also per move: `bestUci/bestSan/bestLine` (PV of the position before), `learnable` (lila `evalSwings`: |povDiff| > 0.1 or a lost mate ≤3).
- **Icons** (`moveIcons.ts`): static SVG markup per kind; board badge via chessground `customSvg` (origin = square top-left, 100 units = 1 square; badge at top-right).
- **Analysis page** (`pages/Analysis.tsx`): board source priority = drill (playable line) > learn exercise > explored line. Game vs explored line: `matchLen` = common prefix; review data only applies within it. Best-line view = `line.load(gameMoves[0..i] + pv)` with a "Back to game" bar. Shapes are built from a stable string key to avoid redraw churn.
- **Learn from mistakes** (`useLearn.ts`, `LearnPanel.tsx`): queue = user's `learnable` moves; phases `find → checking → solved|fail|played`, `revealed`, `done`; acceptance = engine best, mate, or lila retrospect rule `povDiff(newEval, evalBefore) > −0.04` (try evaluated at depth 14 on the shared engine); outcomes per mistake (solved/revealed/skipped) drive the dots. After solving: `useDrill` plays the engine PV (user's side) or watches it.

## 5. Playable-line trainer (`src/trainer`) — shared by Learn-from-mistakes and openings
- `drill.ts` (pure, unit-tested): `DrillState {startFen, line(uci[]), index, side, strikes, mistakes, acceptMate?}`; with `acceptMate` (puzzles) any legal checkmating move completes the line (the line is rewritten to end with it); `tryMove` (exact UCI match; unspecified promotion accepted) → correct/wrong/complete; wrong adds a strike + mistake; `showsArrow` after **2 strikes**; `autoReply` for the other side.
- `useDrill(init?)`: timers (opponent reply 450 ms, watch mode 900 ms/move), sounds, wrong-move red flash (600 ms), exposes `fen, lastMove, arrow, next, progress {index,total,mistakes}, done, watching`.

## 6. Opening trainer
### 6.1 Data build (`scripts/`, run with `npm run build:openings`)
- `courses.ts`: the only hand-written part — course ids/names/sides and **chapter root moves** (+ `exclude` replies covered by another chapter). `LINES_PER_COURSE = 24` (split evenly per chapter), `PLIES_PAST_ROOT = 12`.
- `tree.ts` `buildTree(rootPath, side, sources, opts)` — best-first expansion by reach probability:
  - user node: candidates = top 4 explorer moves with ≥5% share; evaluate each (parallel); pick the **most-played** whose loss vs the position eval ≤ **30 cp**; else the engine's best. Popular user candidates losing ≥0.3 win chance → **avoid** traps (with `safe` = chosen move).
  - opponent node: replies with ≥**10%** share and ≥**2000** games, max **3**; root exclusions; popular replies (≥2% share, top 8) losing ≥0.3 win chance → **punish** traps (line = engine PV after the mistake, 6 plies).
  - line budget: if expanding would exceed `maxLines`, follow only the top reply (or close). Lines are trimmed to end on the user's move; duplicates removed; traps deduped, top 6 by games×drop.
- `sources.ts`: Lichess **club explorer** (`/lichess?variant=standard&speeds=blitz,rapid,classical&ratings=1200,1400,1600,1800`, Bearer `LICHESS_TOKEN`, 150 ms gap, 429 → wait 60 s, responses cached by URL hash in `scripts/.cache/explorer/`), explorer UCIs recomputed from SAN; **Stockfish pool** = 6 Node worker threads (`sf-worker.ts`, full NNUE "single" build, depth **18**, Hash 64, eval cache `scripts/.cache/evals-d18.json`); Lichess **opening names** TSV (EPD → "ECO · name").
- `build-openings.ts`: per course writes `public/openings/<id>.json`, then `index.json`. `--only=a,b` builds a subset (index then lists only those). Captures `fetch` before Stockfish loads (stockfish.js nulls it).
- **Course JSON**: `{id, name, side, chapters[{id,name,root,lichessName}], lines[{id(sha1·8), chapter, name, moves(uci from start), sans, notes[[ply,"ECO · name"]], games}], traps[{id, chapter, kind:'punish'|'avoid', name, path, bad, safe, line, sans, drop, games}], source{explorer, engine, names, built}}`. `index.json`: `[{id,name,side,chapters,lines,traps,previewFen}]`.
- Validated by `src/openings/data.test.ts` (legal moves, SAN matches, 10–30 lines/course, lines start with chapter root and end on the user's move, traps well-formed with drop ≥0.3).

### 6.2 App
- `data.ts`: `loadIndex`, `loadCourse(id)` (id must match `/^[a-z0-9-]{1,40}$/` before fetch), in-memory promise cache; `trapsOfLine` (trap path is a strict prefix of the line), `unlinkedTraps`.
- `progress.ts` (Dexie table `progress`, key `${course}:${item}`, index `course`): `{course, item, kind:'line'|'trap', seen, learned, card?(FSRS), lastMistakes?, updated}`.
  - `markSeen` after Learn; `recordRun(mistakes, hints)` after Practice/Drill/Review/Trap: FSRS rating **Again** if any mistake, **Hard** if hints, else **Good**; `learned ||= (mistakes==0 && hints==0)`.
  - `statusOf`: new → learning (seen or has card) → learned → due (card.due ≤ now). `courseStats` (learned, inProgress, due, practised, nextDue). Live hooks via Dexie `liveQuery`: `useCourseProgress(course)`, `useCourseCounts()`.
- `pages/OpeningTrainer.tsx`: `OpeningTrainerPage` keys the trainer by query string (fresh state per mode/item) → loads course + live progress → `Session` freezes the queue once (`drill` = due items sorted by due date; `review` = all items with a card; else the requested item) → `Exercise` (keyed per item) builds the exercise **from move 1** (lines: full moves; avoid trap: path + safe; punish trap: path + bad + PV, trimmed to end on the user's move) and saves the result once when finished.
- `pages/Course.tsx`, `pages/Openings.tsx`: see PROGRESS §3.3 for the UI.

## 7. Chess.com games (Phase 4)
- **API** (`src/games/chesscom.ts`): `GET https://api.chess.com/pub/player/{user}/games/archives` → `{archives: url[]}`; each `…/games/YYYY/MM` → `{games: [...]}` (fields used: `uuid, url, pgn, end_time (s), time_class, time_control, rated, rules, white/black {username, rating, result}, eco`). CORS open; ETag/Last-Modified supported (304 on revalidation, `max-age` 5–60 s, the browser cache handles it).
- **Validation** (everything is untrusted): username `isUsername` before any URL; archive URLs must match `^https://api.chess.com/pub/player/<same user>/games/YYYY/MM$` (never follow other URLs); per game: `rules === 'chess'` only, uuid `/^[0-9a-f-]{8,64}$/i`, url starts `https://www.chess.com/`, pgn ≤ 200 KB, known time class, numeric ratings; games where the user isn't a player are dropped. Outcome from the user's result code: `win` → win; `agreed|repetition|stalemate|insufficient|50move|timevsinsufficient` → draw; else loss. Opening = ECO slug cut at the first `...` or `-<n>.` move marker, trailing move number removed, `-` → space.
- **Sync** (`sync.ts`): `syncGames(username, deps, {signal, onProgress, now})` → archive list → for each archive not marked complete: fetch (serial), `parseGames`, `saveGames` (returns #new), `markArchive(url, isMonthComplete)` (month complete when it's before the current **UTC** month). `fetchJson` maps 404/429/network/other to `SyncError` messages. Deps are injected (unit-tested with in-memory fakes); real deps in `store.ts` (`dbSyncDeps`; `saveGames` keeps an existing `analysis` when a game is re-fetched).
- **StoredGame** (Dexie `games`, key `id` = uuid, indexes `endTime, timeClass, outcome`): `{id, url, endTime(ms), timeClass, timeControl, rated, white/black {name, rating, result}, userSide, outcome, opening, pgn, analysis?: SavedAnalysis}`. **SavedAnalysis**: `{depth, evals: PositionEval[] (pv trimmed to 10 plies), book: BookInfo|null, at, accuracy {w,b}|null, counts {w,b: Record<MoveKind, number>}}` built by `buildSavedAnalysis(pgn, evals, book, depth)` (runs `reviewGame`). Dexie `archives`: `{url, complete, fetchedAt}`.
- **Background queue** (`analysisQueue.ts`): module singleton + `useSyncExternalStore`. `enqueue(ids)` (dedupes; restarts counters when idle), `pause()` (aborts the current game, which stays first), `resume()`, `clear()`. Loop: load game → skip if analysed → `analyzePositions` at `ANALYSIS_DEPTHS.fast` on its own `Engine` → `findBook` (standard start only; failure = no book) → `saveAnalysis`. Engine terminated when the queue empties. Errors per game are counted (`failed`) and skipped. Not persisted across tab close.
- **Analysis page** (`?game=`): id validated (`/^[0-9a-f-]{8,64}$/i`, invalid → error derived during render); `getGame` → `onImport(parsePgn(pgn), {id, pgn, saved})`; a saved analysis whose eval count matches the positions is restored via `useGameAnalysis.restore()` (status `done`, `restored: true`), else analysed at the Settings depth; when a fresh analysis of a stored game finishes (status `done` only after engine **and** book lookup), it is saved once (`savedFor` ref). Pasting a PGN clears `?game`.
- **Games page** (`pages/Games.tsx`): `useGames()` (liveQuery, newest first), filters/search/paging in memory (50/page), queue bar, sync button with progress; `lastSync` in localStorage.

## 8. Puzzles (Phase 5)
- **Build** (`npm run build:puzzles` → `scripts/build-puzzles.ts`): downloads `https://database.lichess.org/lichess_db_puzzle.csv.zst` once to `scripts/.cache/` (311 MB). The file is **pzstd**: every zstd frame is preceded by a skippable frame (magic `0x184D2A5?`, 4-byte payload = next frame's compressed size); Node's streaming decoder stops at the 2nd skippable frame, so `pzstdFrames()` splits the buffer and each frame is decompressed with `zlib.zstdDecompressSync` (36 frames, 1.18 GB, ~10 s). CSV header: `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate` (no quoted fields). Filter `qualifies`: rating 500–2000, RD ≤ 90, popularity ≥ 85, plays ≥ 500. Band = floor((rating−500)/100) clamped to 0..14; per band a seeded (mulberry32, seed 20261210) `Reservoir` of 2,000; illegal ones dropped (none so far). Output: `public/puzzles/b<lo>.json` = `PuzzleRow[]` `[id, fen, moves(uci, space-separated), rating, themes, openings]` sorted by rating; `index.json` = `{bands[{lo,hi,count,file}], themes{name:count}, total, source, built}`.
- **Format semantics**: FEN = position before the opponent's move; `moves[0]` = opponent, then solver/opponent alternately, **solver always last** (data test checks even length). `solverSide` = side not to move in the FEN.
- **App** (`pages/Puzzles.tsx`): `loadPuzzleIndex`, `loadBand(index, i)` (file name must match `/^b\d{3,4}\.json$/`, cached); `findNext()` per mode (pure lookup) → `showNext()` applies it; rated/theme pick a random **unseen** puzzle (`pickRandom`, excluding every id in the `puzzles` table) in range (rated: `targetRange(rating)` = ±100 clamped to 500–2000); review = `dueForReview` (oldest due first); woodpecker = `set.rows[set.pos]`. `PuzzleExercise` (keyed per puzzle) = `useDrill({start: fen, line: moves, side, acceptMate: true})`; result reported once (solved → effect-event; revealed → on click). Rated only in rated/theme modes and only on the first attempt.
- **Rating** (`rating.ts`): Elo vs the puzzle's Lichess rating, K = 40 for the first 30 rated puzzles then 20, clamped 400–3000; stored in localStorage `puzzleRating`, `puzzleRatedCount`.
- **Store** (`puzzles/store.ts`, Dexie v3): `puzzles` `{id, row, attempts, solved, lastSolved, lastAt, card?, due?}` (index `due`); `puzzleLog` `{seq++, at, id, mode, solved, rated, ratingAfter?, ms}`. `applyAttempt`: clean = no mistake, no hint, not revealed; a non-clean attempt creates/advances an FSRS card (revealed counts as a mistake); once a card exists every attempt advances it.
- **Woodpecker** (`woodpecker.ts`, localStorage `woodpecker`): `{rows (100), pos, cycle, cycleStartedAt, cycleMs, solvedThisCycle, history[{cycle, ms, solved, total}]}`; set = shuffled puzzles in [rating−150, rating]; `advance()` closes a cycle after the last puzzle.

## 9. Settings & storage
- localStorage keys (`chess-trainer:` prefix, JSON, validated on read with fallback): `pieceSet`, `boardTheme`, `soundOn`, `volume` (0–1), `username` (`/^[A-Za-z0-9_-]{3,25}$/`), `analysisDepth` (`fast`=14 | `standard`=18), `lastSync` (ms), `puzzleRating`, `puzzleRatedCount`, `puzzleTheme`, `puzzleRange`, `woodpecker`.
- IndexedDB `chess-trainer` (Dexie): v1 `progress`; v2 adds `games` (`id, endTime, timeClass, outcome`) and `archives` (`url`); **v3** adds `puzzles` (`id, due`) and `puzzleLog` (`++seq, at`). Bump the version again when adding tables (keep earlier `version()` declarations).

## 10. Testing map
- Unit (Vitest, 142): uci parsing/score math, Engine wrapper with a fake Worker (handshake, cancel, stale output, FEN injection), chess/line helpers, themes (all 108 piece files exist), settings fallback, judge + accuracy (lila vectors), PGN parsing, analyzeGame (fake engine), review kinds, drill rules, FSRS/progress/stats/trap linking, time formatting, **generated opening data**, tree builder (fake explorer/engine), chess.com parsing/validation (incl. real opening slugs), month sync with fake deps (skip finished months, cancel, bad username), saved-analysis builder, `timeAgo`, puzzle build helpers (pzstd splitting, CSV, filter, bands, sampling, legality), **generated puzzle data** (15×2,000, bands, unique, all moves legal, solver last — ~12 s), Elo rating, puzzle records/review, woodpecker cycles, drill `acceptMate`.
- E2E (Playwright, 31): board (engine, moves, nav/keys/branching, promotion, settings persistence), analysis (import → labels/icons/badge/opening name, learn flow, show/skip, best-line card, Move details jumps, no panel scroll, bad PGN, XSS), openings (grid/filter/search, course page explainer/steps/traps/Drill state, learn→practice→learned→Review all, mistakes/arrow/"not learned yet", hint, punish & avoid traps from move 1, drill empty state, bad course id), games (**fake chess.com API via `page.route`**: sync/filters/search/re-sync fetches only the current month, background analysis → saved review restored without re-running (also after reload), pause/resume, 404/429/bad-link errors), puzzles (rated solve → rating up + info + next; wrong move → red flash → show solution → rating down → Review shows next due; hint; theme mate-in-1 filter; woodpecker set and position advance). Puzzle tests read the solution from the built data via the `data-puzzle` attribute on the status element.
- E2E needs network for the Lichess masters explorer (book labels); chess.com is faked. The fixture fails any test that logs a console **error**; tests that provoke errors on purpose declare them with `test.use({ expectedConsoleErrors: [regex] })` (e.g. the browser's own "Failed to load resource: 404").

## 11. Gotchas (root causes, so they're not rediscovered)
- chessground: a full `api.set()` deselects the picked piece → arrows via `setAutoShapes`; create the board in a layout effect declared before the config effect.
- `scrollIntoView` scrolls every scrollable ancestor → scroll lists manually.
- Vite dev server keeps stale module paths after renames/deletes → restart it.
- Windows: Python file edits default to cp1252/CRLF → always `encoding='utf-8', newline=''`. Heredoc JSON with `\\` escapes broke a helper once.
- stockfish npm in Node: nulls global `fetch`; second instance in one thread returns a Promise and can't find its .wasm → worker threads.
- Lichess explorer castling notation (`e1h1`) ≠ chess.js (`e1g1`) → match SAN.
- Lichess club explorer requires a token (any, no scopes); masters/tablebase don't.
- Browsers log failed HTTP responses (404/429) as console errors themselves — not app errors (see `expectedConsoleErrors`).
- Lichess puzzle DB is pzstd (skippable frame before every zstd frame) — Node's decoder stops at the 2nd one; split frames yourself.
- Node type stripping rejects TS constructor parameter properties (`constructor(private x)`) in `scripts/` — declare fields explicitly.
- chess.com ECO slugs embed moves in two styles (`-3.c4`, `...e5` glued to words) — see `openingFromEcoUrl`.
