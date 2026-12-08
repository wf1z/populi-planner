// ============================================================================
// POPULI PLANNER - FIREBASE INITIALIZATION & CLOUD DATA LAYER
// ============================================================================

(function () {
  // 1. FIREBASE CONFIGURATION
  // Configuration is maintained in firebase-config.js.
  const firebaseConfig = (typeof window !== "undefined" && window.firebaseConfig) ? window.firebaseConfig : {
    apiKey: "YOUR_API_KEY_HERE",
    authDomain: "populiplanner.firebaseapp.com",
    projectId: "populiplanner",
    storageBucket: "populiplanner.firebasestorage.app",
    messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
    appId: "YOUR_APP_ID"
  };

  // Validates whether the developer has replaced the placeholder config.
  function isFirebaseConfigured() {
    if (typeof window !== "undefined" && typeof window.isFirebaseConfigured === "function") {
      return window.isFirebaseConfigured();
    }
    return Boolean(
      firebaseConfig.apiKey &&
      firebaseConfig.apiKey !== "YOUR_API_KEY_HERE" &&
      firebaseConfig.projectId &&
      firebaseConfig.projectId !== "YOUR_PROJECT_ID"
    );
  }

  // Module references populated once loaded dynamically from Google CDN
let fbApp = null;
let fbAuth = null;
let fbFirestore = null;

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

let authStateListeners = [];
let currentUser = null;
let initPromise = null;
let lastCloudCheckError = false;

/**
 * Dynamically imports and initializes Firebase SDK modules from CDN.
 * Safely handles unconfigured state and offline environments.
 */
async function initFirebase() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // If running on local file:// protocol, warn that OAuth cannot complete
    if (window.location.protocol === "file:") {
      console.info(
        "%c[Populi Planner]%c Running from local file:// URL. Google Sign-In requires HTTP/HTTPS. Serve via PowerShell ('firebase serve') or 'firebase.cmd serve' on Windows.",
        "color: #e0b8c8; font-weight: bold;",
        "color: inherit;"
      );
    }

    // If config has placeholders, operate in local guest mode
    if (!isFirebaseConfigured()) {
      console.info(
        "%c[Populi Planner]%c Firebase is running in unconfigured mode. Paste your config into firebase.js to enable Google Sign-in and Cloud sync.",
        "color: #e0b8c8; font-weight: bold;",
        "color: inherit;"
      );
      return false;
    }

    try {
      const [appMod, authMod, firestoreMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js")
      ]);

      fbApp = appMod;
      fbAuth = authMod;
      fbFirestore = firestoreMod;

      app = fbApp.getApps().length === 0 ? fbApp.initializeApp(firebaseConfig) : fbApp.getApp();
      auth = fbAuth.getAuth(app);
      db = fbFirestore.getFirestore(app);
      googleProvider = new fbAuth.GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: "select_account" });

      // Process any pending mobile/PWA OAuth redirect result on startup
      try {
        const redirectResult = await fbAuth.getRedirectResult(auth);
        if (redirectResult && redirectResult.user) {
          await saveUserProfile(redirectResult.user);
        }
      } catch (redirectErr) {
        console.warn("Firebase redirect result warning:", redirectErr);
      }

      // Subscribe to auth state changes and notify registered listeners
      fbAuth.onAuthStateChanged(auth, user => {
        currentUser = user;
        authStateListeners.forEach(cb => {
          try {
            cb(user);
          } catch (e) {
            console.error("Auth state listener error:", e);
          }
        });
      });

      return true;
    } catch (initErr) {
      console.warn("Could not load or initialize Firebase modules:", initErr);
      return false;
    }
  })();

  return initPromise;
}

// 2. AUTHENTICATION HELPERS

/**
 * Initiates Google Sign-In with a popup.
 * Translates low-level errors into beginner-friendly, actionable messages.
 */
function isStandaloneIOS() {
  try {
    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent || "");
    return Boolean(isStandalone && isIOS);
  } catch (e) {
    return false;
  }
}

