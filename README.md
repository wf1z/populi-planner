# Populi Planner (Coursework Planner, Weekly Class Schedule & Course Manager)

An installable Progressive Web App (PWA) coursework planner for college students with Cloud Firestore real-time sync, 14 themes, XP & level progression, Populi `.ics` calendar import, Archive & Restore, accessibility support, privacy controls, and privacy-safe issue reporting.

---

## 🚀 How to Run Locally

- **Quick local browse**: serve the folder over HTTP (`npx serve .`, or `firebase serve` from PowerShell / `firebase.cmd serve` in Command Prompt) and open `http://localhost:5000` (required for Service Worker, `version.json`, and Google Sign-In; basic offline-local mode also works on `file://` except Google Sign-In and `version.json`).
- **Checks & tests (Node.js required, zero npm dependencies)**:
  - `npm run check` — runs `scripts/check-globals.mjs` to scan all classic scripts for duplicate top-level globals.
  - `npm run smoke` — runs `scripts/smoke-test.mjs` in headless Chrome via CDP.
  - `npm run release` — checks Git status/branch sync, runs `check` + `smoke`, generates `version.json` / `sw-version.js`, deploys Firebase Hosting, and verifies live `version.json` matches `HEAD`.

---

## ✨ Features & Architecture

### 1. Sticky Top Bar & Five Navigation Tabs
- **Sticky & Compact**: Fixed at the top, keeping navigation accessible while scrolling (and responsive down to 375px mobile).
- **Persistent Tabs**: Real `<button role="tab">` elements for **Planner**, **Schedule**, **Courses**, **Archive**, and **Guide**, with an animated underline indicator (`motion.js`).
- **Contextual Top Action Button**:
  - On the **Planner** / **Archive** / **Guide** tabs: displays `+ Add assignment`.
  - On the **Schedule** tab: displays `+ Add class`.
  - On the **Courses** tab: displays `+ Add course`.
- **14 Themes (`themes.js`)**: Monkeytype-style searchable theme palette modal with live preview, `localStorage` persistence (`populi_theme`), status-bar tinting, and high-contrast course colors on dark themes.
- **XP & Level Progression (`game.js`)**: +10 XP per completed assignment (including archived completed items) due on or after the configurable anti-farming start date (`2026-10-01` by default). Toggleable visibility and start date in Guide → Settings.
- **Installable PWA (`manifest.webmanifest`, `sw.js`, `pwa.js`)**: Network-first service worker for HTML/CSS/JS (never caches Firebase/Firestore/Auth endpoints), offline fallback page, and update-available toast.
- **Welcome Popup, Import Guide & Settings/Privacy (`welcome.js`, `guide.js`)**: Interactive 6-step Populi `.ics` import walkthrough (with obscured placeholder subscribe box), collapsible Settings and Privacy & Data panels, signed-out local-data safety warning banner (`essentials.js`), sanitized global error ring buffer, and Report an Issue dialog (`report.js`).

### 2. Courses Tab (Stage 2)
- **Alphabetical Course Grid**: Courses are displayed as clean cards sorted alphabetically by course code (case-insensitive).
- **Color Accent Indicator**: Each card features a color accent border on the course code tag matching the course's chosen palette color (`--course-color-1` through `--course-color-8`).
- **Live Summary Badge**:
  - Displays the count of open (unplanned) assignments: `X open assignment(s)`.
  - Displays class meeting summary: `Y class meeting(s)` or `No set meeting time` for unscheduled courses (e.g. chapel/online) or `No class meetings`.
  - Example: `3 open assignments • 2 class meetings` or `1 open assignment • No set meeting time`.
- **Edit & Delete Actions**:
  - **Edit**: Opens the Course modal dialog in Edit mode, pre-filled with the course's code, name, and currently selected color.
  - **Delete**: Warns with the exact count of assignments and class meetings that will be cascade-deleted before asking for confirmation.
- **Empty State**: Friendly welcome notice when no courses exist, with an `+ Add your first course` button.

### 3. Native Course Modal Dialog (`<dialog>`)
- **Fields**:
  - **Course Code** (required, e.g. `THEO 201`).
  - **Course Name** (optional, defaults to the course code if blank, e.g. `Systematic Theology I`).
  - **Color Picker**: An accessible radio group featuring all 8 muted palette swatches (`--course-color-1` through `--course-color-8`). Selecting a color displays an active outline ring with hover animation.
