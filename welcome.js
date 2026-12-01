// ============================================================================
// POPULI PLANNER WELCOME POPUP (welcome.js)
// Calm daily greeting for returning users + onboarding gate for new users.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  const LAST_SHOWN_KEY = 'populi_welcome_last_shown';
  const DISABLED_KEY = 'populi_welcome_disabled';
  const ONBOARDED_KEY = 'populi_onboarded';
  const DATA_WAIT_TIMEOUT_MS = 2000;

  let authResolved = false;
  let cloudResolved = false;
  let currentAuthUser = null;
  let hasAutoEvaluated = false;
  let waitTimerId = null;
  let lastOpener = null;
  let isBackdropMouseDown = false;
  let listenersAttached = false;
  let currentMode = null; // 'returning' | 'new'

  function safeStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {}
  }

  function safeStorageRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  }

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseLocalYMD(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const trimmed = dateStr.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const d = new Date(year, month, day);
    if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
      return null;
    }
    return d;
  }

  function getDaysOffsetFromToday(dueDateStr) {
    const due = parseLocalYMD(dueDateStr);
    if (!due) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((due.getTime() - today.getTime()) / 86400000);
  }

  /**
   * Computes a calm, encouraging summary line from assignments.
   * Never counts archived or completed assignments.
   */
  function computeSummaryText(assignments) {
    const list = Array.isArray(assignments) ? assignments : [];
    let dueTodayCount = 0;
    let waitingCount = 0;
    let upcomingWeekCount = 0;

    for (const item of list) {
      if (!item) continue;
      if (item.archived) continue;
      if (item.completed || item.planned) continue;

      const offset = getDaysOffsetFromToday(item.dueDate);
      if (offset === null) continue;

      if (offset === 0) {
        dueTodayCount++;
      } else if (offset < 0) {
        waitingCount++;
      } else if (offset >= 1 && offset <= 7) {
        upcomingWeekCount++;
      }
    }

    const questWord = (n) => (n === 1 ? 'quest' : 'quests');

    if (dueTodayCount > 0 && waitingCount > 0) {
      return `${dueTodayCount} ${questWord(dueTodayCount)} due today, ${waitingCount} waiting to be picked back up.`;
    }
    if (dueTodayCount > 0) {
      return `${dueTodayCount} ${questWord(dueTodayCount)} due today. Take it one step at a time.`;
    }
    if (waitingCount > 0) {
      return `Nothing due today, and ${waitingCount} ${questWord(waitingCount)} waiting to be picked back up whenever you're ready.`;
    }
    if (upcomingWeekCount > 0) {
      return `Clear for today \u2014 ${upcomingWeekCount} ${questWord(upcomingWeekCount)} coming up later this week.`;
    }
    return 'Nothing due today. Enjoy the breathing room.';
  }

  function getStoredCoursesSafe() {
    try {
      if (typeof window.getStoredCourses === 'function') {
        const res = window.getStoredCourses();
        return Array.isArray(res) ? res : [];
      }
      const raw = safeStorageGet('populi_courses');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function getStoredAssignmentsSafe() {
    try {
      if (typeof window.getStoredAssignments === 'function') {
        const res = window.getStoredAssignments();
        return Array.isArray(res) ? res : [];
      }
      const raw = safeStorageGet('populi_assignments');
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function getUserFirstName() {
    let user = currentAuthUser;
    if (!user && window.PlannerFirebase && typeof window.PlannerFirebase.getCurrentUser === 'function') {
      try {
        user = window.PlannerFirebase.getCurrentUser();
      } catch (e) {}
    }
    if (!user || !user.displayName || typeof user.displayName !== 'string') {
      return '';
    }
    const trimmed = user.displayName.trim();
    if (!trimmed) return '';
    return trimmed.split(/\s+/)[0];
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getFocusableElements(container) {
    if (!container) return [];
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll(selector)).filter((el) => {
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  function persistCheckboxChoice() {
    const checkbox = document.getElementById('welcome-dont-show-checkbox');
    if (!checkbox) return;
    if (checkbox.checked) {
      safeStorageSet(DISABLED_KEY, 'true');
    } else {
      safeStorageRemove(DISABLED_KEY);
    }
  }

  function closeWelcome(options) {
    const opts = options || {};
    const restoreFocus = opts.restoreFocus !== false;
    const dialog = document.getElementById('welcome-dialog');

    if (currentMode === 'returning') {
      persistCheckboxChoice();
    }

    if (dialog) {
      dialog.classList.remove('is-opening');
      if (dialog.open) {
        dialog.close();
      }
    }

    if (restoreFocus && lastOpener && typeof lastOpener.focus === 'function' && document.contains(lastOpener)) {
      try {
        lastOpener.focus();
      } catch (e) {}
    }
  }

  function renderReturningWelcome(inner) {
    currentMode = 'returning';
    const firstName = getUserFirstName();
    const headingText = firstName ? `Welcome back, ${escapeHtml(firstName)}` : 'Welcome back';
    const assignments = getStoredAssignmentsSafe();
    const summaryText = escapeHtml(computeSummaryText(assignments));
    const isDisabled = safeStorageGet(DISABLED_KEY) === 'true';

    inner.innerHTML = `
      <div class="welcome-stagger welcome-stagger-1">
        <p class="welcome-eyebrow">Daily Check-In</p>
        <h2 class="welcome-heading" id="welcome-heading">${headingText}</h2>
      </div>
      <p class="welcome-summary welcome-stagger welcome-stagger-2">${summaryText}</p>
      <div class="welcome-actions welcome-stagger welcome-stagger-3">
        <button type="button" class="btn-primary welcome-begin-btn" id="welcome-begin-btn">Begin</button>
      </div>
      <label class="welcome-dont-show welcome-stagger welcome-stagger-4">
        <input type="checkbox" id="welcome-dont-show-checkbox"${isDisabled ? ' checked' : ''}>
        <span>Don't show this again</span>
      </label>
    `;

    const checkbox = document.getElementById('welcome-dont-show-checkbox');
    if (checkbox) {
      checkbox.addEventListener('change', persistCheckboxChoice);
    }

    const beginBtn = document.getElementById('welcome-begin-btn');
    if (beginBtn) {
      beginBtn.addEventListener('click', function () {
        closeWelcome({ restoreFocus: true });
      });
    }
  }

  function renderNewUserWelcome(inner) {
    currentMode = 'new';
    inner.innerHTML = `
      <div class="welcome-stagger welcome-stagger-1">
        <p class="welcome-eyebrow">First Setup</p>
        <h2 class="welcome-heading" id="welcome-heading">Welcome to Populi Planner</h2>
      </div>
      <p class="welcome-summary welcome-stagger welcome-stagger-2">
        Bring in your courses, assignments, and class times from Populi in under a minute, or start adding items by hand.
      </p>
      <div class="welcome-new-actions welcome-stagger welcome-stagger-3">
        <button type="button" class="btn-primary welcome-import-btn" id="welcome-import-guide-btn">Show me how to import</button>
        <button type="button" class="btn-secondary welcome-self-btn" id="welcome-self-btn">I'll add things myself</button>
      </div>
    `;

    const importBtn = document.getElementById('welcome-import-guide-btn');
    if (importBtn) {
      importBtn.addEventListener('click', function () {
        safeStorageSet(ONBOARDED_KEY, 'true');
        closeWelcome({ restoreFocus: true });
        if (window.PopuliGuide && typeof window.PopuliGuide.openImportGuide === 'function') {
          try {
            window.PopuliGuide.openImportGuide(1);
          } catch (err) {
            console.error('Could not open Import Guide:', err);
          }
        }
      });
    }

    const selfBtn = document.getElementById('welcome-self-btn');
    if (selfBtn) {
      selfBtn.addEventListener('click', function () {
        safeStorageSet(ONBOARDED_KEY, 'true');
        closeWelcome({ restoreFocus: true });
      });
    }
  }

  function openWelcome(options) {
    const opts = options || {};
    const manual = Boolean(opts.manual);
    const dialog = document.getElementById('welcome-dialog');
    const inner = document.getElementById('welcome-card-inner');
    if (!dialog || !inner) return false;

    // Never open over another dialog unless replacing self
    const openOther = document.querySelector('dialog[open]');
    if (openOther && openOther !== dialog) {
      return false;
    }

    attachDialogListeners();

    if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('#welcome-dialog')) {
      lastOpener = document.activeElement;
    } else if (!lastOpener) {
      lastOpener = document.getElementById('top-action-btn') || document.getElementById('tab-btn-planner');
    }

    const courses = getStoredCoursesSafe();
    const assignments = getStoredAssignmentsSafe();
    const hasData = courses.length > 0 || assignments.length > 0;
    const isOnboarded = safeStorageGet(ONBOARDED_KEY) === 'true';

    const showNewUser = !hasData && !isOnboarded;

    if (showNewUser) {
      renderNewUserWelcome(inner);
    } else {
      renderReturningWelcome(inner);
    }

    if (!manual) {
      safeStorageSet(LAST_SHOWN_KEY, getTodayKey());
    }

    dialog.classList.remove('is-opening');
    if (!dialog.open) {
      dialog.showModal();
    }

    const isReduced = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isReduced) {
      void dialog.offsetWidth;
      dialog.classList.add('is-opening');
    }

    const focusTarget = document.getElementById('welcome-begin-btn') || document.getElementById('welcome-import-guide-btn');
    if (focusTarget) {
      focusTarget.focus();
    }

    return true;
  }

  function evaluateAutoWelcome() {
    if (hasAutoEvaluated) return;
    hasAutoEvaluated = true;

    if (waitTimerId) {
      clearTimeout(waitTimerId);
      waitTimerId = null;
    }

    // Check permanent opt-out
    if (safeStorageGet(DISABLED_KEY) === 'true') {
      return;
    }

    // Check once-per-day cap
    if (safeStorageGet(LAST_SHOWN_KEY) === getTodayKey()) {
      return;
    }

    // Never open over an already open dialog (e.g. first-signin cloud prompt)
    if (document.querySelector('dialog[open]')) {
      return;
    }

    openWelcome({ manual: false });
  }

  function handleDialogKeydown(event) {
    const dialog = document.getElementById('welcome-dialog');
    if (!dialog || !dialog.open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeWelcome({ restoreFocus: true });
      return;
    }

    if (event.key === 'Tab') {
      const focusables = getFocusableElements(dialog);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function attachDialogListeners() {
    if (listenersAttached) return;
    const dialog = document.getElementById('welcome-dialog');
    if (!dialog) return;

    listenersAttached = true;

    dialog.addEventListener('keydown', handleDialogKeydown);

    dialog.addEventListener('mousedown', function (event) {
      isBackdropMouseDown = (event.target === dialog);
    });

    dialog.addEventListener('click', function (event) {
      if (isBackdropMouseDown && event.target === dialog) {
        closeWelcome({ restoreFocus: true });
      }
      isBackdropMouseDown = false;
    });

    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      closeWelcome({ restoreFocus: true });
    });
  }

  function notifyAuthState(user) {
    authResolved = true;
    currentAuthUser = user || null;

    if (!user) {
      cloudResolved = true;
      evaluateAutoWelcome();
    } else if (cloudResolved) {
      evaluateAutoWelcome();
    }
  }

  function notifyCloudDataReady() {
    cloudResolved = true;

    if (!hasAutoEvaluated) {
      evaluateAutoWelcome();
      return;
    }

    // Defensive recovery: if timeout opened new-user dialog slightly early while
    // slow cloud data finished arriving with coursework, switch seamlessly to returning greeting
    const dialog = document.getElementById('welcome-dialog');
    if (dialog && dialog.open && currentMode === 'new') {
      const courses = getStoredCoursesSafe();
      const assignments = getStoredAssignmentsSafe();
      if (courses.length > 0 || assignments.length > 0) {
        const inner = document.getElementById('welcome-card-inner');
        if (inner) {
          renderReturningWelcome(inner);
          const checkbox = document.getElementById('welcome-dont-show-checkbox');
    if (checkbox) {
      checkbox.addEventListener('change', persistCheckboxChoice);
    }

    const beginBtn = document.getElementById('welcome-begin-btn');
          if (beginBtn) beginBtn.focus();
        }
      }
    }
  }

  function init() {
    attachDialogListeners();

    const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
    const isFirebaseReady = Boolean(
      typeof window !== 'undefined' &&
      window.PlannerFirebase &&
      (typeof window.PlannerFirebase.isConfigured !== 'function' || window.PlannerFirebase.isConfigured())
    );

    // If running locally (file://) or unconfigured Firebase, auth callbacks won't fire
    if (isFileProtocol || !isFirebaseReady) {
      authResolved = true;
      cloudResolved = true;
      // Run on next frame so DOM layout/other scripts finish mounting
      setTimeout(evaluateAutoWelcome, 0);
      return;
    }

    // If auth & cloud already finished before init() ran
    if (authResolved && cloudResolved) {
      evaluateAutoWelcome();
      return;
    }

    // Wait until auth + cloud finish loading, or at most 2 seconds
    if (!waitTimerId) {
      waitTimerId = setTimeout(function () {
        evaluateAutoWelcome();
      }, DATA_WAIT_TIMEOUT_MS);
    }
  }

  const PopuliWelcomeAPI = {
    init,
    open: openWelcome,
    close: closeWelcome,
    notifyAuthState,
    notifyCloudDataReady,
    computeSummaryText
  };

  if (typeof window !== 'undefined') {
    window.PopuliWelcome = PopuliWelcomeAPI;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliWelcomeAPI;
  }
})();