async function signInWithGoogle() {
  if (window.location.protocol === "file:") {
    const fileErr = new Error(
      "Google Sign-In Cannot Run on Local Files (file://)\n\n" +
      "Browsers and Google OAuth block sign-in on local 'file://' addresses.\n\n" +
      "To test Google Sign-In:\n" +
      "1. Run 'firebase.cmd serve' (or 'firebase serve' in PowerShell) from your terminal and open http://localhost:5000\n" +
      "2. Or deploy to Firebase Hosting with 'npm run release' and open your web app URL."
    );
    fileErr.code = "auth/file-protocol-unsupported";
    throw fileErr;
  }

  if (!isFirebaseConfigured()) {
    const configErr = new Error(
      "Firebase Configuration Missing:\n\n" +
      "To enable Google Sign-In and Cloud Storage:\n" +
      "1. Open firebase.js in your editor.\n" +
      "2. Replace the placeholder apiKey, appId, and projectId in firebaseConfig with your web app settings from the Firebase Console (Project Settings > General > Your apps)."
    );
    configErr.code = "auth/not-configured";
    throw configErr;
  }

  const ready = await initFirebase();
  if (!ready || !auth || !googleProvider || !fbAuth) {
    throw new Error(
      "Firebase modules could not be loaded from CDN. Please check your internet connection."
    );
  }

  if (isStandaloneIOS()) {
    await fbAuth.signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const result = await fbAuth.signInWithPopup(auth, googleProvider);
    if (result && result.user) {
      await saveUserProfile(result.user);
    }
    return result.user;
  } catch (err) {
    if (
      err &&
      (err.code === "auth/popup-blocked" ||
        err.code === "auth/operation-not-supported-in-this-environment" ||
        err.code === "auth/web-storage-unsupported")
    ) {
      await fbAuth.signInWithRedirect(auth, googleProvider);
      return null;
    }
    if (err.code === "auth/popup-closed-by-user") {
      const friendlyErr = new Error("Sign-in popup was closed before completion.");
      friendlyErr.code = err.code;
      throw friendlyErr;
    }
    if (err.code === "auth/network-request-failed") {
      const friendlyErr = new Error("Network connection error. Please check your internet connection.");
      friendlyErr.code = err.code;
      throw friendlyErr;
    }
    if (err.code === "auth/unauthorized-domain") {
      const friendlyErr = new Error(
        "Domain not authorized in Firebase Console: Add '" + window.location.hostname + "' under Firebase Console -> Authentication -> Settings -> Authorized domains."
      );
      friendlyErr.code = err.code;
      throw friendlyErr;
    }
    throw err;
  }
}

/**
 * Signs out the currently authenticated user.
 */
async function signOutUser() {
  if (!auth || !fbAuth) return;
  await fbAuth.signOut(auth);
}

/**
 * Returns the currently signed-in user object, or null.
 */
function getCurrentUser() {
  return auth ? auth.currentUser : null;
}

/**
 * Listens for auth state changes (sign in, sign out, token refresh).
 * @param {Function} callback - Function called with (user)
 * @returns {Function} Unsubscribe function
 */
function onAuthChange(callback) {
  if (typeof callback !== "function") return () => {};
  authStateListeners.push(callback);

  // If already authenticated or checked, invoke immediately
  if (currentUser) {
    callback(currentUser);
  }

  return () => {
    authStateListeners = authStateListeners.filter(cb => cb !== callback);
  };
}

// 3. USER PROFILE HELPERS

/**
 * Records or updates the user profile document at `users/{uid}`.
 * Only saves displayName, photoURL, email, and timestamps.
 */
async function saveUserProfile(user) {
  if (!user || !user.uid) return;
  await initFirebase();
  if (!db || !fbFirestore) return;

  const userRef = fbFirestore.doc(db, "users", user.uid);
  const profileData = {
    displayName: user.displayName || "User",
    photoURL: user.photoURL || null,
    email: user.email || null,
    lastLoginAt: fbFirestore.serverTimestamp()
  };

  try {
    await fbFirestore.setDoc(userRef, { profile: profileData }, { merge: true });
  } catch (err) {
    console.warn("Could not save user profile:", err);
  }
}