- **Validation**:
  - Course code is required.
  - Duplicate detection: Prevents creating or renaming to a course code that is already in use by another course (case-insensitive and whitespace-normalized).
- **Safe Backdrop & Focus Management**:
  - Modal only closes when *both* `mousedown` and `click` occur on the dialog backdrop itself.
  - Focus moves into the Course Code field on open and returns to the triggering button on close.

### 4. Cascade Delete & Referential Integrity
- Deleting a course permanently removes the course record and cleanly cascades deletion to:
  - All assignments linked to that course.
  - All class meetings (scheduled and unscheduled) linked to that course.
- After deletion, `renderApp()` immediately refreshes the Planner, calendar dots, and weekly schedule grid.

### 5. Weekly Class Schedule (Schedule Tab)
- **Sunday-to-Saturday Time Grid**: Aligns with the month calendar (Sunday = column 0).
- **Auto-Fitting Hour Range**: Dynamically fits the earliest start time to the latest end time with 1 hour of padding (defaults to 8:00 AM – 6:00 PM if empty).
- **Side-by-Side Overlap Layout**: Connected clusters of overlapping class meetings on the same day are divided into equal sub-columns.
- **Classes with No Set Meeting Time**: Checkbox in class dialog hides day/time fields for flexible courses (chapel, online, practicum). Displays in a dedicated "No set meeting time" section below the grid.

### 6. Course Data Model & Safe Migration (Version 3)
- **Distinct Course Records (`populi_courses`)**:
  - `{ id, code, name, colorNumber, source }`
  - All assignments and classes reference courses through `courseId`.
- **Multi-Tier Color Allocation (`allocateColorNumber()`)**:
  - Assigns the first unused color from 1 to 8.
  - If all 8 colors are in use, assigns the least-used color to maintain balance.
- **Untouched Snapshot & Marker**:
  - `populi_migration_backup_pre_v3` stores untouched raw data before migration starts and is never overwritten.
  - `populi_data_version = "3"` is written LAST after all writes succeed.
  - If migration encounters an error, a recovery screen appears with a **"Download my old data"** button.
  - `clearAllData()` clears lists while keeping the version marker at `"3"`.
- **Version 3 Backup & Universal Import**:
  - Exports `{ version: 3, courses, assignments, classes }`.
  - Seamlessly imports Version 1, 2, and 3 backup files.

---

## 🎨 Theme Variables (`styles.css`)

```css
:root {
  color-scheme: dark;

  /* Layout Dimensions */
  --topbar-height: 56px;

  /* Page Colors */
  --bg-color: #0f0d12;
  --card-bg: #1a1720;
  --card-border: #2e2937;
  --input-bg: #221e29;
  --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.5), 0 1px 2px rgba(0, 0, 0, 0.4);
  --backdrop-color: rgba(0, 0, 0, 0.75);

  /* Text Colors */
  --text-main: #ffffff;
  --text-muted: #d4cdd9;
  --text-dim: #9a92a3;

  /* Accent (silvery pink) */
  --primary: #e0b8c8;
  --primary-hover: #efcfdc;
  --on-primary: #1a1720;

  /* Course Tag */
  --course-tag-bg: rgba(224, 184, 200, 0.12);
  --course-tag-text: #e8c4d2;
  --course-tag-border: rgba(224, 184, 200, 0.3);

  /* Badges */
  --badge-new-bg: #0f2a22;
  --badge-new-text: #6ee7b7;
  --badge-new-border: #1f5c46;
  --badge-changed-bg: #2a2210;
  --badge-changed-text: #fcd34d;
  --badge-changed-border: #5c4a14;

  /* Overdue / Delete (danger) */
  --danger-bg: #2a1218;
  --danger-text: #fda4af;
  --danger-border: #5c2030;

  /* Planned (checked off) */
  --planned-opacity: 0.5;
  --planned-card-bg: #141218;

  /* Course Schedule Colors (Muted tones readable with white text) */
  --course-color-1: #6b3e52; /* Muted rose */
  --course-color-2: #2d5045; /* Muted forest */
  --course-color-3: #5a452a; /* Muted amber */
  --course-color-4: #2d4560; /* Muted slate */
  --course-color-5: #4b365c; /* Muted plum */
  --course-color-6: #35534c; /* Muted teal */
  --course-color-7: #614035; /* Muted terracotta */
  --course-color-8: #3d3b5e; /* Muted indigo */
}
```

