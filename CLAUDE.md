# Astryx — Development Guide

Astryx is an astrophotography planning app: a ~14,000-object target database,
visibility/observability planning, a sequence planner, an imaging log, and
ASIAir/PHD2 session-log analysis. One plain-JS frontend runs two ways:

- **Web** — `src/` served as static files from Cloudflare (`wrangler.jsonc`),
  persisting to IndexedDB.
- **Desktop** — Tauri v2 (`src-tauri/`) loading the same `src/`, persisting to
  SQLite through Rust commands.

The project is in maintenance mode: bug fixes, UI tweaks, tutorial updates.

## Running it

No `package.json`, no bundler, no build step.

`just` lists every recipe (`justfile` at the repo root).

Builds, installers, and the GitHub Actions release workflow:
`docs/astryx-build-release.md`.

Before a release, `just outdated` must list nothing: the release workflow
stops if any software Astryx is built from isn't at its latest stable release
(#519).

## Deploying and versioning

- **A push to `main` deploys the web app** (Cloudflare, no review step).
  Pushing is publishing.
- Version numbers live in two places, kept in step:
  `APP_CONFIG.APP_VERSION` in `src/js/config.js` and `[package] version` in
  `src-tauri/Cargo.toml`. `tauri.conf.json` has no version field.
  - x — complete redesigns or schema breaks requiring migration
  - y — new features
  - z — bug fixes, UI tweaks, tutorial updates
- The bundle identifier `tools.astryx.astryx` is **permanent**. It keys OS app
  identity and the webview's data directory (localStorage, DSS cache, window
  state); changing it orphans that data.
- The SQLite database is not under the identifier: `lib.rs` puts it in the
  system data folder + `Astryx` (`~/.local/share/Astryx/astryx.db` on Linux).
  A debug build (`just dev`) uses `Astryx-dev` instead, so a dev build's
  migration never touches the installed app's database; it starts empty
  until a backup is restored into it. The webview's data under the
  identifier (localStorage, DSS cache) is still shared between the two.
  An Astryx older than the database's schema refuses to open it (#348).