// 4. CLOUD DATA CHECK & LOAD HELPERS

/**
 * Checks whether the user already has data in Firestore.
 * Used during first sign-in to decide whether to prompt for local data upload.
 */
async function checkCloudHasData(uid) {
  lastCloudCheckError = false;
  if (!uid) return false;
  const ready = await initFirebase();
  if (!ready || !db || !fbFirestore) {
    lastCloudCheckError = true;
    return false;
  }

  try {
    const coursesSnap = await fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "courses"));
    if (!coursesSnap.empty) return true;

    const assignmentsSnap = await fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "assignments"));
    if (!assignmentsSnap.empty) return true;

    const classesSnap = await fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "classes"));
    if (!classesSnap.empty) return true;

    return false;
  } catch (err) {
    lastCloudCheckError = true;
    console.error("Error checking cloud data status:", err);
    return false;
  }
}

/**
 * Fetches all courses, assignments, classes, and settings for a user once.
 */
async function loadAllUserData(uid) {
  if (!uid) {
    return { courses: [], assignments: [], classes: [], ignoredUIDs: [] };
  }
  await initFirebase();
  if (!db || !fbFirestore) {
    return { courses: [], assignments: [], classes: [], ignoredUIDs: [] };
  }

  const [coursesSnap, assignmentsSnap, classesSnap, settingsDoc] = await Promise.all([
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "courses")),
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "assignments")),
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "classes")),
    fbFirestore.getDoc(fbFirestore.doc(db, "users", uid, "settings", "app"))
  ]);

  const courses = [];
  coursesSnap.forEach(d => courses.push(d.data()));

  const assignments = [];
  assignmentsSnap.forEach(d => assignments.push(d.data()));

  const classes = [];
  classesSnap.forEach(d => classes.push(d.data()));

  let ignoredUIDs = [];
  if (settingsDoc.exists() && Array.isArray(settingsDoc.data().ignoredUIDs)) {
    ignoredUIDs = settingsDoc.data().ignoredUIDs;
  }

  return { courses, assignments, classes, ignoredUIDs };
}

/**
 * Subscribes to real-time changes across courses, assignments, classes,
 * and settings for the signed-in user via `onSnapshot`.
 * @returns {Function} Function to detach all active listeners on sign-out.
 */