---

## 🧪 Testing Guide

### Test 1: Navigation & Empty State
1. Open `index.html` in your browser.
2. In the top bar, click the new **Courses** tab:
   - Notice the Courses tab is highlighted with `aria-selected="true"`.
   - The top action button updates to **`+ Add course`**.
3. If no courses exist, observe the empty state with the **`+ Add your first course`** button.

### Test 2: Add Course via Dialog
1. Click **`+ Add course`** in the top bar:
   - The native Course dialog opens with heading *"Add Course"*.
   - Focus is automatically placed in the Course Code field.
   - The color picker selects the first available color swatch by default.
2. Enter:
   - Code: `HIST 201`
   - Name: `Church History I`
   - Select color swatch 6 (Teal).
3. Click **Save**:
   - The dialog closes, and the course card appears in the grid.
   - The card shows code `HIST 201` with a teal accent bar, title `Church History I`, and summary `0 open assignments • No class meetings`.

### Test 3: Duplicate Code Prevention
1. Click **`+ Add course`**.
2. Enter Code `hist  201` (same code in lowercase with extra spaces).
3. Click **Save**:
   - The form displays an inline error: `A course with the code "HIST 201" already exists.`
   - The dialog remains open so you can correct the code.
4. Click **Cancel** to close the dialog.

### Test 4: Course Card Summaries
1. Load sample data (under **Data & Backup tools**, click **Load Sample Data**).
2. Switch to the **Courses** tab:
   - Notice all 4 courses (`BIBL 110`, `CHAP 100`, `MIN 305`, `THEO 201`) sorted alphabetically.
   - `CHAP 100` displays summary: `0 open assignments • No set meeting time`.
   - Other courses display summaries like: `3 open assignments • 1 class meeting`.
3. Switch to the **Planner** tab and check off one assignment for `THEO 201`.
4. Switch back to the **Courses** tab:
   - The open assignment count for `THEO 201` immediately updates to reflect only open items.

### Test 5: Edit Course (Rename & Recolor)
1. On the **Courses** tab, find `THEO 201` and click **Edit**:
   - Dialog opens with heading *"Edit Course"*.
   - Code, Name, and current color swatch (Rose) are pre-selected.
2. Change the code to `THEO 202`, name to `Systematic Theology II`, and pick color swatch 7 (Terracotta).
3. Click **Save**:
   - The course card updates immediately.
   - Switch to the **Schedule** tab: class blocks now display the new code `THEO 202` and the new terracotta color.
   - Switch to the **Planner** tab: assignment tags and course filter dropdown reflect `THEO 202`.

### Test 6: Cascade Delete with Warning
1. On the **Courses** tab, click **Delete** on `THEO 202`:
   - A confirmation dialog warns: *"Are you sure you want to delete course "THEO 202 - Systematic Theology II"? This will permanently delete X assignments and Y class meetings. This action cannot be undone."*
2. Confirm the deletion:
   - The course card is removed.
   - Switch to the **Planner** tab: all assignments linked to `THEO 202` have been deleted.
   - Switch to the **Schedule** tab: all class meetings for `THEO 202` have been deleted from the grid.

---

## 📅 Populi Calendar (.ics) Import (Stages 1 & 2)

Import calendar files (`.ics`) exported from Populi to automatically populate your course catalog, weekly class schedule, and coursework planner without tedious manual entry.

### 1. Security & Privacy Notice
> [!IMPORTANT]
> **Calendar Data Privacy**: Calendar files (`.ics`) exported from Populi contain real personal student schedule data, including courses, professors, meeting locations, and assignments.
> - **`.gitignore` protection**: `*.ics` is ignored in `.gitignore` to prevent committing calendar files to version control.
> - **Zero server transmissions**: All `.ics` file reading, parsing, mapping, and rendering happens 100% client-side inside your local browser.
> - **Untrusted Text Rendering**: Every course title, assignment summary, meeting location, and raw debug string is rendered strictly via `textContent`, never `innerHTML`. No embedded links are parsed or executed.

