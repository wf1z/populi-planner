// ============================================================================
// POPULI PLANNER IMPORT GUIDE & HELP TAB (guide.js)
// Step-by-step Import Guide dialog + collapsible Guide tab sections.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  const TOTAL_STEPS = 6;

  // Fake blurred subscription URL strictly for visual illustration in Step 3.
  // Contains zero real account/token data.
  const FAKE_SUBSCRIBE_URL = 'https://olivet.populiweb.com/router/calendarsubscriptions/\u2022\u2022\u2022\u2022\u2022/\u2022\u2022\u2022\u2022\u2022/calendar.ics';

  let currentStep = 1;
  let lastOpener = null;
  let isBackdropMouseDown = false;
  let listenersAttached = false;
  let guideTabRendered = false;

  const IMPORT_STEPS = [
    {
      step: 1,
      title: 'Open the Populi calendar',
      body: 'Sign in to your Populi account and open your main Calendar view.',
      extraHtml: ''
    },
    {
      step: 2,
      title: 'Choose your coursework calendar',
      body: 'In your Populi calendar sidebar, select the calendar that lists your classes and assignments (often called "My Courses").',
      extraHtml: ''
    },
    {
      step: 3,
      title: 'Find the Subscribe box',
      body: 'Click the gear icon next to that calendar and open its Subscribe box to view your private calendar feed address.',
      extraHtml: `
        <div class="fake-subscribe-box" aria-label="Example Populi Subscribe box with an obscured placeholder address">
          <div class="fake-subscribe-header">
            <span class="fake-subscribe-gear" aria-hidden="true">&#9881;</span>
            <span class="fake-subscribe-title">Subscribe</span>
          </div>
          <div class="fake-subscribe-label" aria-hidden="true">Calendar Address</div>
          <div class="fake-subscribe-input-row">
            <div class="fake-subscribe-url-wrap">
              <code class="fake-subscribe-url">${FAKE_SUBSCRIBE_URL}</code>
            </div>
            <span class="fake-subscribe-copy-pill" aria-hidden="true">Copy</span>
          </div>
          <p class="fake-subscribe-caption">Your real address stays private. Treat it like a password.</p>
        </div>
      `
    },
    {
      step: 4,
      title: 'Download or copy the calendar file',
      body: 'Copy the address and paste it into a NEW browser tab so it downloads calendar.ics. If your browser displays text instead of downloading a file, save the page as calendar.ics or copy all of the text.',
      extraHtml: `
        <div class="import-guide-callout import-guide-warning" role="note">
          <strong>Keep it private:</strong> Never share this address; it works like a password for your schedule.
        </div>
      `
    },
    {
      step: 5,
      title: 'Open Import here and load it',
      body: 'Back here in Populi Planner, open Import Calendar and choose your calendar.ics file (or paste the copied calendar text).',
      extraHtml: `
        <div class="import-guide-action-wrap">
          <button type="button" class="btn-primary import-guide-launch-btn" id="btn-guide-open-import">
            Open Import Calendar
          </button>
        </div>
      `
    },
    {
      step: 6,
      title: 'Review the preview and confirm',
      body: 'Mark each event in the preview as a class meeting, an assignment, or skip, then confirm to add them to your planner.',
      extraHtml: `
        <div class="import-guide-callout import-guide-tip" role="note">
          <strong>Tip:</strong> Re-import later to pick up schedule or due-date changes. If the address was ever shared, click "Reset Subscription URL" in Populi right away.
        </div>
      `
    }
  ];

  function getXpRuleDetails() {
    let xpPerItem = 10;
    let startDate = '2026-10-01';
    if (typeof window !== 'undefined' && window.PopuliGame) {
      if (typeof window.PopuliGame.XP_PER_ASSIGNMENT === 'number') {
        xpPerItem = window.PopuliGame.XP_PER_ASSIGNMENT;
      }
      if (typeof window.PopuliGame.getXpStartDate === 'function') {
        startDate = window.PopuliGame.getXpStartDate();
      } else if (typeof window.PopuliGame.XP_START_DATE === 'string') {
        startDate = window.PopuliGame.XP_START_DATE;
      }
    }
    return { xpPerItem, startDate };
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
    const parts = isoDate.split('-').map(Number);
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthName = months[parts[1] - 1] || '';
    return `${monthName} ${parts[2]}, ${parts[0]} (${isoDate})`;
  }

  function getFocusableElements(container) {
    if (!container) return [];
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll(selector)).filter((el) => {
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  function renderImportStep() {
    const stepData = IMPORT_STEPS[currentStep - 1] || IMPORT_STEPS[0];
    const counterEl = document.getElementById('import-guide-step-counter');
    const dotsEl = document.getElementById('import-guide-dots');
    const stageEl = document.getElementById('import-guide-stage');
    const backBtn = document.getElementById('import-guide-back-btn');
    const nextBtn = document.getElementById('import-guide-next-btn');

    if (counterEl) {
      counterEl.textContent = `Step ${stepData.step} of ${TOTAL_STEPS}`;
    }

    if (dotsEl) {
      dotsEl.innerHTML = '';
      for (let i = 1; i <= TOTAL_STEPS; i++) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'import-guide-dot';
        if (i === currentStep) {
          dot.classList.add('is-active');
          dot.setAttribute('aria-current', 'step');
        } else if (i < currentStep) {
          dot.classList.add('is-completed');
        }
        dot.setAttribute('aria-label', `Step ${i} of ${TOTAL_STEPS}`);
        dot.addEventListener('click', function () {
          goToStep(i);
        });
        dotsEl.appendChild(dot);
      }
    }

    if (stageEl) {
      stageEl.innerHTML = `
        <h3 class="import-guide-step-title">${stepData.step}. ${stepData.title}</h3>
        <p class="import-guide-step-body">${stepData.body}</p>
        ${stepData.extraHtml}
      `;

      const launchImportBtn = document.getElementById('btn-guide-open-import');
      if (launchImportBtn) {
        launchImportBtn.addEventListener('click', function () {
          closeImportGuide({ restoreFocus: true });
          if (typeof window.openCalendarDialog === 'function') {
            try {
              window.openCalendarDialog();
            } catch (err) {
              console.error('Could not open Import Calendar dialog:', err);
            }
          } else {
            const fallbackBtn = document.getElementById('btn-import-calendar');
            if (fallbackBtn) fallbackBtn.click();
          }
        });
      }
    }

    if (backBtn) {
      backBtn.disabled = currentStep <= 1;
    }

    if (nextBtn) {
      if (currentStep >= TOTAL_STEPS) {
        nextBtn.textContent = 'Done';
        nextBtn.setAttribute('aria-label', 'Finish import guide');
      } else {
        nextBtn.textContent = 'Next';
        nextBtn.setAttribute('aria-label', 'Next step');
      }
    }
  }

  function goToStep(stepNum) {
    const clamped = Math.max(1, Math.min(TOTAL_STEPS, stepNum));
    if (clamped !== currentStep) {
      currentStep = clamped;
      renderImportStep();
    }
  }

  function openImportGuide(initialStep) {
    const dialog = document.getElementById('import-guide-dialog');
    if (!dialog) return;

    attachDialogListeners();

    if (document.activeElement && document.activeElement !== document.body) {
      // Only capture opener if it is not inside an already-closing welcome dialog
      if (!document.activeElement.closest('#welcome-dialog')) {
        lastOpener = document.activeElement;
      }
    }

    currentStep = (typeof initialStep === 'number' && initialStep >= 1 && initialStep <= TOTAL_STEPS)
      ? initialStep
      : 1;

    renderImportStep();

    if (!dialog.open) {
      dialog.showModal();
    }

    const nextBtn = document.getElementById('import-guide-next-btn');
    const closeBtn = document.getElementById('import-guide-close-btn');
    if (nextBtn) {
      nextBtn.focus();
    } else if (closeBtn) {
      closeBtn.focus();
    }
  }

  function closeImportGuide(options) {
    const opts = options || {};
    const restoreFocus = opts.restoreFocus !== false;
    const dialog = document.getElementById('import-guide-dialog');
    if (dialog && dialog.open) {
      dialog.close();
    }
    if (restoreFocus && lastOpener && typeof lastOpener.focus === 'function' && document.contains(lastOpener)) {
      try {
        lastOpener.focus();
      } catch (e) {}
    }
  }

  function handleDialogKeydown(event) {
    const dialog = document.getElementById('import-guide-dialog');
    if (!dialog || !dialog.open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeImportGuide({ restoreFocus: true });
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (currentStep < TOTAL_STEPS) {
        goToStep(currentStep + 1);
      }
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (currentStep > 1) {
        goToStep(currentStep - 1);
      }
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
    const dialog = document.getElementById('import-guide-dialog');
    if (!dialog) return;

    listenersAttached = true;

    const closeBtn = document.getElementById('import-guide-close-btn');
    const backBtn = document.getElementById('import-guide-back-btn');
    const nextBtn = document.getElementById('import-guide-next-btn');

    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        closeImportGuide({ restoreFocus: true });
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if (currentStep > 1) goToStep(currentStep - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (currentStep < TOTAL_STEPS) {
          goToStep(currentStep + 1);
        } else {
          closeImportGuide({ restoreFocus: true });
        }
      });
    }

    dialog.addEventListener('keydown', handleDialogKeydown);

    dialog.addEventListener('mousedown', function (event) {
      isBackdropMouseDown = (event.target === dialog);
    });

    dialog.addEventListener('click', function (event) {
      if (isBackdropMouseDown && event.target === dialog) {
        closeImportGuide({ restoreFocus: true });
      }
      isBackdropMouseDown = false;
    });

    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      closeImportGuide({ restoreFocus: true });
    });
  }

  function renderGuideTab() {
    if (guideTabRendered) return;
    const container = document.getElementById('guide-tab-content');
    if (!container) return;

    const { xpPerItem, startDate } = getXpRuleDetails();
    const formattedStartDate = formatDisplayDate(startDate);

    container.innerHTML = `
      <section class="guide-hero-card">
        <div class="guide-hero-copy">
          <h2 class="guide-hero-title">Populi Planner Guide</h2>
          <p class="guide-hero-subtitle">Everything you need to bring in your Populi schedule, stay organized, and customize your workspace.</p>
        </div>
        <div class="guide-hero-actions">
          <button type="button" class="btn-primary" id="btn-guide-tab-open-import">Open Import Guide</button>
          <button type="button" class="guide-link-btn" id="btn-show-welcome-again">Show welcome again</button>
          <button type="button" class="guide-link-btn" id="btn-guide-report-issue">Report an issue</button>
        </div>
      </section>

      <div class="guide-sections-list">
        <details class="guide-section" open>
          <summary class="guide-section-summary">Getting started</summary>
          <div class="guide-section-body">
            <p>Your <strong>Planner</strong> groups active work into <em>Overdue</em>, <em>Today</em>, <em>This Week</em>, and <em>Later</em>, paired with a monthly calendar and a Monday-to-Sunday weekly progress bar.</p>
            <p>Use <strong>+ Add assignment</strong>, <strong>+ Add class</strong>, or <strong>+ Add course</strong> in the top bar (or switch tabs to <strong>Schedule</strong> and <strong>Courses</strong>) to build things manually anytime. Use <strong>Select</strong> on the Planner tab to select multiple cards at once.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">Importing and re-importing</summary>
          <div class="guide-section-body">
            <p>Download your <code>calendar.ics</code> file from Populi using the step-by-step Import Guide, then upload the file or paste its text into <strong>Import Calendar</strong>.</p>
            <p>In the preview table, classify each entry as an <strong>Assignment</strong>, <strong>Class meeting</strong>, or <strong>Skip</strong>, and optionally set a cutoff date to ignore old items. Re-import a new file anytime to pull in new assignments or updated due dates without duplicating existing ones.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">Archive and Restore</summary>
          <div class="guide-section-body">
            <p>Checking an assignment off crosses it out in your Planner. When you are ready to clear your list, click <strong>Archive completed</strong> or archive selected cards in <strong>Select</strong> mode.</p>
            <p>Archived items move to the <strong>Archive</strong> tab grouped by course. You can restore any item back to the Planner or delete it permanently, and an Undo bar appears briefly right after archiving or deleting.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">Themes</summary>
          <div class="guide-section-body">
            <p>Click the palette button in the top bar to search across all 14 themes (including <em>Pink Steel</em>, <em>Default</em>, <em>Matcha</em>, <em>Cafe Tiramisu</em>, <em>Sakura</em>, and more). Hovering or using arrow keys previews each theme live before you select it.</p>
            <p>Theme choices are stored locally in this browser and automatically tint the app status bar on mobile.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">XP and levels</summary>
          <div class="guide-section-body">
            <p>Each completed assignment earns <strong>${xpPerItem} XP</strong> (archived completed items still count). There are no penalties for late items or unchecking.</p>
            <p><strong>Anti-farming start date:</strong> Only completed assignments due on or after <strong id="guide-xp-start-date-display">${formattedStartDate}</strong> earn XP, so importing older semesters does not inflate your level. Level 2 unlocks at <strong>50 XP</strong>, and each next level adds 20 XP to the requirement.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">Signing in and saving</summary>
          <div class="guide-section-body">
            <p><strong>Important:</strong> When you are signed out, your courses, assignments, and schedule stay <strong>only in this browser</strong>. Clearing browser site data would remove local-only work unless you save a file via <strong>Export Backup</strong> under <em>Data &amp; Backup tools</em>.</p>
            <p>Click <strong>Sign in</strong> with Google to sync your coursework across devices in real time using Cloud Firestore.</p>
          </div>
        </details>

        <details class="guide-section">
          <summary class="guide-section-summary">Installing the app on a phone</summary>
          <div class="guide-section-body">
            <p><strong>iPhone / iPad (Safari):</strong> Open Populi Planner in Safari, tap the <strong>Share</strong> icon, and choose <strong>Add to Home Screen</strong>.</p>
            <p><strong>Android (Chrome):</strong> Tap the browser install banner or open the <strong>⋮</strong> menu and choose <strong>Install app</strong>.</p>
            <p>Once installed, the planner opens standalone and caches pages for offline viewing. An internet connection is still needed when syncing cloud changes.</p>
          </div>
        </details>

        <details class="guide-section" id="guide-section-settings">
          <summary class="guide-section-summary">Settings</summary>
          <div class="guide-section-body guide-settings-body">
            <label class="guide-setting-checkbox" for="setting-show-xp">
              <input type="checkbox" id="setting-show-xp">
              <span>Show XP and level bar</span>
            </label>
            <div class="guide-setting-field">
              <label for="setting-xp-start-date" class="form-label">XP start date (counts assignments due on or after)</label>
              <div class="guide-settings-date-row">
                <input type="date" id="setting-xp-start-date" class="form-input guide-settings-date-input">
                <button type="button" class="btn-secondary btn-sm" id="btn-reset-xp-start-date">Reset</button>
              </div>
            </div>
            <div class="guide-settings-actions">
              <button type="button" class="btn-secondary btn-sm" id="btn-guide-change-theme">Change theme</button>
              <button type="button" class="btn-secondary btn-sm" id="btn-guide-export-backup">Export backup</button>
              <button type="button" class="btn-secondary btn-sm" id="btn-guide-import-backup">Import backup</button>
            </div>
          </div>
        </details>

        <details class="guide-section" id="guide-section-privacy">
          <summary class="guide-section-summary">Privacy &amp; data</summary>
          <div class="guide-section-body guide-privacy-summary">
            <p><strong>Local storage (signed out):</strong> Your assignments, courses, and schedule stay only inside this browser. Nothing leaves your device unless you sign in or export a JSON backup file.</p>
            <p><strong>Google Cloud sync (signed in):</strong> Signing in stores your coursework in Google Cloud Firestore under your Google account so your devices stay synced. Theme and display preferences stay in this browser.</p>
            <p><strong>No third-party tracking:</strong> Populi Planner has no ads, trackers, or analytics selling or reading your coursework.</p>
            <p class="form-hint" id="guide-privacy-auth-note">Sign in with Google to manage cloud data, or use Data &amp; Backup tools on Planner to clear data on this device.</p>
            <div class="guide-settings-actions">
              <button type="button" class="btn-secondary btn-sm" id="btn-privacy-export-backup">Export backup</button>
              <button type="button" class="btn-danger btn-sm" id="btn-privacy-delete-cloud" style="display: none;">Delete my cloud data</button>
            </div>
          </div>
        </details>
      </div>

      <p class="guide-about-line" id="guide-version-about">About: Version dev build</p>
    `;

    const openImportGuideBtn = document.getElementById('btn-guide-tab-open-import');
    if (openImportGuideBtn) {
      openImportGuideBtn.addEventListener('click', function () {
        openImportGuide(1);
      });
    }

    const showWelcomeBtn = document.getElementById('btn-show-welcome-again');
    if (showWelcomeBtn) {
      showWelcomeBtn.addEventListener('click', function () {
        if (window.PopuliWelcome && typeof window.PopuliWelcome.open === 'function') {
          try {
            window.PopuliWelcome.open({ manual: true });
          } catch (err) {
            console.error('Could not reopen welcome dialog:', err);
          }
        }
      });
    }

    const reportBtn = document.getElementById('btn-guide-report-issue');
    if (reportBtn) {
      reportBtn.addEventListener('click', function () {
        if (window.PopuliReport && typeof window.PopuliReport.open === 'function') {
          try {
            window.PopuliReport.open({ fromGuide: true, opener: reportBtn });
          } catch (err) {
            console.error('Could not open Report Issue dialog:', err);
          }
        }
      });
    }

    bindSettingsAndPrivacyControls();

    if (window.PopuliMotion && typeof window.PopuliMotion.bindAccordionMotion === 'function') {
      try {
        container.querySelectorAll('.guide-section').forEach(function (detailsEl) {
          window.PopuliMotion.bindAccordionMotion(detailsEl);
        });
      } catch (motionErr) {}
    }

    guideTabRendered = true;

    if (typeof window.updateAppVersionDisplay === 'function') {
      try {
        window.updateAppVersionDisplay();
      } catch (e) {}
    }
  }

  function syncAuthState(isSignedIn) {
    const signedIn = typeof isSignedIn === 'boolean'
      ? isSignedIn
      : Boolean(window.PlannerFirebase && typeof window.PlannerFirebase.getCurrentUser === 'function' && window.PlannerFirebase.getCurrentUser());
    const btnPrivacyDelete = document.getElementById('btn-privacy-delete-cloud');
    const authNote = document.getElementById('guide-privacy-auth-note');
    if (btnPrivacyDelete) {
      btnPrivacyDelete.style.display = signedIn ? 'inline-flex' : 'none';
    }
    if (authNote) {
      authNote.style.display = signedIn ? 'none' : 'block';
    }
  }

  function bindSettingsAndPrivacyControls() {
    const chkShowXp = document.getElementById('setting-show-xp');
    const inputXpDate = document.getElementById('setting-xp-start-date');
    const btnResetXpDate = document.getElementById('btn-reset-xp-start-date');
    const xpRuleDisplay = document.getElementById('guide-xp-start-date-display');
    const btnChangeTheme = document.getElementById('btn-guide-change-theme');
    const btnGuideExport = document.getElementById('btn-guide-export-backup');
    const btnGuideImport = document.getElementById('btn-guide-import-backup');
    const btnPrivacyExport = document.getElementById('btn-privacy-export-backup');
    const btnPrivacyDelete = document.getElementById('btn-privacy-delete-cloud');

    if (chkShowXp) {
      const visible = (window.PopuliGame && typeof window.PopuliGame.isXpVisible === 'function')
        ? window.PopuliGame.isXpVisible()
        : true;
      chkShowXp.checked = visible;
      chkShowXp.addEventListener('change', function () {
        if (window.PopuliGame && typeof window.PopuliGame.setXpVisible === 'function') {
          try { window.PopuliGame.setXpVisible(chkShowXp.checked); } catch (e) {}
        }
        if (typeof window.renderApp === 'function') {
          try { window.renderApp(); } catch (e) {}
        }
      });
    }

    if (inputXpDate) {
      const { startDate } = getXpRuleDetails();
      inputXpDate.value = startDate;
      inputXpDate.addEventListener('change', function () {
        if (window.PopuliGame && typeof window.PopuliGame.setXpStartDate === 'function') {
          try {
            const updated = window.PopuliGame.setXpStartDate(inputXpDate.value);
            inputXpDate.value = updated;
            if (xpRuleDisplay) xpRuleDisplay.textContent = formatDisplayDate(updated);
          } catch (e) {}
        }
        if (typeof window.renderApp === 'function') {
          try { window.renderApp(); } catch (e) {}
        }
      });
    }

    if (btnResetXpDate && inputXpDate) {
      btnResetXpDate.addEventListener('click', function () {
        if (window.PopuliGame && typeof window.PopuliGame.setXpStartDate === 'function') {
          try {
            const resetVal = window.PopuliGame.setXpStartDate('');
            inputXpDate.value = resetVal;
            if (xpRuleDisplay) xpRuleDisplay.textContent = formatDisplayDate(resetVal);
          } catch (e) {}
        }
        if (typeof window.renderApp === 'function') {
          try { window.renderApp(); } catch (e) {}
        }
      });
    }

    if (btnChangeTheme) {
      btnChangeTheme.addEventListener('click', function () {
        if (window.PopuliThemes && typeof window.PopuliThemes.openThemePicker === 'function') {
          try {
            window.PopuliThemes.openThemePicker();
            return;
          } catch (e) {}
        }
        const pickerBtn = document.getElementById('btn-theme-picker');
        if (pickerBtn) pickerBtn.click();
      });
    }

    [btnGuideExport, btnPrivacyExport].forEach(function (btn) {
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (typeof exportBackup === 'function') {
          exportBackup();
        }
      });
    });

    if (btnGuideImport) {
      btnGuideImport.addEventListener('click', function () {
        const importBtn = document.getElementById('btn-import');
        if (importBtn) importBtn.click();
      });
    }

    if (btnPrivacyDelete) {
      btnPrivacyDelete.addEventListener('click', function () {
        if (typeof window.openDeleteCloudDialog === 'function') {
          window.openDeleteCloudDialog();
          return;
        }
        const btnDeleteCloud = document.getElementById('btn-delete-cloud-data');
        if (btnDeleteCloud) btnDeleteCloud.click();
      });
    }

    syncAuthState();
  }

  function init() {
    attachDialogListeners();
    if (!guideTabRendered) {
      renderGuideTab();
    }
  }

  const PopuliGuideAPI = {
    init,
    openImportGuide,
    closeImportGuide,
    goToStep,
    renderGuideTab,
    syncAuthState,
    getFakeSubscribeUrl: function () {
      return FAKE_SUBSCRIBE_URL;
    }
  };

  if (typeof window !== 'undefined') {
    window.PopuliGuide = PopuliGuideAPI;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliGuideAPI;
  }
})();
