# Progress & handoff — Chess Trainer

> **Read this first every session**, then `docs/ARCHITECTURE.md` for how things work.
> Update both at the end of every session/phase, before `/compact` or `/clear`, or when the user says "update memory" (protocol in `CLAUDE.md`).
> Last updated: **2026-12-10** (end of session 1)

---

## 1. What we are building and why
- A **browser chess trainer** for the user (chess.com **OmarH0sny**, rapid ≈ 950–970) whose goal is **950 → 1200**.
- Original brief: opening trainer like **chessreps.com / listudy.org** (Learn → Practice → Drill, traps, repetition), puzzles from the Lichess DB, game analyzer that shows best moves and teaches, **import chess.com games** and build training from the user's own mistakes, plus the user's chosen extras: **Blunder check, basic endgame drills, stats page, installable app (PWA)**.
- Hard rules from the user:
  - **All chess content from engines/real data, never from the model's memory** (Stockfish, Lichess explorer/puzzle DB/tablebase/opening names).
  - Lightweight app. Desktop only. **Local only** (no server/accounts). **No play-vs-bot** (user doesn't like it).
  - Board/pieces: user wanted chess.com "Icy Sea" + "Glass" — **not allowed** (chess.com assets); we ship an own "Icy" colour theme + free Lichess piece sets instead.
- Repertoire: **White** = Queen's Gambit, London System · **Black** = Caro-Kann, Queen's Gambit Declined.

## 2. Where we are right now (snapshot)
| Area | State |
|---|---|
| Phase 1 — board, themes, pieces, sounds, Stockfish, settings | ✅ done |
| Phase 2 — game analysis / review / learn from mistakes | ✅ done |
| Phase 3 — opening trainer | ✅ done — all 4 courses built (91 lines, 47 traps) |
| Phase 4 — chess.com import | ⏭ **next** (not started) |
| Phases 5–8 | not started |
| Git | **not a git repo**; nothing committed (user never asked; ask before `git init`) |
| Tests (last run 2026-12-10, after the full data build) | **105 unit (Vitest) + 22 e2e (Playwright) passing**, typecheck + oxlint clean, production build OK (core chunk 116 KB gz) |
| Dev server | `npm run dev` → http://localhost:5173 (Analysis = `/`, Openings = `/openings`) |

## 3. Feature status — what works, what doesn't
Legend: ✅ works & tested · 🟡 works, partly tested/limited · ❌ not built · 🔍 not verified

### 3.1 Board & app shell (Phase 1)
- ✅ Board (chessground) with drag/click moves, legal-move dots, last-move highlight, check, promotion picker (q/r/b/n, cancel snaps back).
- ✅ 7 own board colour themes (default **Icy**), 9 Lichess piece sets (licenses listed; 3 are CC BY-NC-SA = non-commercial only).
- ✅ Move sounds (Lichess standard set: move, capture, error). No distinct check sound exists in that set (check = move sound).
- ✅ ⚙ Settings dialog: board swatches + live preview board, piece set, Chess.com username (validated), analysis depth (Fast d14 / Standard d18), sound on/off + volume. Stored in localStorage.
- ✅ Move list (2 columns, auto-scroll inside the list only), nav bar ⏮ ◀ ▶(autoplay) ▶ ⏭, keys ← → Home End Space (disabled while a dialog is open / in Learn mode).
- ✅ Live engine: Stockfish 19 lite WASM, depth 18, MultiPV 3, eval bar, best-move arrow.
- 🟡 Desktop only: `body { min-width: 1100px }`; at 900 px height the move list gets short when the best-line card is open.

### 3.2 Game analysis (Phase 2) — page `/`
- ✅ Import PGN (dialog; max 200 KB; first game of a multi-game paste; variations/NAGs/clock comments dropped; friendly errors). Header text rendered as text (XSS-tested).
- ✅ Full-game analysis on a **separate** Stockfish worker, depth by setting, MultiPV 2, progress bar + cancel; measured ~35 s per 40-move game (Standard), ~10 s (Fast) for 72-move games.
- ✅ Move classification with icons (own SVGs): Book, Great, Best, Excellent, Good, Inaccuracy, Mistake, Miss, Blunder. Bad ones = exact Lichess thresholds. Board badge on the moved-to square; icons in the move list for significant kinds only.
- ✅ Accuracy per side (Lichess formula, passes lila's test vectors), eval graph (click to jump), opening name (Lichess masters, e.g. "D06 · QGD: Marshall Defense").
- ✅ Review panel never scrolls (only the move list does); "Move details" pop-over: click a count → jump to that move (cycles).
- ✅ Bad-move card: 👁 Show best move (arrow + clickable SAN chips) · ▶ Play best line (board switches to engine line, "Back to game" bar).
- ✅ "You" detection from the username setting; click the other player row to switch.
- ✅ **Learn from your mistakes**: progress dots, "Mistake k of n: you played a5 (blunder)", 💡 Hint (highlights piece), 👁 Show move, ⏭ Skip, Try again; accepts engine best or any move within Lichess's tolerance (engine-checked at d14); after solving ▶ Play the best line (red flash + 2-strike arrow) or 👁 Watch it.
- 🟡 Labels can differ slightly between runs (engine non-determinism with MultiPV).
- ❌ "Brilliant" not implemented (needs sacrifice detection). "Great" deliberately excludes captures (too noisy).
- ❌ Analyses are **not saved** (lost on reload) — Phase 4 adds storage.

### 3.3 Opening trainer (Phase 3) — `/openings`, `/openings/:id`, `/openings/:id/train`
- ✅ Course grid: mini board preview, White/Black badge, chapters/lines/traps counts, **two-colour progress bar** (green learned, blue in progress), side filter, search.
- ✅ Course page: ⓘ "How progress and Drill work" explainer; per line: status dot, **① Learn → ② Practice** steps, status chip with review time ("Learned · review in 2 days"), Learn / Practice buttons (next step highlighted); **traps shown inside the lines they belong to** (⚔ Punish green / ⚠ Avoid red chips); "Other traps in this chapter" for unlinked ones (3 of 28).
- ✅ Drill button states: "Drill · N due now" / "Drill · next review in 8 min" / "Drill · practise a line first"; **Review all (N)** = every practised item, any time.
- ✅ Trainer modes: **Learn** (arrow every move, opponent auto-replies) · **Practice** (no arrows, 💡 Hint) · **Drill** (due queue) · **Review all** · **Trap**. Wrong move → red flash, undone, retry; 2 wrong tries → arrow. Header shows live "x/y learned". Finish messages: "Step 1 of 2 done", "✔ Line learned! 6/23", "Not learned yet: 2 mistakes…", "Perfect. Next review in …".
- ✅ Traps start **from move 1** (user plays the opening up to the trap). Punish: opponent's mistake auto-played, user plays the punishment. Avoid: user must play the safe move; then "👁 Show why X fails" watches the refutation. After finishing a line, its traps are suggested.
- ✅ Progress + FSRS in IndexedDB (Dexie). Learned = one Practice/Drill with 0 mistakes and 0 hints.
- 🟡 Drill with actually-due items only verified by unit tests (due times are minutes away; e2e covers empty state + Review all).
- 🟡 Opening "notes" are only Lichess opening names (the data has no prose; user accepted).
- 🟡 Some QGA lines are named "…Chigorin Defense" (the position matches that Lichess entry by transposition) — data-driven, left as is.
- ✅ Black courses built and validated (data tests pass); e2e flows are exercised on the Queen's Gambit course only (same code path for every course).

### 3.4 Not built yet
- ❌ Phase 4 chess.com import · ❌ Phase 5 puzzles · ❌ Phase 6 personal training + daily plan + Blunder check · ❌ Phase 7 endgame drills + stats page · ❌ Phase 8 PWA.

## 4. Opening data (built files in `public/openings/`)
| Course | Side | Chapters (root moves) | Lines | Traps | Status |
|---|---|---|---|---|---|
| Queen's Gambit `queens-gambit` | W | Accepted (1.d4 d5 2.c4 dxc4) · Declined (…e6) · Slav (…c6) · Albin (…e5) | 23 | 17 | ✅ built |
| London System `london` | W | vs …d5 (1.d4 d5 2.Bf4) · vs …Nf6 (1.d4 Nf6 2.Bf4, ex. …g6) · vs KID setup (… 2.Bf4 g6) | 24 | 11 | ✅ built |
| Caro-Kann `caro-kann` | B | Advance (3.e5) · Exchange (3.exd5 cxd5, ex. 4.c4) · Panov (4.c4) · Classical (3.Nc3 dxe4 4.Nxe4 Bf5) · Two Knights (2.Nc3 d5 3.Nf3) — 4 lines each | 20 | 12 | ✅ built |
| QGD `qgd` | B | Exchange (4.cxd5) · 5.Bf4 (Lichess: Harrwitz Attack) · Orthodox (4.Bg5; Lichess: Modern Variation) · 3.Nf3 — 6 lines each | 24 | 7 | ✅ built |
- Source: Lichess explorer, ratings 1200–1800, blitz/rapid/classical (≈ chess.com 900–1500 — approximate mapping, not verified); Stockfish 19 NNUE depth 18; names from lichess-org/chess-openings (CC0).
- Not covered (could become chapters): Marshall Defense 2.c4 Nf6 (15% of club games) in the QG course; 1.d4 d5 without 2.c4 (e.g. London against the user) in the Black QGD course.

## 5. Next up (in order)
1. ~~Verify the Black courses~~ ✅ done 2026-12-10 (4 courses, all tests pass). Optional: user may want to try the Caro-Kann/QGD courses in the UI and give feedback.
2. Ask the user: `git init` + first commit on a feature branch (Conventional Commits)? Never commit unprompted. (`.env` must stay ignored — it holds the Lichess token.)
3. **Phase 4 — Chess.com import.** Present a brief plan + TL;DR and **wait for approval** before coding. Already verified facts:
   - `GET https://api.chess.com/pub/player/{username}/games/archives` → list of monthly archive URLs; `GET …/games/YYYY/MM` → `{ games: [{ pgn, white:{username,rating,result}, black:{…}, time_class, rules, end_time, url, … }] }`. CORS `Access-Control-Allow-Origin: *` (works from the browser). User has archives 2026/11 and 2026/12 (~70 games in Dec).
   - Chess.com asks for **serial requests** (one at a time). Validate username with `isUsername` (`src/app/settings.ts`) before building URLs.
   - Ideas already agreed in the original plan: fetch only months not yet saved; store games in Dexie (new table, bump DB version); game list (date, opponent, result, time control, accuracy if analysed); "Analyse" opens the game in `/` (reuse `parsePgn`, `useGameAnalysis`, `reviewGame`); batch background analysis one game at a time; save analysis results so they survive reload.
4. Phase 5 — Puzzles (agreed): ~30k Lichess puzzles (CC0 DB, 311 MB .zst) filtered to rating **500–2000**, evenly spread, split into small rating-band chunks (~50–100 KB) loaded on demand (est. ~1.2 MB total gz); themes + rating filters; puzzle rating; missed puzzles → FSRS; **Woodpecker** mode (same set repeatedly, faster). Needs a Node extraction script (check Node zstd support or another decompressor).
5. Phase 6 — personal training: user's own blunders → puzzles; recurring opening deviations → openings; daily plan (due opening cards → personal puzzles → themed puzzles); **Blunder check** (before a move counts, user states the opponent's threat).
6. Phase 7 — endgame drills (K+Q, K+R, basic K+P; positions/answers verified via `https://tablebase.lichess.ovh/standard?fen=…`, verified to work) + stats page (common mistake themes, weakest openings).
7. Phase 8 — PWA (`vite-plugin-pwa` 2.0.0, compatible with Vite 8 — verified), offline engine/data caching, polish.

## 6. Known issues, risks, open questions
1. Caro-Kann has only 4 lines per chapter (24-line budget ÷ 5 chapters); raise `LINES_PER_COURSE` in `scripts/openings/courses.ts` and rerun the build if the user wants more.
2. Opening build is slow on first run (~4 min/chapter; Lichess explorer rate-limits → script waits 60 s on HTTP 429).
3. Lichess token was pasted in chat once (no scopes, low risk). User can revoke at lichess.org → Preferences → API access tokens.
4. GPL: chessground + Stockfish are GPL — fine locally; if ever hosted publicly, source must be published.
5. `vite` dev server caches deleted/renamed module paths → restart the dev server after such changes (cost us time twice).
6. Open question for later: should lines also count as learned after N clean drills instead of 1 clean practice? (User accepted the current rule.)

## 7. How the user likes to work (project-specific; global rules in `~/.claude/CLAUDE.md`)
- Plan first → wait for approval → build. Brief plans/reports, **every section ends with "TL;DR"**. Report what changed per file.
- Show progress in steps; run tests every time and report real results.
- Prefers buttons/interactive UI over text (e.g., bad-move card with buttons, Learn mode with Hint/Show/Skip).
- UI feedback so far: no scrolling panels; uncluttered review header; settings behind a ⚙ gear; chess.com-like nav icons; icons for move quality; clear progress explanations; traps visible inside lines and starting from move 1.
- Says "stop for now" → finish the current unit cleanly, update memory, report.

## 8. Environment
- Windows 10, PowerShell + Git Bash; Node 22.19 (runs `.ts` scripts natively via type stripping); Ryzen 5 7500F (12 threads), 34 GB RAM.
- `.env` (git-ignored): `LICHESS_TOKEN=…` (no-scope personal token). `.env.example` documents it.
- Playwright Chromium headless shell installed (`npx playwright install chromium`).
- Build caches: `scripts/.cache/` (explorer responses, `evals-d18.json`, openings TSV) — git-ignored, safe to delete (rebuild is slow then).

## 9. Session log (newest first)
- **2026-12-10 — session 1** (very long): built Phases 1–3.
  - P1: scaffold, board/themes/pieces, Stockfish wrapper, settings, sounds, move list/nav, gear dialog.
  - P2: PGN import, Lichess-exact judgements/accuracy, move kinds + icons, book/opening names, eval graph, review panel redesigns (no scroll, Move details pop-over with jumps), best-line card/playback, Learn-from-mistakes redesign (Hint/Show/Skip/playable line).
  - P3: opening data builder (Lichess explorer + Stockfish worker pool), course grid/page/trainer, FSRS progress, traps, progress clarity (two-colour bar, steps, review times, Drill states, Review all, finish messages), traps per line from move 1.
  - Ended with: full opening build finished (Caro-Kann 20 lines/12 traps, QGD Black 24/7; total 91 lines, 47 traps), all tests green (105 unit + 22 e2e), memory system created (`CLAUDE.md`, `docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, global skill `~/.claude/skills/create-memory-system`). **Stopped here at the user's request** — next session starts with §5 step 2 (git) / step 3 (Phase 4 plan).

## 10. History (condensed)
- (empty — fold old session-log entries here when §9 gets long)