### 2. Stage 1: RFC 5545 Parsing Capabilities
- **Tolerant Line Unfolding**: Unfolds lines wrapped with CRLF/LF followed by a space or tab (`\r\n `, `\n\t`, etc.).
- **Case-Insensitive Property & Quoted Parameter Parsing**: Handles property names and parameters regardless of case, including quoted parameter values (e.g. `TZID="America/Los_Angeles"`).
- **Strict Local Date/Time Handling**:
  - **All-day dates** (`VALUE=DATE` or 8 digits): Decoded directly into local `{ year, month, day }` and formatted as `YYYY-MM-DD`. Never uses `new Date("YYYY-MM-DD")` or `.toISOString()`.
  - **Floating times**: Wall-clock values mapped directly into local time parts.
  - **UTC times ("Z")**: Decoded into local date and time parts using the browser's local timezone.
  - **TZID times**: Campus wall-clock times preserved, with a note indicating the timezone as written.
- **Component Counting**: Reports the count of every component type found in the file (e.g. `40 VEVENT, 3 VTODO, 1 VTIMEZONE`).
- **VTODO Support**: Treated as a one-time assignment item using `DUE` (or `DTSTART`) as its date.
- **Weekly Recurrence (RRULE)**:
  - Supports `FREQ=WEEKLY` with `BYDAY`, `INTERVAL`, `COUNT`, `UNTIL`, and `EXDATE`.
  - Capped at 60 occurrences and 1 year from today.
  - Detects daylight saving clock shifts across the first 12 occurrences and displays a visible warning: `⚠️ times shift after clock change`.
  - Numbered weekdays (e.g. `1MO`) and non-weekly frequencies (e.g. `DAILY`, `MONTHLY`) are classified as `Unsupported`.
  - Events marked `STATUS:CANCELLED` or containing `RECURRENCE-ID` are classified as `Unsupported`.

### 3. Stage 2: Map & Import Architecture
- **Automatic Course Code Guessing**:
  - Scans event summaries for standard course codes (e.g. `THEO 201`, `BIBL 110`, `MIN 305`).
  - Guessed codes are normalized using `normalizeCourseCode` (trim, collapse spaces, uppercase).
- **Shared Course Mappings Panel**:
  - All events sharing a guessed code share a single mapping dropdown.
  - Choose an existing course record or select `+ Create new course: <Code>`.
  - When creating new courses, each course is allocated the first unused color from the 8-color palette (`--course-color-1` through `--course-color-8`).
- **Action Selection**:
  - For each event row, pick **Class meeting**, **Assignment / due date**, or **Skip**.
  - Intelligent defaults: repeating events default to **Class meeting**, one-time events default to **Assignment**, unsupported / duplicates / previously skipped items default to **Skip**.
  - **Quick Group Select Buttons**: One-click bulk buttons to map repeating items, one-time items, or skip all unsupported items.
- **Occurrence Expansion for Repeating Assignments (Note 8)**:
  - If a repeating event is mapped to **Assignment**, it is expanded into individual assignment records per occurrence date (excluding `EXDATE`s and respecting `UNTIL`/`COUNT`).
  - Expanded assignments receive a deterministic `externalId` composed of `UID#YYYY-MM-DD` (e.g. `chapel-series@populi#2026-10-15`).
  - Class meetings use `externalId = UID`.
- **Duplicate Detection against Existing Planner Items (Note 9)**:
  - Checks events against existing planner items by normalized course, normalized title (ignoring course prefix and punctuation), and due date.
  - Detected duplicates display an **Already in your planner** badge, default to **Skip**, and link the calendar `externalId` to the existing assignment without creating a duplicate record.
- **Remembering Skipped and Deleted Items (Note 10)**:
  - Skipped event UIDs and deleted imported items (`deleteAssignment` / `deleteClassMeeting`) are saved in `localStorage` under `populi_ignored_uids`.
  - On future re-imports, previously ignored items default to **Skip**.
  - `populi_ignored_uids` is included in Version 3 JSON backups.
- **In-Place Re-import Updates (Note 11)**:
  - Re-importing a calendar file only updates an assignment's `dueDate` (recording `previousDueDate` and setting `lastChanged` timestamp), and a class meeting's `days`, `startTime`, `endTime`, and `location`.
  - Never overwrites custom titles, courses, or `planned` checkbox state.
  - Existing items no longer in the file remain untouched.
