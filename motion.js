// ============================================================================
// POPULI PLANNER MOTION SYSTEM (motion.js)
// Batch 2 subtle animations: card stagger, +10 XP float, XP counter roll-up,
// scaleX progress fill, sliding tab underline, calendar month cross-fade,
// cloud loading skeleton, and Guide accordion transitions.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  const STAGGER_CAP = 8;
  const STAGGER_STEP_MS = 30;
  const XP_ROLL_DURATION_MS = 400;
  const SKELETON_DELAY_MS = 300;
  const CLOUD_TIMEOUT_MS = 8000;
  const CLOUD_FALLBACK_MSG = "Couldn't reach cloud storage; showing data from this device. Changes may not be saved to your account until the connection returns.";

  let initialEntranceDone = false;
  let lastUnderlineTab = null;
  let lastMonthText = null;
  let lastAnimatedSelectedCalDate = null;
  let xpCounterRafId = null;

  let skeletonDelayTimer = null;
  let cloudTimeoutTimer = null;
  let isSkeletonLoading = false;
  let isSkeletonVisible = false;
  let tabResizeObserver = null;

  function isReducedMotion() {
    return typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * 2. Card entrance on first load and tab switches:
   * Cards fade and rise 8px with 30ms stagger, capped at first 8 cards.
   * Never replays on normal renderApp() updates unless isTabSwitch or first load.
   */
  function animateCardEntrance(panelEl, options) {
    const opts = options || {};
    if (!panelEl) return;

    const shouldPlay = Boolean(opts.isTabSwitch) || (!initialEntranceDone && opts.isInitialLoad);
    if (!shouldPlay) return;

    if (opts.isInitialLoad) {
      initialEntranceDone = true;
    }

    if (isReducedMotion()) return;

    const cards = panelEl.querySelectorAll('.assignment-card, .course-card, .archive-card, .guide-section');
    const limit = Math.min(cards.length, STAGGER_CAP);

    for (let i = 0; i < limit; i++) {
      const card = cards[i];
      card.style.setProperty('--motion-delay', `${i * STAGGER_STEP_MS}ms`);
      card.classList.remove('is-motion-entering');
      void card.offsetWidth;
      card.classList.add('is-motion-entering');

      const cleanupDelay = i * STAGGER_STEP_MS + 320;
      setTimeout(function () {
        card.classList.remove('is-motion-entering');
        card.style.removeProperty('--motion-delay');
      }, cleanupDelay);
    }
  }

  /**
   * 3. "+10 XP" float:
   * Spawns a small floating label near the checkbox that rises 24px and fades over 600ms.
   * Appended to document.body at checkbox rect so scheduled re-renders do not clip/kill it.
   */
  function spawnXpFloat(anchorEl, amount) {
    if (!anchorEl || typeof amount !== 'number' || amount <= 0) return;
    if (isReducedMotion()) return;

    const rect = anchorEl.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    const floatEl = document.createElement('span');
    floatEl.className = 'xp-float-label';
    floatEl.setAttribute('aria-hidden', 'true');
    floatEl.textContent = `+${amount} XP`;

    // Position once near the checkbox; animation uses transform & opacity only
    const leftPx = Math.max(8, Math.min(window.innerWidth - 72, Math.round(rect.left + rect.width / 2)));
    const topPx = Math.max(8, Math.round(rect.top - 4));
    floatEl.style.left = `${leftPx}px`;
    floatEl.style.top = `${topPx}px`;

    document.body.appendChild(floatEl);

    const removeEl = function () {
      if (floatEl.parentNode) {
        floatEl.parentNode.removeChild(floatEl);
      }
    };

    floatEl.addEventListener('animationend', removeEl, { once: true });
    setTimeout(removeEl, 700);
  }

  /**
   * 4. XP count number roll-up over ~400ms when XP increases.
   */
  function animateXpCounter(el, fromVal, toVal, nextLevelXp) {
    if (!el) return;

    if (xpCounterRafId !== null) {
      cancelAnimationFrame(xpCounterRafId);
      xpCounterRafId = null;
    }

    if (isReducedMotion() || fromVal === toVal) {
      el.textContent = `${toVal} / ${nextLevelXp} XP`;
      return;
    }

    const startTime = performance.now();
    const startVal = fromVal;
    const delta = toVal - startVal;

    function tick(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / XP_ROLL_DURATION_MS);
      // Ease-out cubic for smooth deceleration
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(startVal + delta * eased);
      el.textContent = `${current} / ${nextLevelXp} XP`;

      if (t < 1) {
        xpCounterRafId = requestAnimationFrame(tick);
      } else {
        el.textContent = `${toVal} / ${nextLevelXp} XP`;
        xpCounterRafId = null;
      }
    }

    xpCounterRafId = requestAnimationFrame(tick);
  }

  /**
   * 5. Sliding tab underline using transform on a single indicator element.
   */
  function updateTabUnderline(tabName, options) {
    const opts = options || {};
    const nav = document.querySelector('.top-bar-tabs');
    const underline = document.getElementById('tab-underline');
    if (!nav || !underline) return;

    nav.classList.add('has-tab-underline');

    const activeBtn = document.getElementById(`tab-btn-${tabName}`) ||
      nav.querySelector('.tab-btn[aria-selected="true"]');
    if (!activeBtn) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (navRect.width === 0 || btnRect.width === 0) return;

    const offsetX = btnRect.left - navRect.left + nav.scrollLeft;
    const widthPx = btnRect.width;

    const shouldAnimate = Boolean(opts.animate) && !isReducedMotion() && lastUnderlineTab !== null && lastUnderlineTab !== tabName;
    if (!shouldAnimate) {
      underline.classList.add('is-no-transition');
    } else {
      underline.classList.remove('is-no-transition');
    }

    underline.style.opacity = '1';
    underline.style.setProperty('--tab-underline-x', `${offsetX}px`);
    underline.style.setProperty('--tab-underline-width', `${widthPx}px`);

    if (!shouldAnimate) {
      void underline.offsetWidth;
      underline.classList.remove('is-no-transition');
    }

    lastUnderlineTab = tabName;
  }

  /**
   * 6. Weekly progress bar fills from 0 to its value once on page load, then only on changes.
   */
  function animateWeeklyFill(fillEl, targetScale, isInitialLoad) {
    if (!fillEl) return;
    const clamped = Math.max(0, Math.min(1, Number(targetScale) || 0));

    if (isInitialLoad && clamped > 0 && !isReducedMotion()) {
      fillEl.classList.add('is-no-transition');
      fillEl.style.transform = 'scaleX(0)';
      void fillEl.offsetWidth;
      fillEl.classList.remove('is-no-transition');
      requestAnimationFrame(function () {
        fillEl.style.transform = `scaleX(${clamped})`;
      });
    } else {
      fillEl.style.transform = `scaleX(${clamped})`;
    }
  }

  /**
   * 7a. Calendar month label cross-fade on change.
   */
  function crossFadeCalendarMonth(titleEl, newText) {
    if (!titleEl) return;

    if (lastMonthText === null || lastMonthText === newText || isReducedMotion()) {
      titleEl.textContent = newText;
      lastMonthText = newText;
      return;
    }

    const oldText = lastMonthText;
    lastMonthText = newText;

    // Cross-fade via brief outgoing span + incoming span inside relative container
    titleEl.textContent = '';

    const incomingSpan = document.createElement('span');
    incomingSpan.className = 'calendar-month-incoming';
    incomingSpan.textContent = newText;

    const outgoingSpan = document.createElement('span');
    outgoingSpan.className = 'calendar-month-outgoing';
    outgoingSpan.setAttribute('aria-hidden', 'true');
    outgoingSpan.textContent = oldText;

    titleEl.appendChild(incomingSpan);
    titleEl.appendChild(outgoingSpan);

    setTimeout(function () {
      if (titleEl.contains(outgoingSpan)) {
        titleEl.textContent = newText;
      }
    }, 240);
  }

  /**
   * 7b. Track whether the selected calendar day changed so the soft accent ring
   * only fades in when a new date is selected, never on unrelated re-renders.
   */
  function consumeSelectedDateAnimation(selectedDateKey) {
    if (!selectedDateKey) {
      lastAnimatedSelectedCalDate = null;
      return false;
    }
    if (selectedDateKey !== lastAnimatedSelectedCalDate) {
      lastAnimatedSelectedCalDate = selectedDateKey;
      return !isReducedMotion();
    }
    return false;
  }

  /**
   * 8. Guide tab accordions: smooth open and close using opacity and transform (no height animation).
   */
  function bindAccordionMotion(detailsEl) {
    if (!detailsEl || detailsEl.dataset.motionAccordionBound === 'true') return;
    detailsEl.dataset.motionAccordionBound = 'true';

    const summary = detailsEl.querySelector('summary');
    const body = detailsEl.querySelector('.guide-section-body');
    if (!summary || !body) return;

    summary.addEventListener('click', function (event) {
      if (isReducedMotion()) return;

      if (detailsEl.open) {
        // Intercept close to animate opacity + transform before closing
        event.preventDefault();
        if (detailsEl.classList.contains('is-closing')) return;
        detailsEl.classList.add('is-closing');

        const finishClose = function () {
          detailsEl.classList.remove('is-closing');
          detailsEl.open = false;
        };

        body.addEventListener('animationend', finishClose, { once: true });
        setTimeout(finishClose, 160);
      } else {
        // Native toggle will open it; add brief opening class
        detailsEl.classList.remove('is-closing');
      }
    });
  }

  /**
   * 9. Cloud Loading Skeleton (> 300ms delay threshold, 8s fail-safe timeout, zero layout jump).
   */
  function showCloudFallbackNotice(message) {
    const notice = document.getElementById('cloud-fallback-notice');
    const textEl = document.getElementById('cloud-fallback-text');
    if (textEl) {
      textEl.textContent = message || CLOUD_FALLBACK_MSG;
    }
    if (notice) {
      notice.style.display = 'flex';
    }
    if (typeof window.showAuthToast === 'function') {
      try {
        window.showAuthToast(message || CLOUD_FALLBACK_MSG, 'info', 5000);
      } catch (e) {}
    }
  }

  function hideCloudFallbackNotice() {
    const notice = document.getElementById('cloud-fallback-notice');
    if (notice) {
      notice.style.display = 'none';
    }
  }

  function setBusyState(isBusy) {
    const mainColumn = document.getElementById('planner-main-column');
    const skeleton = document.getElementById('cloud-loading-skeleton');
    if (mainColumn) {
      mainColumn.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    }
    if (skeleton) {
      skeleton.setAttribute('aria-busy', isBusy ? 'true' : 'false');
    }
  }

  function showSkeletonDOM() {
    const skeleton = document.getElementById('cloud-loading-skeleton');
    const mainContent = document.getElementById('main-content');
    const emptyBox = document.getElementById('welcome-empty-state');
    if (!skeleton) return;

    isSkeletonVisible = true;
    setBusyState(true);
    skeleton.style.display = 'flex';
    if (mainContent) mainContent.style.display = 'none';
    if (emptyBox) emptyBox.style.display = 'none';
  }

  function startCloudLoading(options) {
    const opts = options || {};
    const timeoutMs = (typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0)
      ? opts.timeoutMs
      : CLOUD_TIMEOUT_MS;

    hideCloudFallbackNotice();

    if (skeletonDelayTimer) {
      clearTimeout(skeletonDelayTimer);
      skeletonDelayTimer = null;
    }
    if (cloudTimeoutTimer) {
      clearTimeout(cloudTimeoutTimer);
      cloudTimeoutTimer = null;
    }

    isSkeletonLoading = true;

    skeletonDelayTimer = setTimeout(function () {
      skeletonDelayTimer = null;
      if (isSkeletonLoading) {
        showSkeletonDOM();
      }
    }, SKELETON_DELAY_MS);

    // Fail-safe timeout: ensure skeleton never locks the app if cloud is blocked or unresponsive
    cloudTimeoutTimer = setTimeout(function () {
      cloudTimeoutTimer = null;
      if (isSkeletonLoading) {
        stopCloudLoading({ failed: true, reason: 'timeout' });
      }
    }, timeoutMs);
  }

  function stopCloudLoading(options) {
    const opts = options || {};
    isSkeletonLoading = false;

    if (skeletonDelayTimer) {
      clearTimeout(skeletonDelayTimer);
      skeletonDelayTimer = null;
    }
    if (cloudTimeoutTimer) {
      clearTimeout(cloudTimeoutTimer);
      cloudTimeoutTimer = null;
    }

    setBusyState(false);

    const skeleton = document.getElementById('cloud-loading-skeleton');
    const mainContent = document.getElementById('main-content');

    if (skeleton) {
      skeleton.style.display = 'none';
    }
    if (mainContent) {
      mainContent.style.display = 'block';
      if (isSkeletonVisible && !isReducedMotion()) {
        mainContent.classList.remove('is-skeleton-resolved');
        void mainContent.offsetWidth;
        mainContent.classList.add('is-skeleton-resolved');
        setTimeout(function () {
          mainContent.classList.remove('is-skeleton-resolved');
        }, 260);
      }
    }
    isSkeletonVisible = false;

    if (opts.failed) {
      if (typeof window.renderApp === 'function') {
        try { window.renderApp(); } catch (e) {}
      }
      if (typeof window.updateSyncStatus === 'function') {
        try { window.updateSyncStatus('local'); } catch (e) {}
      }
      showCloudFallbackNotice(opts.message || CLOUD_FALLBACK_MSG);
    } else if (opts.reason !== 'signed_out') {
      hideCloudFallbackNotice();
    } else {
      hideCloudFallbackNotice();
    }
  }

  function init() {
    // Dismiss button for cloud fallback notice
    const dismissBtn = document.getElementById('btn-cloud-fallback-dismiss');
    if (dismissBtn && !dismissBtn.dataset.bound) {
      dismissBtn.dataset.bound = 'true';
      dismissBtn.addEventListener('click', hideCloudFallbackNotice);
    }

    // Reposition sliding tab underline on window resize without transition
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', function () {
        if (lastUnderlineTab) {
          updateTabUnderline(lastUnderlineTab, { animate: false });
        }
      });
    }

    // Reposition sliding tab underline if any tab's label width changes (e.g. Archive badge count)
    if (typeof ResizeObserver !== 'undefined') {
      if (tabResizeObserver) {
        tabResizeObserver.disconnect();
      }
      tabResizeObserver = new ResizeObserver(function () {
        if (lastUnderlineTab) {
          updateTabUnderline(lastUnderlineTab, { animate: false });
        }
      });
      document.querySelectorAll('.top-bar-tabs .tab-btn').forEach(function (btn) {
        tabResizeObserver.observe(btn);
      });
    }
  }

  const PopuliMotionAPI = {
    init,
    animateCardEntrance,
    spawnXpFloat,
    animateXpCounter,
    updateTabUnderline,
    animateWeeklyFill,
    crossFadeCalendarMonth,
    consumeSelectedDateAnimation,
    bindAccordionMotion,
    startCloudLoading,
    stopCloudLoading
  };

  if (typeof window !== 'undefined') {
    window.PopuliMotion = PopuliMotionAPI;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliMotionAPI;
  }
})();
