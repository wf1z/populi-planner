# Changelog

All notable stages and milestones of Populi Planner are documented here.

## Unreleased (Feature Freeze Stages A–D)

### Stage D — Documentation & Quality Control
- Updated `README.md` for current 5-tab PWA architecture, `firebase-config.js`, and `scripts/` tooling.
- Added `TESTING.md`, `KNOWN_ISSUES.md`, `FUTURE_WORK.md`, and `CHANGELOG.md`.

### Stage C — Report an Issue (`14ee897`)
- Added `report.js` (IIFE, `window.PopuliReport`) and accessible `#report-issue-dialog` in `index.html`.
- Added entry triggers in the app footer, Guide tab, and runtime error safety toast.
- Collects sanitized diagnostics (`appVersion`, UTC timestamp, browser/OS summary, viewport, standalone mode, signed-in `yes/no`, theme, network status, optional last 10 sanitized errors) without coursework titles, courses, emails, UIDs, or `.ics` URLs.
- Supports **Copy report** (Clipboard API + modal-safe `execCommand` fallback) and optional configured **Email report** / **Open feedback form** actions.
- Expanded `scripts/smoke-test.mjs` and bumped `sw.js` precache to `populi-cache-v7-` including `./report.js`.

### Stage B — Essentials (`89c05b2`)
- **Signed-out warning (`essentials.js`)**: Dismissible Planner banner reminding signed-out users with data that work is saved only on the current device, with Sign in and Export backup shortcuts.
- **Error safety ring buffer (`essentials.js`)**: Captures uncaught `error` and `unhandledrejection` events (max 10 sanitized entries) and displays a non-spammy `"Something went wrong. Your data is safe."` toast with **Report this**.
- **Fallback message clarity (`motion.js`, `index.html`)**: Expanded cloud fallback notice copy to explain offline changes until connection returns.
- **Mobile/PWA redirect sign-in (`firebase.js`, `auth.js`)**: Added `getRedirectResult` handling on init and automatic `signInWithRedirect` for standalone iOS or blocked popups.
- **Settings & Privacy (`game.js`, `guide.js`, `auth.js`, `index.html`, `firebase.js`)**: Added XP visibility & anti-farming start date persistence (`localStorage`), collapsible **Settings** and **Privacy & data** Guide accordions, `"Export backup first"`, deletion progress updates, `"Clear data on this device too"` (default unchecked), and `deleteAuthAccount()` with `requires-recent-login` handling.
- Removed duplicate global `formatLocalYYYYMMDD` from `data/assignments.js` so `check-globals.mjs` passes with zero notices.
- Added `./essentials.js` to `sw.js` precache (`populi-cache-v6-`).

### Stage A — Version & Release Sync (`806c22f`)
- Ignored `.firebase/` (`git rm -r --cached .firebase`), `version.json`, `sw-version.js`, and `node_modules/`.
- Added `favicon.ico`, `package.json`, `scripts/check-globals.mjs`, `scripts/smoke-test.mjs`, and `scripts/release.mjs`.
- Updated `sw.js` to load `sw-version.js` dynamically (`populi-cache-v5-<version>`) and bypass cache for version endpoints; updated `firebase.json` headers & hosting ignore patterns.
- Added live version indicator in app footer and Guide About line (`loadAppVersion()`).

## Prior Milestones
- `4e15dd4` — Report cloud reachability state on blocked Firestore requests.
- `33d7def` — Second batch of motion animations (`motion.js`) and cloud loading skeleton.
- `e8189d3` — Welcome popup (`welcome.js`), 6-step Populi Import Guide modal, and Guide tab (`guide.js`).
- `dd51d15` — Installable PWA (`manifest.webmanifest`, `sw.js`, `pwa.js`, icons).
- `24a327d` — XP & Levels game layer (`game.js`).
- `9abb395` — Scoped `themes.js` in IIFE to fix duplicate global `lastFocusedElement`.
- `346b731` — 14-theme system, Monkeytype-style theme picker, dark-theme contrast, and initial UI animations.
- `cbaa5b6` — Weekly progress bar on Planner tab.
- `64aaa09` — Archive feature Stage 1 and `firebase-config.js` isolation.