- **Baseline Detection (Note 12)**:
  - Baseline import is detected strictly by verifying that `no stored assignment or class meeting has source === "ics"`.
  - On baseline import, `firstSeen` and `lastChanged` are set to `null` so no false "New" or "Due date changed" badges appear.
  - On subsequent imports, newly added assignments receive a `firstSeen` timestamp, and shifted due dates receive a `lastChanged` timestamp.
- **Pre-Save Confirmation Screen**:
  - Displays a full breakdown before committing anything to storage:
    - New courses to create (with color swatches).
    - Class meetings to add and update (with exact day/time shifts).
    - Assignments to add and due date changes highlighted.
    - Safety and preservation metrics (linked duplicates, untouched missing items, remembered skips).
  - Navigation options: **Back to Preview** (preserves all selections), **Cancel** (discards import), and **Confirm and Save**.
  - Redraws immediately through `renderApp()`.

---

## 🧪 How to Test Stage 2 (Calendar Map & Import)

### Test 1: Open Dialog & Paste Sample Calendar Data
1. Open `index.html` in your web browser.
2. In the top bar, click the **Courses** tab (or **Schedule** tab) and click **Import Calendar**.
3. Paste the following calendar snippet containing one class lecture, one chapel series, and one assignment:
   ```text
   BEGIN:VCALENDAR
   VERSION:2.0
   PRODID:-//Populi//Calendar//EN
   BEGIN:VEVENT
   UID:class-theo201-fall2026@populi.co
   SUMMARY:THEO 201: Systematic Theology I
   DTSTART:20261013T090000
   DTEND:20261013T101500
   RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6
   LOCATION:Chapel Hall 102
   END:VEVENT
   BEGIN:VEVENT
   UID:chapel-series-fall2026@populi.co
   SUMMARY:CHAP 100: Campus Chapel Gathering
   DTSTART:20261014T100000
   DTEND:20261014T110000
   RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=4
   LOCATION:Main Auditorium
   END:VEVENT
   BEGIN:VEVENT
   UID:assign-reading-theo201@populi.co
   SUMMARY:THEO 201: Reading Reflection 1
   DTSTART;VALUE=DATE:20261020
   LOCATION:Online
   END:VEVENT
   END:VCALENDAR
   ```
4. Observe the Preview UI:
   - **Course Mappings**: Displays detected courses `THEO 201` and `CHAP 100` mapped to `+ Create new course`.
   - **Table Rows**:
     - `THEO 201: Systematic Theology I` defaults to **Class meeting**.
     - `CHAP 100: Campus Chapel Gathering` defaults to **Class meeting**.
     - `THEO 201: Reading Reflection 1` defaults to **Assignment / due date**.

### Test 2: Repeating Event Mapped to Assignment (Note 8)
1. On the row for `CHAP 100: Campus Chapel Gathering`, change the action dropdown from **Class meeting** to **Assignment / due date**.
2. Click the **Review & Import...** button at the bottom:
   - The confirmation summary appears.
   - Headline displays: *"Import 1 class meeting and 5 assignments, create 2 courses"*.
   - In the Assignments section, observe that `CHAP 100: Campus Chapel Gathering` was expanded into 4 individual assignments (one for each Wednesday in the series).
3. Click **Back to Preview**:
   - Verify all your course mappings and action choices were remembered.

### Test 3: Baseline Import & Badge Verification (Note 12)
1. Click **Review & Import...** again, then click **Confirm and Save**:
   - The dialog closes and `renderApp()` redraws the page.
2. Check the **Courses** tab:
   - Both `THEO 201` and `CHAP 100` have been created with distinct palette colors.
3. Check the **Schedule** tab:
   - `THEO 201` appears on Tuesday and Thursday from 9:00 AM to 10:15 AM in `Chapel Hall 102`.
4. Check the **Planner** tab:
   - The assignments for `THEO 201` and `CHAP 100` are displayed.
   - Notice that **no "New" badges appear** because this was the initial baseline import!

### Test 4: Duplicate Detection & Linking (Note 9)
1. Open the Calendar Import dialog again and paste the same calendar text as Test 1.
2. In the preview table:
   - Notice that `THEO 201: Reading Reflection 1` now displays the badge **Already in your planner** and its action default is set to **Skip**.
