// ============================================================================
// POPULI PLANNER ISSUE REPORTER (report.js)
// Accessible Report an Issue dialog with privacy-safe sanitized diagnostics.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  // Configure optional destinations here. Leave empty to hide Email / Form actions.
  const REPORT_EMAIL = '';
  const REPORT_FORM_URL = '';

  const MAX_MAILTO_BODY_CHARS = 1500;

  let lastOpener = null;
  let listenersAttached = false;
  let isBackdropMouseDown = false;

  function simplifyUserAgent(ua) {
    if (!ua || typeof ua !== 'string') return 'Unknown browser';
    let browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

    let osName = 'Unknown OS';
    if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
    else if (/Android/i.test(ua)) osName = 'Android';
    else if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
    else if (/Linux/i.test(ua)) osName = 'Linux';

    return `${browser} on ${osName}`;
  }

  function isStandaloneMode() {
    try {
      return Boolean(
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
      );
    } catch (e) {
      return false;
    }
  }

  function isUserSignedIn() {
    try {
      if (window.PlannerFirebase && typeof window.PlannerFirebase.getCurrentUser === 'function') {
        if (window.PlannerFirebase.getCurrentUser()) return true;
      }
    } catch (e) {}
    const profile = document.getElementById('auth-user-profile');
    return Boolean(profile && profile.style.display && profile.style.display !== 'none');
  }

  function sanitizeDiagText(value) {
    if (window.PopuliEssentials && typeof window.PopuliEssentials.sanitizeText === 'function') {
      try {
        return window.PopuliEssentials.sanitizeText(value);
      } catch (e) {}
    }
    return String(value || '')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
      .replace(/(https?:\/\/[^\s?#]+)\?[^\s]*/gi, '$1?[redacted]')
      .trim();
  }

  function collectMetadata() {
    const version = (typeof window.getAppVersionLabel === 'function')
      ? window.getAppVersionLabel()
      : 'Version dev build';

    let themeId = 'pink-steel';
    try {
      if (window.PopuliThemes && typeof window.PopuliThemes.getCurrentThemeId === 'function') {
        themeId = window.PopuliThemes.getCurrentThemeId();
      } else {
        themeId = document.documentElement.getAttribute('data-theme') || 'pink-steel';
      }
    } catch (e) {}

    return {
      appVersion: version,
      dateTime: new Date().toISOString(),
      browser: simplifyUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
      screen: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown',
      standalone: isStandaloneMode() ? 'yes' : 'no',
      signedIn: isUserSignedIn() ? 'yes' : 'no',
      theme: themeId,
      network: (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'offline' : 'online'
    };
  }

  function getSelectedSeverity() {
    const checked = document.querySelector('input[name="report-severity"]:checked');
    return checked ? checked.value : 'broken';
  }

  function buildReportText() {
    const whatEl = document.getElementById('report-what-happened');
    const stepsEl = document.getElementById('report-steps');
    const expectedEl = document.getElementById('report-expected');
    const contactEl = document.getElementById('report-contact-email');
    const includeErrEl = document.getElementById('report-include-errors');

    const what = whatEl ? whatEl.value.trim() : '';
    const steps = stepsEl ? stepsEl.value.trim() : '';
    const expected = expectedEl ? expectedEl.value.trim() : '';
    const contact = contactEl ? contactEl.value.trim() : '';
    const severity = getSelectedSeverity();
    const includeErrors = Boolean(!includeErrEl || includeErrEl.checked);

    const meta = collectMetadata();
    const lines = [
      'Populi Planner Issue Report',
      '===========================',
      `Severity: ${severity}`,
      '',
      'What happened:',
      what || '(not provided)',
      '',
      'Steps to reproduce:',
      steps || '(not provided)',
      '',
      'What I expected:',
      expected || '(not provided)'
    ];

    if (contact) {
      lines.push('', `Reply contact: ${contact}`);
    }

    lines.push(
      '',
      'Diagnostics (no coursework, UIDs, or calendar URLs):',
      `- App: ${meta.appVersion}`,
      `- Time (UTC): ${meta.dateTime}`,
      `- Browser: ${meta.browser}`,
      `- Screen: ${meta.screen}`,
      `- Standalone PWA: ${meta.standalone}`,
      `- Signed in: ${meta.signedIn}`,
      `- Theme: ${meta.theme}`,
      `- Network: ${meta.network}`
    );

    if (includeErrors && window.PopuliEssentials && typeof window.PopuliEssentials.getRecentErrors === 'function') {
      try {
        const errors = window.PopuliEssentials.getRecentErrors();
        if (errors.length > 0) {
          lines.push('', 'Recent errors:');
          errors.forEach(function (err, idx) {
            const loc = err.file ? `${err.file}${err.line ? ':' + err.line : ''}` : 'app';
            lines.push(`${idx + 1}. [${err.time}] (${loc}) ${sanitizeDiagText(err.message)}`);
          });
        } else {
          lines.push('', 'Recent errors: none recorded');
        }
      } catch (e) {}
    }

    return lines.join('\n');
  }

  function updatePreview() {
    const previewEl = document.getElementById('report-preview');
    if (previewEl) {
      previewEl.textContent = buildReportText();
    }
  }

  function showValidationError(message) {
    const errEl = document.getElementById('report-validation-msg');
    if (!errEl) return;
    errEl.textContent = message || '';
    errEl.style.display = message ? 'block' : 'none';
  }

  function showThankYou(message) {
    const box = document.getElementById('report-thankyou-banner');
    if (!box) return;
    box.textContent = message || '';
    box.style.display = message ? 'block' : 'none';
  }

  function validateForm() {
    const whatEl = document.getElementById('report-what-happened');
    const val = whatEl ? whatEl.value.trim() : '';
    if (!val) {
      showValidationError('Please describe what happened before sending or copying your report.');
      if (whatEl) whatEl.focus();
      return false;
    }
    showValidationError('');
    return true;
  }

  async function copyTextWithFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {}
    }

    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.left = '-9999px';
    helper.style.top = '0';
    const dialog = document.getElementById('report-issue-dialog');
    const mountTarget = (dialog && dialog.open) ? dialog : document.body;
    mountTarget.appendChild(helper);
    helper.focus();
    helper.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    mountTarget.removeChild(helper);
    return ok;
  }

  function configureActionVisibility() {
    const btnEmail = document.getElementById('btn-report-email');
    const btnForm = document.getElementById('btn-report-form');

    if (btnEmail) {
      btnEmail.style.display = REPORT_EMAIL && REPORT_EMAIL.trim() ? 'inline-flex' : 'none';
    }
    if (btnForm) {
      btnForm.style.display = REPORT_FORM_URL && REPORT_FORM_URL.trim() ? 'inline-flex' : 'none';
    }
  }

  function getFocusableElements(container) {
    if (!container) return [];
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll(selector)).filter(el => el.offsetParent !== null);
  }

  function handleKeydown(event) {
    const dialog = document.getElementById('report-issue-dialog');
    if (!dialog || !dialog.open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      close({ restoreFocus: true });
      return;
    }

    if (event.key === 'Tab') {
      const focusable = getFocusableElements(dialog);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function attachListeners() {
    if (listenersAttached) return;
    const dialog = document.getElementById('report-issue-dialog');
    if (!dialog) return;
    listenersAttached = true;

    configureActionVisibility();

    const btnClose = document.getElementById('report-dialog-close-btn');
    const btnCancel = document.getElementById('report-cancel-btn');
    const btnCopy = document.getElementById('btn-report-copy');
    const btnEmail = document.getElementById('btn-report-email');
    const btnForm = document.getElementById('btn-report-form');

    const watchIds = [
      'report-what-happened',
      'report-steps',
      'report-expected',
      'report-contact-email',
      'report-include-errors'
    ];
    watchIds.forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', function () {
          if (id === 'report-what-happened' && el.value.trim()) {
            showValidationError('');
          }
          updatePreview();
        });
        el.addEventListener('change', updatePreview);
      }
    });

    document.querySelectorAll('input[name="report-severity"]').forEach(function (radio) {
      radio.addEventListener('change', updatePreview);
    });

    if (btnClose) {
      btnClose.addEventListener('click', function () {
        close({ restoreFocus: true });
      });
    }
    if (btnCancel) {
      btnCancel.addEventListener('click', function () {
        close({ restoreFocus: true });
      });
    }

    if (btnCopy) {
      btnCopy.addEventListener('click', async function () {
        if (!validateForm()) return;
        const text = buildReportText();
        const copied = await copyTextWithFallback(text);
        if (copied) {
          showThankYou('Report copied to your clipboard. Thank you for helping improve Populi Planner!');
        } else {
          const previewEl = document.getElementById('report-preview');
          if (previewEl && window.getSelection) {
            try {
              const sel = window.getSelection();
              const range = document.createRange();
              range.selectNodeContents(previewEl);
              sel.removeAllRanges();
              sel.addRange(range);
            } catch (e) {}
          }
          showValidationError('Could not access clipboard automatically. The preview is selected below—press Ctrl+C / Cmd+C to copy it.');
        }
      });
    }

    if (btnEmail) {
      btnEmail.addEventListener('click', function () {
        if (!REPORT_EMAIL || !REPORT_EMAIL.trim()) return;
        if (!validateForm()) return;
        let body = buildReportText();
        if (body.length > MAX_MAILTO_BODY_CHARS) {
          body = body.slice(0, MAX_MAILTO_BODY_CHARS - 24) + '\n\n...(truncated for email)';
        }
        const subject = `Populi Planner Issue (${getSelectedSeverity()})`;
        const mailtoUrl = `mailto:${encodeURIComponent(REPORT_EMAIL.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        window.location.href = mailtoUrl;
        showThankYou('Opening your email app with the report pre-filled. Thank you!');
      });
    }

    if (btnForm) {
      btnForm.addEventListener('click', function () {
        if (!REPORT_FORM_URL || !REPORT_FORM_URL.trim()) return;
        if (!validateForm()) return;
        window.open(REPORT_FORM_URL.trim(), '_blank', 'noopener,noreferrer');
        showThankYou('Opened the feedback form in a new tab. You can copy and paste the preview below.');
      });
    }

    dialog.addEventListener('keydown', handleKeydown);
    dialog.addEventListener('mousedown', function (event) {
      isBackdropMouseDown = (event.target === dialog);
    });
    dialog.addEventListener('click', function (event) {
      if (isBackdropMouseDown && event.target === dialog) {
        close({ restoreFocus: true });
      }
      isBackdropMouseDown = false;
    });
    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      close({ restoreFocus: true });
    });
  }

  function open(options = {}) {
    const dialog = document.getElementById('report-issue-dialog');
    if (!dialog) return;

    attachListeners();
    configureActionVisibility();

    if (options && options.opener && typeof options.opener.focus === 'function') {
      lastOpener = options.opener;
    } else if (document.activeElement && document.activeElement !== document.body) {
      lastOpener = document.activeElement;
    }

    showValidationError('');
    showThankYou('');

    const includeErrEl = document.getElementById('report-include-errors');
    if (includeErrEl) {
      includeErrEl.checked = true;
    }

    const whatEl = document.getElementById('report-what-happened');
    if (options && options.fromError && whatEl && !whatEl.value.trim()) {
      whatEl.placeholder = 'Briefly describe what you clicked right before this error appeared...';
    }

    updatePreview();

    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    if (whatEl) {
      setTimeout(function () {
        whatEl.focus();
      }, 20);
    }
  }

  function close(options = {}) {
    const dialog = document.getElementById('report-issue-dialog');
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    if (options.restoreFocus !== false && lastOpener && typeof lastOpener.focus === 'function') {
      try {
        lastOpener.focus();
      } catch (e) {}
    }
  }

  function init() {
    attachListeners();
    const btnFooter = document.getElementById('btn-footer-report-issue');
    if (btnFooter && !btnFooter.dataset.bound) {
      btnFooter.dataset.bound = 'true';
      btnFooter.addEventListener('click', function () {
        open({ fromFooter: true });
      });
    }
  }

  const PopuliReportAPI = {
    REPORT_EMAIL,
    REPORT_FORM_URL,
    init,
    open,
    close,
    buildReportText,
    collectMetadata
  };

  if (typeof window !== 'undefined') {
    window.PopuliReport = PopuliReportAPI;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliReportAPI;
  }
})();