function subscribeToUserData(uid, onDataUpdate, onError) {
  if (!uid) return () => {};

  let currentCourses = [];
  let currentAssignments = [];
  let currentClasses = [];
  let currentIgnoredUIDs = [];

  let coursesLoaded = false;
  let assignmentsLoaded = false;
  let classesLoaded = false;
  let settingsLoaded = false;

  let coursesFromCache = true;
  let assignmentsFromCache = true;
  let classesFromCache = true;
  let settingsFromCache = true;

  let unsubCourses = () => {};
  let unsubAssignments = () => {};
  let unsubClasses = () => {};
  let unsubSettings = () => {};

  function notifyIfReady() {
    if (coursesLoaded && assignmentsLoaded && classesLoaded && settingsLoaded) {
      const fromCacheOnly = coursesFromCache && assignmentsFromCache && classesFromCache && settingsFromCache;
      onDataUpdate({
        courses: [...currentCourses],
        assignments: [...currentAssignments],
        classes: [...currentClasses],
        ignoredUIDs: [...currentIgnoredUIDs],
        _fromCacheOnly: fromCacheOnly
      });
    }
  }

  initFirebase().then(ready => {
    if (!ready || !db || !fbFirestore) {
      if (onError) onError(new Error("Cloud storage is currently unreachable."));
      return;
    }

    unsubCourses = fbFirestore.onSnapshot(
      fbFirestore.collection(db, "users", uid, "courses"),
      snapshot => {
        currentCourses = [];
        snapshot.forEach(d => currentCourses.push(d.data()));
        coursesFromCache = Boolean(snapshot.metadata && snapshot.metadata.fromCache);
        coursesLoaded = true;
        notifyIfReady();
      },
      err => {
        console.error("Firestore courses listener error:", err);
        if (onError) onError(err);
      }
    );

    unsubAssignments = fbFirestore.onSnapshot(
      fbFirestore.collection(db, "users", uid, "assignments"),
      snapshot => {
        currentAssignments = [];
        snapshot.forEach(d => currentAssignments.push(d.data()));
        assignmentsFromCache = Boolean(snapshot.metadata && snapshot.metadata.fromCache);
        assignmentsLoaded = true;
        notifyIfReady();
      },
      err => {
        console.error("Firestore assignments listener error:", err);
        if (onError) onError(err);
      }
    );

    unsubClasses = fbFirestore.onSnapshot(
      fbFirestore.collection(db, "users", uid, "classes"),
      snapshot => {
        currentClasses = [];
        snapshot.forEach(d => currentClasses.push(d.data()));
        classesFromCache = Boolean(snapshot.metadata && snapshot.metadata.fromCache);
        classesLoaded = true;
        notifyIfReady();
      },
      err => {
        console.error("Firestore classes listener error:", err);
        if (onError) onError(err);
      }
    );

    unsubSettings = fbFirestore.onSnapshot(
      fbFirestore.doc(db, "users", uid, "settings", "app"),
      docSnap => {
        if (docSnap.exists() && Array.isArray(docSnap.data().ignoredUIDs)) {
          currentIgnoredUIDs = docSnap.data().ignoredUIDs;
        } else {
          currentIgnoredUIDs = [];
        }
        settingsFromCache = Boolean(docSnap.metadata && docSnap.metadata.fromCache);
        settingsLoaded = true;
        notifyIfReady();
      },
      err => {
        console.error("Firestore settings listener error:", err);
        if (onError) onError(err);
      }
    );
  });

  return function unsubscribeAll() {
    unsubCourses();
    unsubAssignments();
    unsubClasses();
    unsubSettings();
  };
}

// 5. INDIVIDUAL CLOUD MUTATIONS & ERROR REPORTING

/**
 * Centrally handles Firestore errors and surfaces user-visible toast notifications,
 * especially for security permission-denied events.
 */
function handleFirestoreError(err, operationContext = "cloud operation") {
  console.error(`Firestore error during ${operationContext}:`, err);
  if (typeof window !== "undefined" && typeof window.showAuthToast === "function") {
    if (err && (err.code === "permission-denied" || (err.message && err.message.toLowerCase().includes("permission")))) {
      window.showAuthToast(`Firestore Permission Denied: Access denied while ${operationContext}.`, "error", 7000);
    } else if (err && err.message) {
      window.showAuthToast(`Cloud Error (${operationContext}): ${err.message}`, "error", 5000);
    }
  }
}

async function saveCourseToCloud(uid, course) {
  if (!uid || !course || !course.id) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.setDoc(fbFirestore.doc(db, "users", uid, "courses", course.id), course);
  } catch (err) {
    handleFirestoreError(err, "saving course");
  }
}

async function deleteCourseFromCloud(uid, courseId) {
  if (!uid || !courseId) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.deleteDoc(fbFirestore.doc(db, "users", uid, "courses", courseId));
  } catch (err) {
    handleFirestoreError(err, "deleting course");
  }
}

async function saveAssignmentToCloud(uid, assignment) {
  if (!uid || !assignment || !assignment.id) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.setDoc(fbFirestore.doc(db, "users", uid, "assignments", assignment.id), assignment);
  } catch (err) {
    handleFirestoreError(err, "saving assignment");
  }
}

