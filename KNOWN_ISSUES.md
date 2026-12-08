# Known Issues & Caveats

1. **iOS Standalone PWA Redirect Sign-In (`authDomain`)**:
   - Standalone home-screen PWAs on iOS and browsers that block popups use `signInWithRedirect` in `firebase.js`.
   - `firebase-config.js` sets `authDomain: "populiplanner.firebaseapp.com"`, which differs from `populiplanner.web.app`. Under strict third-party cookie / ITP rules on iOS Safari, cross-origin `/__/auth/handler` redirects can lose OAuth session state unless users sign in via Safari directly or `authDomain` is aligned with hosting/reverse-proxy configuration.

2. **Issue Report Delivery Channels (`report.js`)**:
   - In `report.js`, `REPORT_EMAIL` and `REPORT_FORM_URL` default to empty strings `""`. Until one or both are filled in, only **Copy report** appears in the Report an Issue dialog (which copies a privacy-sanitized plain-text report to the clipboard).

3. **Client-Side Auth Account Deletion (`auth/requires-recent-login`)**:
   - When deleting cloud data from **Delete My Cloud Data**, Firestore coursework and user documents are deleted first. Attempting `deleteUser(auth.currentUser)` on an older login session throws `auth/requires-recent-login`; in that case the app informs the user clearly and signs out after erasing cloud coursework.

4. **Blocked `firestore.googleapis.com` / Ad-Blockers**:
   - Privacy extensions or firewall rules that block `firestore.googleapis.com` prevent cloud sync. The app stops the loading skeleton within 8 seconds (or immediately on block error) and surfaces a dismissible fallback banner showing local device data.

5. **Placeholder App Icons**:
   - `icons/icon-192.png`, `icons/icon-192-maskable.png`, `icons/icon-512.png`, `icons/icon-512-maskable.png`, `icons/apple-touch-icon.png`, and `favicon.ico` are functional generated placeholders that can be swapped with branded artwork anytime without code changes.