3. Click **Review & Import...**:
   - The summary indicates: *"1 assignment(s) already in your planner were linked to calendar IDs without creating duplicates."*

### Test 5: In-Place Due Date & Class Time Shift on Re-Import (Note 11)
1. In the Planner, check the checkbox on one `CHAP 100` assignment to mark it as **Planned**, and rename `THEO 201: Reading Reflection 1` to `THEO 201: Reading Reflection 1 (Finished Draft)`.
2. Open the Calendar Import dialog and paste a modified calendar where the due date and class time shifted:
   ```text
   BEGIN:VCALENDAR
   VERSION:2.0
   BEGIN:VEVENT
   UID:class-theo201-fall2026@populi.co
   SUMMARY:THEO 201: Systematic Theology I
   DTSTART:20261013T093000
   DTEND:20261013T104500
   RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6
   LOCATION:Room 205
   END:VEVENT
   BEGIN:VEVENT
   UID:assign-reading-theo201@populi.co
   SUMMARY:THEO 201: Reading Reflection 1
   DTSTART;VALUE=DATE:20261022
   LOCATION:Online
   END:VEVENT
   END:VCALENDAR
   ```
3. Set the action for `THEO 201: Reading Reflection 1` to **Assignment / due date** and click **Review & Import...**:
   - Review the confirmation screen:
     - Class Meetings: highlights time shift to `09:30 - 10:45` and location `Room 205`.
     - Assignments: highlights *"Changed due date: 'THEO 201: Reading Reflection 1 (Finished Draft)' was 2026-10-20 → now 2026-10-22"*.
4. Click **Confirm and Save**:
   - In the **Planner**: notice your custom title `(Finished Draft)` and planned checkbox remain intact, the due date updated to Oct 22, and a **"Due date changed"** badge is now visible!
   - In the **Schedule**: the meeting block moved to 9:30 AM – 10:45 AM in Room 205.

### Test 6: Remembering Deleted Items (Note 10)
1. In the Planner, delete one of the `CHAP 100` assignments.
2. In the browser Developer Tools console or Local Storage:
   - Check `localStorage.getItem("populi_ignored_uids")`: verify the deleted item's `externalId` is recorded.
3. Re-import the original calendar:
   - Notice the deleted item automatically defaults to **Skip** so it does not reappear unexpectedly.

---

## 📋 Additions: Select Mode & Bulk Delete (Part 1) and Cutoff Date (Part 2)

### 1. Select Mode & Bulk Delete (Planner Tab)
- **Select Toggle**: An accessible `Select` toggle button (`aria-pressed="false" / "true"`) in the Planner toolbar next to the course filter.
- **Card Selection Mode**:
  - Each card replaces its planned checkbox with a high-contrast selection checkbox.
  - Card Action buttons (Edit & Delete) are hidden.
  - Clicking anywhere on the card toggles selection.
  - Leaving select mode clears the selection and restores the standard view without affecting anything else.
- **Sticky Bottom Action Bar**:
  - Displays `N selected` (with `aria-live="polite"` announcements).
  - Quick action buttons: **Select all in view**, **Clear**, **Delete selected** (danger styling, disabled when 0 selected), and **Done**.
  - Adds dynamic bottom padding to the main column so cards are never obscured.
- **Header & Section Controls**:
  - Every section header (*Overdue*, *Today*, *This Week*, *Later*) gains a **Select all** link in select mode.
  - The *Overdue* section also features a prominent **Select all overdue** button.
  - All selection actions respect the active course filter.
- **In-Memory Selection State**:
  - Stored in a JavaScript `Set` of assignment IDs. Survives `renderApp()` redraws, tab switches, and filter changes. Non-existent IDs are automatically pruned on redraw.
- **Confirmation Modal**:
  - Displays the total count and a clear course breakdown (e.g. `Delete 23 assignments (THEO 201: 9, BIBL 110: 14)? You can undo for 10 seconds.`).
  - Safe backdrop click, Cancel button, and `Esc` key default to cancelling without changes.
- **Atomic Bulk Delete**:
  - `bulkDeleteAssignments(ids)` executes a single localStorage write.
  - Any deleted assignments possessing an `externalId` have their IDs recorded in `populi_ignored_uids` so future calendar re-imports do not re-import them.
