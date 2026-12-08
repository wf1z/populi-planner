// ============================================================================
// POPULI PLANNER ESSENTIALS (essentials.js)
// Signed-out local-data safety banner + Global sanitized error buffer & toast.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  const MAX_RECENT_ERRORS = 10;
  const DISMISS_SESSION_KEY = 'populi_signedout_banner_dismissed';
  const ERROR_TOAST_COOLDOWN_MS = 8000;

  const recentErrors = [];
  let lastToastTimestamp = 0;
  let errorToastTimer = null;
  let listenersAttached = false;

  function isUserSignedIn() {
    try {
      if (window.PlannerFirebase && typeof window.PlannerFirebase.getCurrentUser === 'function') {
        if (window.PlannerFirebase.getCurrentUser()) return true;
      }
    } catch (e) {}
    const userProfile = document.getElementById('auth-user-profile');
    if (userProfile && userProfile.style.display && userProfile.style.display !== 'none') {
      return true;
    }
    return false;
  }

  function hasAnyPlannerData() {
    try {
      const courses = typeof getStoredCourses === 'function' ? getStoredCourses() : [];
      const assignments = typeof getStoredAssignments === 'function' ? getStoredAssignments() : [];
      const classes = typeof getStoredClasses === 'function' ? getStoredClasses() : [];
      return (
        (Array.isArray(courses) && courses.length > 0) ||
        (Array.isArray(assignments) && assignments.length > 0) ||
        (Array.isArray(classes) && classes.length > 0)
      );
    } catch (e) {
      return false;
    }
  }

  function isBannerDismissed() {
    try {
      return sessionStorage.getItem(DISMISS_SESSION_KEY) === 'true';
    } catch (e) {
      return false;
    }
  }

  function dismissSignedOutBanner() {
    try {
      sessionStorage.setItem(DISMISS_SESSION_KEY, 'true');
    } catch (e) {}
    const banner = document.getElementById('signedout-warning-banner');
    if (banner) {
      banner.style.display = 'none';
    }
  }

  function updateSignedOutBanner() {
    const banner = document.getElementById('signedout-warning-banner');
    if (!banner) return;

    const signedIn = isUserSignedIn();
    if (signedIn) {
      banner.style.display = 'none';
      return;
    }

    const shouldShow = hasAnyPlannerData() && !isBannerDismissed();
    banner.style.display = shouldShow ? 'flex' : 'none';
  }

  function sanitizeText(raw) {
    if (raw == null) return 'Unknown error';
    let text = String(raw);
    // Strip URL query strings and hash fragments
    text = text.replace(/(https?:\/\/[^\s?#]+)\?[^\s]*/gi, '$1?[redacted]');
    text = text.replace(/(https?:\/\/[^\s#]+)#[^\s]*/gi, '$1');
    // Mask email addresses
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
    // Mask bearer/api tokens or long hex/uid strings (>=20 chars alphanumeric)
    text = text.replace(/\b(Bearer|AIza)[A-Za-z0-9._-]+\b/gi, '[token]');
    text = text.replace(/([?&](?:key|token|code|uid|email|secret)=)[^&\s]+/gi, '$1[redacted]');
    text = text.replace(/\s+/g, ' ').trim();
    if (text.length > 220) {
      text = text.slice(0, 217) + '...';
    }
    return text || 'Unknown error';
  }

  function sanitizeFileName(rawFile) {
    if (!rawFile || typeof rawFile !== 'string') return '';
    let clean = rawFile.split('?')[0].split('#')[0].trim();
    try {
      if (/^https?:\/\//i.test(clean)) {
        const u = new URL(clean);
        clean = u.pathname || '';
      }
    } catch (e) {}
    const parts = clean.split('/').filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : clean;
  }

  function recordError(entry) {
    const safeEntry = {
      message: sanitizeText(entry && entry.message),
      file: sanitizeFileName(entry && entry.file),
      line: Number.isFinite(Number(entry && entry.line)) ? Number(entry.line) : null,
      time: (entry && entry.time) || new Date().toISOString()
    };

    recentErrors.push(safeEntry);
    while (recentErrors.length > MAX_RECENT_ERRORS) {
      recentErrors.shift();
    }

    showSafetyToast();
    return safeEntry;
  }

  function getRecentErrors() {
    return recentErrors.map(item => ({
      message: item.message,
      file: item.file,
      line: item.line,
      time: item.time
    }));
  }

  function clearRecentErrors() {
    recentErrors.length = 0;
  }

  function hideSafetyToast() {
    const toast = document.getElementById('error-safety-toast');
    if (toast) {
      toast.style.display = 'none';
    }
    if (errorToastTimer) {
      clearTimeout(errorToastTimer);
      errorToastTimer = null;
    }
  }

  function showSafetyToast() {
    const now = Date.now();
    if (now - lastToastTimestamp < ERROR_TOAST_COOLDOWN_MS) {
      return;
    }
    lastToastTimestamp = now;

    const toast = document.getElementById('error-safety-toast');
    if (!toast) return;

    toast.style.display = 'flex';
    if (errorToastTimer) {
      clearTimeout(errorToastTimer);
    }
    errorToastTimer = setTimeout(hideSafetyToast, 7000);
  }

  function attachErrorListeners() {
    if (listenersAttached || typeof window === 'undefined') return;
    listenersAttached = true;

    window.addEventListener('error', function (event) {
      if (!event) return;
      // Ignore benign ResizeObserver loop limit notices
      const msg = event.message || (event.error && event.error.message) || '';
      if (typeof msg === 'string' && msg.includes('ResizeObserver loop')) return;

      recordError({
        message: msg || 'Script error',
        file: event.filename || '',
        line: event.lineno || null,
        time: new Date().toISOString()
      });
    });

    window.addEventListener('unhandledrejection', function (event) {
      const reason = event ? event.reason : null;
      const msg = reason && typeof reason === 'object'
        ? (reason.message || reason.code || String(reason))
        : (reason != null ? String(reason) : 'Unhandled async error');
      recordError({
        message: msg,
        file: '',
        line: null,
        time: new Date().toISOString()
      });
    });
  }

  function bindBannerAndToastControls() {
    const btnSignIn = document.getElementById('btn-signedout-signin');
    if (btnSignIn && !btnSignIn.dataset.bound) {
      btnSignIn.dataset.bound = 'true';
      btnSignIn.addEventListener('click', function () {
        if (typeof handleSignInClick === 'function') {
          try {
            handleSignInClick();
            return;
          } catch (e) {}
        }
        const topSignIn = document.getElementById('btn-google-signin');
        if (topSignIn) topSignIn.click();
      });
    }

    const btnExport = document.getElementById('btn-signedout-export');
    if (btnExport && !btnExport.dataset.bound) {
      btnExport.dataset.bound = 'true';
      btnExport.addEventListener('click', function () {
        if (typeof exportBackup === 'function') {
          try {
            exportBackup();
          } catch (e) {}
        }
      });
    }

    const btnDismiss = document.getElementById('btn-signedout-dismiss');
    if (btnDismiss && !btnDismiss.dataset.bound) {
      btnDismiss.dataset.bound = 'true';
      btnDismiss.addEventListener('click', dismissSignedOutBanner);
    }

    const btnReport = document.getElementById('btn-error-toast-report');
    if (btnReport && !btnReport.dataset.bound) {
      btnReport.dataset.bound = 'true';
      btnReport.addEventListener('click', function () {
        hideSafetyToast();
        if (window.PopuliReport && typeof window.PopuliReport.open === 'function') {
          try {
            window.PopuliReport.open({ fromError: true });
          } catch (e) {}
        }
      });
    }

    const btnToastClose = document.getElementById('btn-error-toast-dismiss');
    if (btnToastClose && !btnToastClose.dataset.bound) {
      btnToastClose.dataset.bound = 'true';
      btnToastClose.addEventListener('click', hideSafetyToast);
    }
  }

  function init() {
    attachErrorListeners();
    bindBannerAndToastControls();
    updateSignedOutBanner();
  }

  // Attach global error listeners immediately so early startup errors are captured
  attachErrorListeners();

  const PopuliEssentialsAPI = {
    init,
    updateSignedOutBanner,
    dismissSignedOutBanner,
    recordError,
    getRecentErrors,
    clearRecentErrors,
    sanitizeText,
    hideSafetyToast
  };

  if (typeof window !== 'undefined') {
    window.PopuliEssentials = PopuliEssentialsAPI;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliEssentialsAPI;
  }
})();