async function deleteAssignmentFromCloud(uid, assignmentId) {
  if (!uid || !assignmentId) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.deleteDoc(fbFirestore.doc(db, "users", uid, "assignments", assignmentId));
  } catch (err) {
    handleFirestoreError(err, "deleting assignment");
  }
}

async function bulkArchiveAssignmentsInCloud(uid, assignmentIds, archivedAt) {
  if (!uid || !assignmentIds || assignmentIds.length === 0) return;
  await initFirebase();
  if (!db || !fbFirestore) return;

  const chunkSize = 450;
  try {
    for (let i = 0; i < assignmentIds.length; i += chunkSize) {
      const chunk = assignmentIds.slice(i, i + chunkSize);
      const batch = fbFirestore.writeBatch(db);
      chunk.forEach(id => {
        batch.set(
          fbFirestore.doc(db, "users", uid, "assignments", id),
          { archived: true, archivedAt: archivedAt },
          { merge: true }
        );
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, "bulk archiving assignments");
  }
}

async function bulkRestoreAssignmentsInCloud(uid, assignmentIds) {
  if (!uid || !assignmentIds || assignmentIds.length === 0) return;
  await initFirebase();
  if (!db || !fbFirestore) return;

  const chunkSize = 450;
  try {
    for (let i = 0; i < assignmentIds.length; i += chunkSize) {
      const chunk = assignmentIds.slice(i, i + chunkSize);
      const batch = fbFirestore.writeBatch(db);
      chunk.forEach(id => {
        batch.set(
          fbFirestore.doc(db, "users", uid, "assignments", id),
          { archived: false, archivedAt: null, completed: false, planned: false },
          { merge: true }
        );
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, "bulk restoring assignments");
  }
}

async function bulkDeleteAssignmentsFromCloud(uid, assignmentIds) {
  if (!uid || !assignmentIds || assignmentIds.length === 0) return;
  await initFirebase();
  if (!db || !fbFirestore) return;

  const chunkSize = 450;
  try {
    for (let i = 0; i < assignmentIds.length; i += chunkSize) {
      const chunk = assignmentIds.slice(i, i + chunkSize);
      const batch = fbFirestore.writeBatch(db);
      chunk.forEach(id => {
        batch.delete(fbFirestore.doc(db, "users", uid, "assignments", id));
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, "bulk deleting assignments");
  }
}

async function saveClassMeetingToCloud(uid, classMeeting) {
  if (!uid || !classMeeting || !classMeeting.id) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.setDoc(fbFirestore.doc(db, "users", uid, "classes", classMeeting.id), classMeeting);
  } catch (err) {
    handleFirestoreError(err, "saving class meeting");
  }
}

async function deleteClassMeetingFromCloud(uid, classId) {
  if (!uid || !classId) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.deleteDoc(fbFirestore.doc(db, "users", uid, "classes", classId));
  } catch (err) {
    handleFirestoreError(err, "deleting class meeting");
  }
}

async function saveSettingsToCloud(uid, settings) {
  if (!uid) return;
  await initFirebase();
  if (!db || !fbFirestore) return;
  try {
    await fbFirestore.setDoc(fbFirestore.doc(db, "users", uid, "settings", "app"), settings, { merge: true });
  } catch (err) {
    handleFirestoreError(err, "saving settings");
  }
}

// 6. BULK UPLOAD & "DELETE MY DATA" HELPERS

async function uploadLocalDataToCloud(uid, data) {
  if (!uid) return;
  await initFirebase();
  if (!db || !fbFirestore) return;

  const { courses = [], assignments = [], classes = [], ignoredUIDs = [] } = data;
  const operations = [];

  courses.forEach(c => {
    operations.push({
      ref: fbFirestore.doc(db, "users", uid, "courses", c.id),
      data: c
    });
  });

  assignments.forEach(a => {
    operations.push({
      ref: fbFirestore.doc(db, "users", uid, "assignments", a.id),
      data: a
    });
  });

  classes.forEach(m => {
    operations.push({
      ref: fbFirestore.doc(db, "users", uid, "classes", m.id),
      data: m
    });
  });

  operations.push({
    ref: fbFirestore.doc(db, "users", uid, "settings", "app"),
    data: {
      ignoredUIDs: ignoredUIDs,
      dataVersion: "3",
      uploadedAt: fbFirestore.serverTimestamp()
    }
  });

  const chunkSize = 450;
  for (let i = 0; i < operations.length; i += chunkSize) {
    const chunk = operations.slice(i, i + chunkSize);
    const batch = fbFirestore.writeBatch(db);
    chunk.forEach(op => {
      batch.set(op.ref, op.data);
    });
    await batch.commit();
  }
}

async function deleteUserCloudData(uid, onProgress) {
  if (!uid) return;
  const report = typeof onProgress === "function" ? onProgress : function () {};
  await initFirebase();
  if (!db || !fbFirestore) return;

  report("Reading cloud coursework records...");
  const [coursesSnap, assignmentsSnap, classesSnap] = await Promise.all([
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "courses")),
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "assignments")),
    fbFirestore.getDocs(fbFirestore.collection(db, "users", uid, "classes"))
  ]);

  const deleteRefs = [];
  coursesSnap.forEach(d => deleteRefs.push(d.ref));
  assignmentsSnap.forEach(d => deleteRefs.push(d.ref));
  classesSnap.forEach(d => deleteRefs.push(d.ref));
  deleteRefs.push(fbFirestore.doc(db, "users", uid, "settings", "app"));
  deleteRefs.push(fbFirestore.doc(db, "users", uid));

  const total = deleteRefs.length;
  const chunkSize = 450;
  for (let i = 0; i < total; i += chunkSize) {
    const chunk = deleteRefs.slice(i, i + chunkSize);
    const completedAfterChunk = Math.min(i + chunk.length, total);
    report(`Deleting cloud records (${completedAfterChunk} of ${total})...`);
    const batch = fbFirestore.writeBatch(db);
    chunk.forEach(ref => batch.delete(ref));
    await batch.commit();
  }
  report("Cloud coursework records deleted.");
}

