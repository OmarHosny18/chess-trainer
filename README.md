# Chess Trainer

A personal chess training app that runs entirely in your browser. It reviews your Chess.com games with Stockfish, teaches opening repertoires, serves rated puzzles, and turns your own mistakes into exercises. Built to go from ~950 to 1200 rapid.

No accounts and no server: everything is stored locally (IndexedDB), and it can be installed as an app that works offline.

![Game review: Stockfish labels every move and shows the better line](docs/screenshots/analysis.png)

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/home.png) **Home**: daily plan and streak | ![Games](docs/screenshots/games.png) **Games**: synced Chess.com games with accuracy and errors |
| ![Opening course](docs/screenshots/opening-course.png) **Opening course**: lines, steps and traps | ![Opening trainer](docs/screenshots/opening-trainer.png) **Opening trainer**: learn with arrows, then practise |
| ![Puzzles](docs/screenshots/puzzles.png) **Puzzles**: rated, by theme, review, Woodpecker | ![My mistakes](docs/screenshots/my-mistakes.png) **My mistakes**: find a better move than in your game |
| ![Blunder check](docs/screenshots/blunder-check.png) **Blunder check**: is this move safe? | |

<sub>Screenshots use demo data (`npm run screenshots`): the user "DemoPlayer", Morphy's 1858 Opera Game and short test games.</sub>

## Features

- **Game analysis**: import a PGN or open a synced game. Stockfish 19 rates every move (Book, Best, Great, Inaccuracy, Mistake, Miss, Blunder, using Lichess's thresholds), shows accuracy, an eval graph and the best line. *Learn from your mistakes* replays your errors as exercises.
- **Chess.com import**: sync your games by username, then analyse them all in the background. Reviews are saved.
- **Opening trainer**: Queen's Gambit and London (White), Caro-Kann and Queen's Gambit Declined (Black). Learn, Practice and spaced-repetition Drill modes, with traps to punish or avoid.
- **Puzzles**: 30,000 Lichess puzzles rated 500–2000. Rated mode with your own puzzle rating, themes, review of missed puzzles, and Woodpecker cycles.
- **Personal training**: replay your own blunders, see where you leave your repertoire, and a *Blunder check* quiz ("is this move safe?").
- **Home**: a daily plan and a training streak.

All chess content comes from engines and real data (Stockfish, the Lichess opening explorer, puzzle database and opening names). Nothing is hand-written.

## Getting started

Requires **Node.js 22.18+** and a desktop Chromium browser (Chrome or Edge).

```bash
npm install          # also copies the Stockfish engine into public/engine
npm run dev          # http://localhost:5173
```

Set your Chess.com username in **⚙ Settings**, then use **Games → Sync**.

### Install it / use it offline

The service worker only exists in the production build:

```bash
npm run build
npm run preview -- --port 4173
```

Open http://localhost:4173 and choose **⚙ Settings → Install Chess Trainer as an app**. After the first visit it works offline, except for Chess.com sync and the opening-book labels. On Windows, `launcher/ChessTrainer.cmd` builds if needed, starts the server and opens the app window, so you can point a desktop shortcut at it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `preview` | Develop, build, serve the build |
| `npm test` · `npm run test:e2e` | Unit tests (Vitest) · browser tests (Playwright) |
| `npm run typecheck` · `npm run lint` | TypeScript · oxlint |
| `npm run screenshots` | Rebuild and regenerate the README screenshots with demo data (fake Chess.com account) |
| `npm run build:puzzles` | Rebuild `public/data/puzzles/` from the Lichess puzzle DB (311 MB download, cached) |
| `npm run build:openings` | Rebuild the opening courses from the Lichess explorer + Stockfish. Needs `LICHESS_TOKEN` in `.env` (see `.env.example`; a token with no scopes is enough) |

The built puzzle and opening data are committed, so you only need these scripts to regenerate them.

## Tech

Vite · React 19 · TypeScript · React Router · [chessground](https://github.com/lichess-org/chessground) (board) · [chess.js](https://github.com/jhlywa/chess.js) · [Stockfish 19](https://github.com/nmrugg/stockfish.js) (WebAssembly) · Dexie (IndexedDB) · [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (spaced repetition) · vite-plugin-pwa.

Project notes for contributors: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how each part works.

## Credits

- [Lichess](https://lichess.org): opening explorer, [puzzle database](https://database.lichess.org/#puzzles) (CC0), [opening names](https://github.com/lichess-org/chess-openings) (CC0), move sounds, piece sets, and the move-judgement and accuracy formulas.
- Piece sets keep their own licenses (listed in `src/board/themes.ts`). California, Maestro and Staunty are **CC BY-NC-SA 4.0** (non-commercial).
- Stockfish developers. Chess.com's [public API](https://www.chess.com/news/view/published-data-api) for game import.

Not affiliated with Lichess or Chess.com.

## License

[GPL-3.0](LICENSE), as required by chessground and Stockfish.