- **10-Second Undo Toast**:
  - Displays a status bar: `"Deleted N assignments. Undo"` with `aria-live="polite"`.
  - Clicking **Undo** restores the assignments with identical state (including planned status and badges) and removes their external IDs from `populi_ignored_uids`.
  - If another bulk delete occurs within the 10-second window, the new one replaces the old undo.

### 2. Cutoff Date for Calendar Import
- **Cutoff Date Input & Today Button**:
  - Located in the calendar preview dialog: *"Don't import assignments due before:"* with a convenient **Today** button. Empty by default.
  - Strictly targets assignments (one-time, VTODO, and repeating events mapped to assignments per occurrence); **never** affects class meetings.
- **Per-Occurrence Expansion**:
  - Repeating events mapped to assignments check each occurrence date. Occurrences before the cutoff date are dropped.
- **Preview Indicators**:
  - Rows before the cutoff default to **Skip** with a subtle `"Before cutoff"` badge.
  - Users can still manually switch individual rows to **Assignment / due date**.
  - Changing the cutoff date updates defaults without overwriting manually modified rows.
- **Summary & Preservation**:
  - The confirm summary displays how many assignments were skipped by the cutoff.
  - Skipped items (including repeating occurrences in `UID#date` format) are stored in `populi_ignored_uids` on confirm.

---

## 🧪 Testing Walkthrough for Part 1 & Part 2

### Test 7: Select Mode, Course Filtering & Section Selection
1. Open the Planner tab with sample data loaded.
2. Click the **Select** button in the toolbar:
   - Notice the button switches to active (`aria-pressed="true"`).
   - Card checkboxes switch to selection mode, and Edit/Delete buttons hide.
   - The sticky action bar appears at the bottom displaying `0 selected`.
3. Click anywhere on two different cards:
   - Both cards highlight with border color and background tint, and the count updates to `2 selected`.
4. Click the **Select all** link in the "Today" section:
   - All cards in the Today section become selected.
5. In the Overdue section, click **Select all overdue**:
   - All overdue assignments become selected.
6. Change the course filter to `THEO 201`:
   - Click **Select all in view**: only `THEO 201` items in view are selected.
   - Switch back to `All Courses`: verify previously selected `THEO 201` items remain selected.

### Test 8: Bulk Delete Confirmation & 10-Second Undo Toast
1. With several assignments selected across multiple courses, click **Delete selected** in the bottom action bar.
2. Observe the Confirmation Dialog:
   - Verifies the exact count and course breakdown (e.g. `Delete 4 assignments (THEO 201: 2, BIBL 110: 2)? You can undo for 10 seconds.`).
   - Press `Esc` or click the Cancel button: dialog closes without deleting anything.
3. Click **Delete selected** again, and click **Delete**:
   - The items are removed from the Planner and calendar.
   - Select mode exits.
   - A bottom toast bar appears: `Deleted 4 assignments. Undo`.
4. Click **Undo**:
   - The 4 assignments are immediately restored to the exact sections and state they had previously!

### Test 9: Calendar Import Cutoff Date
1. Open the **Import Calendar** dialog and paste calendar events with past and future due dates (or use the sample text from Test 1).
2. Under "Don't import assignments due before:", click **Today** (or pick a future date):
   - Notice rows with dates before the cutoff receive the `"Before cutoff"` pill and default to **Skip**.
   - Class meeting rows are unaffected.
3. Manually change one "Before cutoff" row from **Skip** to **Assignment / due date**:
   - The row choice is preserved.
4. Click **Review & Import...**:
   - In the confirmation summary under *Safety & Preservation*, observe the line:
     `"X assignment(s) due before YYYY-MM-DD were skipped by the cutoff date and will be remembered."`
5. Click **Confirm and Save**:
   - Verify only assignments on or after the cutoff date (plus your manually overridden row) were added to the planner.
   - Verify `populi_ignored_uids` in localStorage contains the skipped UIDs.

### Test 10: Google Sign-In & Per-User Cloud Storage
1. **Local Mode Check**:
   - Open `index.html` while signed out.
   - Notice the top bar displays the **Sign in** button with the Google icon.
   - Notice the compact toolbar displays the **Local** sync status pill (`gray dot`).
   - Create, edit, or delete assignments, courses, and schedules: all operations continue to work locally and save to `localStorage`.