async function deleteAuthAccount() {
  await initFirebase();
  if (!auth || !fbAuth || !auth.currentUser) {
    return { deleted: false, reason: "no_user" };
  }
  try {
    await fbAuth.deleteUser(auth.currentUser);
    return { deleted: true };
  } catch (err) {
    if (err && err.code === "auth/requires-recent-login") {
      return { deleted: false, reason: "requires-recent-login", error: err };
    }
    throw err;
  }
}

// 7. EXPOSE TO WINDOW FOR SEAMLESS SCRIPT INTEGRATION
// Instantly exposes window.PlannerFirebase synchronously so all application
// scripts (storage.js, auth.js, app.js) have immediate access without delays.
window.PlannerFirebase = {
  isConfigured: isFirebaseConfigured,
  init: initFirebase,
  get auth() {
    return auth;
  },
  get db() {
    return db;
  },
  signInWithGoogle,
  signOutUser,
  getCurrentUser,
  onAuthChange,
  saveUserProfile,
  checkCloudHasData,
  hadLastCloudCheckError: () => lastCloudCheckError,
  loadAllUserData,
  subscribeToUserData,
  saveCourseToCloud,
  deleteCourseFromCloud,
  saveAssignmentToCloud,
  deleteAssignmentFromCloud,
  bulkArchiveAssignmentsInCloud,
  bulkRestoreAssignmentsInCloud,
  bulkDeleteAssignmentsFromCloud,
  saveClassMeetingToCloud,
  deleteClassMeetingFromCloud,
  saveSettingsToCloud,
  uploadLocalDataToCloud,
  deleteUserCloudData,
  deleteAuthAccount
};

// Auto-initialize in background if running over HTTP/HTTPS and credentials exist
if (typeof window !== "undefined" && window.location && window.location.protocol !== "file:" && isFirebaseConfigured()) {
  initFirebase();
}
})();
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   