- `APP_CONFIG.DB_VERSION` is the IndexedDB version (web). The SQLite schema
  version is separate (`PRAGMA user_version`, see below). Each platform
  shows its own, through `DBManager.databaseInfo()`: `d9` on the web, `s8`
  on desktop, in the sidebar, About, backup file names, and a backup's
  `dbVersion` and `platform` fields (#363).

## Architecture

- **No framework, no modules.** Every file defines globals as object
  literals (`const DataManager = { ... }`), loaded by `<script>` tags in
  `src/index.html`. **Load order matters**; a new file goes in the right
  place in that list.
- **Views** use `<template id="...-view-template">` blocks in `index.html`,
  cloned in by `UIManager`. Avoid reusing a template's IDs in two DOM
  locations at once (this has caused bugs).
- **Manager / View split.** `*-manager.js` / `*-calculations.js` hold data and
  logic; `*-view.js` holds DOM. Keep the DOM out of managers and
  calculations.
- **Dual backend, chosen at runtime by `window.__TAURI__`:**
  - `db-manager.js` → `DBManagerWeb` (IndexedDB) or `DBManagerTauri`
    (`invoke()` → `src-tauri/src/commands/*.rs`, one command file per store).
  - `backup-manager.js` → `BackupManagerWeb` or `BackupManagerTauri`.
  - Both sides of each pair expose the same interface. A data change touches
    both, plus the Rust command and the schema.
- **The desktop app is where Astryx grows; the web is a preview**
  (decided 2026-12-18, #509). Browser storage can be cleared without
  warning, and a browser can't reach local files. The web app stays as
  capable as it is, and people may use it indefinitely, but it stops
  growing:
  - New features go to the desktop app only, by default. A new feature
    reaches the web only when Stan asks for it.
  - New stored data is SQLite and Rust only, no IndexedDB store. The web
    shows a short "desktop app" note where a desktop-only feature would
    be.
  - The web still gets bug fixes, and backups stay compatible both ways:
    the web's restore skips desktop-only data without an error.
  - Each desktop-only feature adds a row to the Introduction's "The Web
    Preview" table, which ? → Web Preview… opens on the web (#509).
  - Keep one shared frontend: gate a feature on the platform, never fork
    a view.
- **Targets are held in memory** (all ~14K). That's deliberate; keep it.
- **User Guide** source is `guide/` (chapters in `guide/chapters/`, in the
  order `guide/chapters.txt` gives; screenshots in `src/help/images/`). The app
  shows it as HTML from `src/help/astryx-guide.json` (#496): after changing a
  chapter run `just guide-html` and commit the JSON with it (a test checks it
  matches). `just guide` builds the JSON and the PDF, which ? → User Guide
  (PDF) opens on astryx.tools (`APP_CONFIG.USER_GUIDE_URL`). F1's section for
  each view and dialog is in `GuideManager`.
- **Target database** (`src/data/astryx-targets-*.csv`, its imaging notes
  `astryx-target-notes-*.json`, and `targets-meta.json`, which names both) is built in the `astryx-data` repo (`build.sh`, then `deploy.sh` copies it
  here). Don't hand-edit it here.
- **Tutorials:** definitions in `src/js/tutorials/`, registered in
  `tutorial-registry.js`, run by `tutorial-engine.js`, progress through
  `tutorial-manager.js`. Steps target elements by CSS selector. When a
  control's ID changes, grep the tutorials for the old one.
  `TutorialEngine.validate(id)` warns about missing targets.

| Concern | Where |
|---|---|
| All configurable values | `APP_CONFIG` in `config.js` |
| User preferences | `SettingsManager` |
| Debug logging | `Log.debug(...)`, gated by `APP_CONFIG.FEATURES.DEBUG_LOGGING`; start-up milestones and `console.warn`/`console.error` stay on the console, for bug reports (#177) |
| User-facing messages | `UIManager.showToast(msg, 'success' \| 'error' \| 'warning' \| 'info', duration)`; duration defaults to `TOAST_DURATION_MS`, `TOAST_LONG_DURATION_MS` for longer messages |
| HTML escaping | `HtmlUtils.escapeHtml`, for text content and quoted attribute values alike |
| Time / JD / timezone / DST | `TimeUtils`, `SettingsManager.isDSTActive` (an instant), `isDSTOnDate` (a night) |
| Tooltips | `data-tooltip-key` → `TOOLTIPS` in `tooltips.js` |
| Dropdowns | custom `.astryx-dropdown` (`-dropdown` / `-trigger` / `-label` / `-menu` IDs), not native `<select>`; wired with `Dropdown.wire` (`dropdown.js`) |
| Themes | CSS custom properties, one file per theme in `src/css/themes/` (Dark, Light, Matrix, Night, Flat) |
| PDF output | pdfmake (`src/include/`) |

### Astronomy calculations

- **All astronomy math lives in `astro-*.js`.** Views and feature modules
  call these and never re-implement them.
  Copy-pasted, diverging twilight code once caused
  six of ten wrong-result bugs found in a review.
- When several views show the same quantity for the same night (moon
  illumination, moon separation, dusk/dawn), they must sample it the same way.
- Accuracy limits are documented at the top of each `astro-*.js` file.
  The calculations use J2000 coordinates as-is, with no precession, and
  every view shows J2000.
- RA is in **hours** throughout; Dec, altitude, and azimuth are in degrees.
  Longitude is negative west. A location's `timezone` is its standard-time
  offset in hours (derived from `timeZone`, its IANA name); DST is applied
  separately and follows the location's zone, never the computer's. A
  night's DST is decided at local noon (`isDSTOnDate`). DST is always a 1-hour shift; Lord Howe
  Island's 30-minute shift is knowingly ignored.
- **Regression checks:** `just test-js` runs `tests/*.test.js` under Node,
  loading the app's scripts into a vm context, in four timezones. Run it
  before committing any change to the astronomy or planner code, not after
  each edit (Stan tests changes in the app first). Test sites are in
  `tests/lib/sites.js`.
  Snapshot values that move after a deliberate fix are expected: re-record
  with `just update-snapshots` and review the diff. Never update a snapshot
  to make a failure go away.
- Changes to twilight or visibility math can invalidate cached Best Month
  values. Check whether a recalculation is needed.
- `regression-tests/` re-runs the session-log analysis pipeline against a log
  corpus (Python + mini-racer; see `regression-tests/venv-howto.md`).

### Canvas charts

- Store hit regions during draw (`this._chartHitRegions = [{x, y, w, h, targetId}]`).
- Keep click handlers in `this._canvasClickHandler` and remove them before
  re-adding, so listeners don't stack.
- Scale mouse to canvas coordinates using `getBoundingClientRect()` and
  `canvas.width / rect.width`.
- Read theme colors via `getComputedStyle(document.documentElement).getPropertyValue('--var')`.
  Per-theme variables go in every theme file.

### Rust / SQLite (`src-tauri/`)

- Rust/SQLite conventions (append-only migrations, `sql::` functions with
  tests): see `src-tauri/CLAUDE.md`.
- JS calls go through `DBManagerTauri`, which surfaces failures as a toast.
  Never let a failed `invoke()` pass silently.

## Coding rules

- **No magic numbers.** Configurable values go in `APP_CONFIG`.
- **Use `??`, not `||`,** for defaults. `||` swallows a legitimate `0`.
  Don't add fallbacks for config values that are always set.
- **CSS-first.** No inline styles unless computed at runtime. CSS goes in the
  module's file in `src/css/`, and colors come from theme variables.
- **Zero hardcoding of data.** Catalogs, object types, and constellations are
  always derived from the data.
- **Derived over configured.** Prefer values the app can work out over new
  user settings.
- **No dead code.** Delete unused functions and fields rather than leaving or
  annotating them.
- **Naming:** HTML IDs and CSS classes kebab-case; JS camelCase; objects
  PascalCase; DB stores camelCase. Sequence planner: JS `seqPlan`, CSS
  `seq-plan`, files `seqplan-*`. ASIAir: `asiair-*` files, `Asiair*` objects.
- Match the surrounding code's comment density and idiom. Reference issue
  numbers in comments where the code exists because of one (`// Issue #207`).

## Working with Stan

- **Discuss before coding.** Propose the approach and get a go-ahead before
  editing.
- **One change at a time.** Small, separately testable steps. Stan tests
  each one in the app before moving on.
- **Read the current file before changing it.** Never work from memory of
  an earlier version.
- Be concise and direct. "proceed" = continue, "tested" / "done" = confirmed
  working.
- **"Commit" means commit and push**, and a push to `main` deploys.
- Check container IDs: a wrong one makes UI silently disappear.
- Cap a slider by clamping in the handler, not with its `max` attribute,
  which rescales the track.
- Read every file in an audit's scope before reporting on it.

## Docs

- `docs/astryx-build-release.md` — building, installers, releases, CI.
- `docs/Log-Enhancement/session-analysis-design.md` — design of the session
  log analysis (`session-*.js`, parsers, report).
- `docs/Log-Project-Memory/` — log format survey, threshold calibration data,
  and corpus index behind the analysis detectors.
