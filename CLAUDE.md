# Chess Trainer — project memory

Browser chess trainer to take the user from ~950 → 1200 (chess.com rapid). Desktop-only, local-only (no server), installable PWA (works offline).
Stack: Vite 8 + React 19 + TypeScript 7, React Router 8, chessground (board), chess.js, Stockfish 19 WASM (Web Worker), Dexie (IndexedDB), ts-fsrs (spaced repetition), Vitest + Playwright.

## Session protocol (the memory system)
- **Start of every session:** read `docs/PROGRESS.md` (what we're building, where we are, what works / doesn't, what's next, open questions, user's preferences) and then `docs/ARCHITECTURE.md` (how every part works, data formats, thresholds, gotchas) before doing anything. Run `git status` if it's a repo. Re-verify anything marked 🔍.
- **End of every session / phase, before `/compact` or `/clear`, or when the user says "update memory":** update both docs so the next session can continue without this conversation:
  - `PROGRESS.md`: snapshot table, feature status (✅/🟡/❌/🔍 with reasons), data status, "Next up" (concrete steps + already-verified facts), known issues/open questions, user feedback/preferences learned, environment changes, one dated session-log entry (what was done, files touched, exactly where it stopped).
  - `ARCHITECTURE.md`: any changed design, algorithm, threshold, data format, storage schema, test coverage or new gotcha.
  - Be complete, not brief: a fresh model with no chat history must be able to pick up mid-task. Facts only (verify paths/commands); no secrets.
- Update this `CLAUDE.md` only when commands, the code map, conventions or gotchas change. Keep it short — it is loaded into every session.
- User preferences live in the user's global `~/.claude/CLAUDE.md` (plan first and wait for approval, brief reports ending with **TL;DR**, run tests every time, never commit unless asked).

## Commands
- `npm run dev` — dev server (http://localhost:5173). After renaming/deleting modules, restart it (Vite caches old paths).
- `npm run typecheck` · `npm run lint` (oxlint) · `npm test` (Vitest: `src/**/*.test.ts`, `scripts/**/*.test.ts`) · `npm run test:e2e` (Playwright on the production build, port 4174).
- `npm run build:openings [-- --only=queens-gambit,london]` — rebuild opening data (needs `LICHESS_TOKEN` in `.env`; cached in `scripts/.cache`, reruns ~seconds).
- `launcher/ChessTrainer.cmd` — desktop launcher (Desktop shortcut "Chess Trainer" points to it): builds if `dist/` is missing, starts `npm run preview -- --port 4173 --strictPort` minimised if the port is free, opens `chrome --app=http://localhost:4173`. The user's real app + data live at **localhost:4173**. After code changes run `npm run build` (the launcher doesn't rebuild an existing `dist/`).
- `npm run screenshots` — rebuild + regenerate `docs/screenshots/*.png` for the README (Vite preview on port 4175, fake Chess.com user "DemoPlayer" with Morphy's Opera Game + test games, real Stockfish analysis, 1280×900). Never use real accounts in public screenshots.
- `node scripts/make-icons.ts` — regenerate app icons (`public/icon*.{svg,png}`, `apple-touch-icon.png`) from the cburnett knight.
- PWA (service worker, manifest) exists only in `npm run build` / `npm run preview`, not in `npm run dev`.
- `npm run build:puzzles` — rebuild `public/puzzles/` from the Lichess puzzle DB (downloads 311 MB once to `scripts/.cache`; ~22 s after that).
- Git: private GitHub repo `OmarHosny18/chess-trainer` (`origin`); one branch per phase; commit/push/merge only when the user asks.

## Code map
- `src/board/` board (chessground wrapper, themes, sounds, move list, nav bar, `useLine` = navigable move line)
- `src/engine/` Stockfish worker wrapper (`stockfish.ts`), UCI parsing, `useEngineLines`
- `src/analysis/` game review: Lichess-exact judgements & accuracy (`judge.ts`), move kinds/icons (`review.ts`, `moveIcons.ts`), PGN import, full-game analysis worker queue, masters book lookup, Learn-from-mistakes (`useLearn.ts`)
- `src/trainer/` playable-line engine shared by Learn-from-mistakes and openings (`drill.ts` pure + `useDrill.ts`)
- `src/openings/` course data types/loader, progress + FSRS (`progress.ts`), progress bar
- `src/games/` chess.com API parsing/validation, month sync, Dexie store + saved analyses, background analysis queue
- `src/puzzles/` puzzle data/bands, Elo rating, attempts + review cards, woodpecker; `src/lib/srs.ts` shared FSRS helpers
- `src/training/` personal training from saved analyses: user moves, repertoire deviations, mistake records/queue, blunder-check rounds, daily activity + streak
- `src/pages/` Home (`/`), Analysis (`/analysis?game=<uuid>`), Games, Puzzles (`?mode=`), Mistakes (`?tab=habits`), BlunderCheck, Openings (grid), Course, OpeningTrainer — lazy-loaded routes in `src/app/routes.tsx`
- `src/app/` layout, settings (localStorage via `src/db/useSetting.ts`), icons; `src/db/db.ts` Dexie v4 (progress, games, archives, puzzles, puzzleLog, mistakes, activity)
- `scripts/build-openings.ts` + `scripts/openings/` — repertoire builder from Lichess explorer + Stockfish (worker pool); `scripts/build-puzzles.ts` + `scripts/puzzles/lib.ts`
- `public/data/openings/*.json`, `public/data/puzzles/*.json` built data · `public/pieces/` Lichess piece sets · `public/sounds/` · `e2e/` Playwright specs

## Conventions
- All chess content comes from engines/real data (Stockfish, Lichess explorer/DBs/tablebase/opening names) — never invented. Judgement thresholds are ported from Lichess source (cited in code comments).
- Pure logic in `.ts` with unit tests; components in `.tsx` (react-refresh lint rule). No setState-in-effect / refs-in-render (oxlint React rules).
- Files use LF + UTF-8 (`.gitattributes`). On Windows, Python edits must use `encoding='utf-8', newline=''`.
- Board highlights/arrows: pass stable keys/memos; full `api.set()` re-config deselects pieces.

## Gotchas
- stockfish.js (Node) nulls `globalThis.fetch` and can't run 2 instances per thread → build script captures fetch first and uses worker threads (`scripts/openings/sf-worker.ts`).
- Lichess explorer writes castling as king-takes-rook (`e1h1`) → match moves by SAN.
- chessground `customSvg`: origin = square top-left, 100 units = 1 square.
- Lichess club explorer needs a token (no scopes); masters explorer doesn't.
- E2E fixture fails on console errors; tests that provoke errors on purpose use `test.use({ expectedConsoleErrors })`. Chess.com is faked in e2e via `page.route` (`e2e/fakeChessCom.ts`); the fixture starts at `/analysis`.
