# Future Work (Post-Freeze Ideas)

These items were intentionally excluded from the v1 feature freeze to keep the app simple, fast, and reliable:

- **Optional Theme & Preference Sync**: Syncing chosen theme (`populi_theme`), XP toggle (`populi_show_xp`), and XP start date across signed-in devices via Firestore `settings/app`.
- **Same-Origin Auth Handler / `authDomain` Alignment**: Configuring `/__/auth/` rewrite or updating `authDomain` to `populiplanner.web.app` + Google OAuth authorized redirect URI for smoother iOS standalone PWA login.
- **Automated Populi `.ics` Refresh / Reminders**: Notification scheduling, due-date push reminders, or direct server-assisted calendar polling (not present in current client-only architecture).
- **Custom Artwork Icons**: Replacing generated placeholder PNG/ICO assets under `icons/` and `favicon.ico`.
- **Direct Bug Report Endpoint**: Configuring `REPORT_EMAIL` or `REPORT_FORM_URL` in `report.js` (or an optional serverless endpoint) so users can submit sanitized bug reports in one click without copying.
- **Additional Gamification**: Streaks, milestones, or study timers (kept out of scope for v1).