2. **First Sign-In & Migration Offer**:
   - Ensure you have some coursework created locally.
   - Click **Sign in** and complete Google authentication in the popup window.
   - On first sign-in into an empty cloud account, the modal dialog **"Save Coursework to Google Account"** appears, listing your exact local item counts.
   - Click **Upload to Cloud**: all local assignments, courses, and schedules are uploaded atomically into your Firestore collection.
   - Notice the sync indicator switches to **Cloud** (`green glowing dot`).
   - The user profile chip appears in the top bar with your Google avatar and display name.
3. **Cross-Tab & Real-Time Cloud Sync**:
   - Open a second browser tab or window to the same URL.
   - When signed in, any change made in Tab 1 (adding an assignment, marking an assignment planned, editing a course) syncs immediately to Tab 2 via Firestore `onSnapshot` listeners.
4. **Sign Out**:
   - Click **Sign out** in the header.
   - Real-time cloud listeners disconnect, and the app switches back to local guest mode without page reload.
5. **Delete My Cloud Data**:
   - Sign back in. Under **Data & Backup tools**, click the red **Delete My Cloud Data** button.
   - Confirm the deletion dialog: all cloud collections under your account (`users/{uid}`) are permanently erased.

---

## 🔒 Firebase Cloud Setup & Deployment

### 1. Enable Google Sign-In in Firebase Console
1. Go to [Firebase Console](https://console.firebase.google.com/) and open the **`populiplanner`** project.
2. In the left navigation, open **Authentication** -> **Sign-in method**.
3. Enable **Google** as a sign-in provider and configure your support email.
4. Under **Authorized domains**, ensure `localhost`, `127.0.0.1`, and your Firebase Hosting domains (`populiplanner.web.app`, `populiplanner.firebaseapp.com`) are listed.

### 2. Enable Cloud Firestore
1. In the left navigation, open **Firestore Database** -> **Create database**.
2. Select your preferred database location (e.g. `nam5` or `us-central1`).
3. Start in **Production mode** (security rules will be deployed from `firestore.rules`).

### 3. Add Web App Credentials to `firebase-config.js`
1. Go to **Project Settings** (gear icon) -> **General** -> scroll down to **Your apps**.
2. Copy the `firebaseConfig` object into `firebase-config.js` (keeping public web client identifiers only — never commit private service account keys).

> **iOS Standalone Sign-In Note (`authDomain`)**: `firebase-config.js` currently uses `"populiplanner.firebaseapp.com"`. Because mobile standalone PWA sign-in uses redirect authentication (`signInWithRedirect`), cross-origin third-party storage partitioning in Safari may affect redirect sign-in on some iOS versions unless `/__/auth/` hosting proxy or a matching hosting `authDomain` is configured. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) and [TESTING.md](TESTING.md).

### 4. Verify & Release
Use the release script instead of running deploy directly so version metadata stays in sync with Git:
```bash
npm run check     # Scan for duplicate top-level script declarations
npm run smoke     # Run real-browser headless Chrome smoke tests
npm run release   # Check Git sync, run check + smoke, write version.json & sw-version.js, deploy hosting, verify live version.json
```
To also deploy Firestore security rules (when `firestore.rules` changed):
```bash
node scripts/release.mjs --with-rules
```

> **Windows Terminal Note (`firebase.cmd` vs. `firebase.js`)**: This folder contains the browser module `firebase.js`. In Windows Command Prompt (`cmd.exe`), running bare `firebase deploy` or `firebase serve` searches the current folder before `PATH` and opens `firebase.js` in Windows Script Host with an error. Run releases/CLI commands from **PowerShell**, or invoke **`firebase.cmd`** (or `npx firebase-tools`) explicitly. `scripts/release.mjs` automatically uses `firebase.cmd` on Windows.

---

## 📚 Additional Documentation
- [TESTING.md](TESTING.md) — Automated checks and manual desktop/mobile release checklist.
- [KNOWN_ISSUES.md](KNOWN_ISSUES.md) — Known limitations and browser/Firebase caveats.
- [FUTURE_WORK.md](FUTURE_WORK.md) — Deliberately deferred post-freeze roadmap ideas.
- [CHANGELOG.md](CHANGELOG.md) — Release and stage history.

