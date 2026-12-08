# Testing & Release Checklist

## Automated Checks (Run Before Every Release)

1. **Duplicate-Global Script Scanner**:
   ```bash
   npm run check
   ```
   Confirms zero duplicate top-level declarations (`let`, `const`, `var`, `function`, `class`) across all `<script>` files listed in `index.html`.

2. **Real-Browser Smoke Test (Headless Chrome via CDP)**:
   ```bash
   npm run smoke
   ```
   Verifies with zero console/runtime errors from app files:
   - All 5 tabs (`Planner`, `Schedule`, `Courses`, `Archive`, `Guide`) switch cleanly.
   - Add, check off, archive, and restore an assignment.
   - Theme picker modal opens and closes cleanly.
   - Welcome popup and 6-step Import Guide open and close cleanly.
   - Favicon link and version indicators exist (`#app-version-footer`, `#guide-version-about`).
   - Report an Issue dialog opens, produces sanitized diagnostics without coursework titles/course codes, and closes cleanly.

---

## Manual Verification Checklist (Desktop & Mobile)

### Before Deploying
- [ ] Clean working tree on `main` (`git status`), ahead/synced with `origin/main`.
- [ ] Run `npm run check` (passes with zero fatal collisions).
- [ ] Run `npm run smoke` (passes with zero app errors).

### Mobile / Narrow Screen (375px) & PWA
- [ ] Open in mobile browser or DevTools 375x812 viewport: verify zero horizontal scrolling on all 5 tabs and inside all modals (Welcome, Import Guide, Theme Picker, Delete Cloud Data, Report Issue).
- [ ] Verify theme colors and course pill/border readability across dark themes (`pink-steel`, `default-dark`, `mainframe`, etc.) and light themes.
- [ ] Verify `prefers-reduced-motion: reduce` disables animations/transitions while keeping tab underline and progress bars functional.
- [ ] Test **Install App** (Android Chrome) / **Add to Home Screen** (iOS Safari) and confirm offline load serves `index.html` / `offline.html` without console failures.

### Signed-Out & Error Safety
- [ ] While signed out with at least 1 assignment or course, confirm the `"Saved only on this device until you sign in"` warning banner appears with **Sign in**, **Export backup**, and dismiss (`×`).
- [ ] In **Guide → Settings**: toggle `"Show XP and level bar"` and change `"XP start date"`; reload page and confirm both persist in `localStorage`.
- [ ] Block `firestore.googleapis.com` in DevTools Network while signed in: confirm loading skeleton clears and fallback banner appears cleanly.

### Cloud Sync, Deletion & Privacy
- [ ] Sign in with Google on desktop (popup) and mobile/standalone (redirect flow).
- [ ] Open **Guide → Privacy & data** and click **Delete my cloud data** on a test account: test **"Export backup first"**, verify `"Clear data on this device too"` defaults unchecked, confirm progress updates, verify local data stays when unchecked and clears when checked.

### Report an Issue
- [ ] Open **Report an Issue** from footer, Guide tab, or error toast.
- [ ] Submit empty `"What happened?"` -> confirm validation alert focuses the field.
- [ ] Verify `"Sanitized report preview"` includes browser/screen/version/theme/`Signed in: yes|no` and never includes assignment titles, course names, emails, UIDs, or Populi `.ics` URLs.
- [ ] Click **Copy report** and paste into a text editor to confirm formatting.
- [ ] Release cleanly via `npm run release` and verify `https://populiplanner.web.app/version.json` matches `git rev-parse --short HEAD`.
