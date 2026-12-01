// ============================================================================
// POPULI PLANNER PWA MODULE (pwa.js)
// Service worker lifecycle, update detection toast, and offline indicators.
// Wrapped in an IIFE to eliminate shared scope pollution and duplicate globals.
// ============================================================================

(function () {
  'use strict';

  let swRegistration = null;

  function initServiceWorker() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    // Register service worker with safe error handling
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js')
        .then(function (registration) {
          swRegistration = registration;

          // Check if there is an existing worker waiting to take over
          if (registration.waiting) {
            showUpdateToast(registration);
          }

          // Listen for a newly discovered service worker installation
          registration.addEventListener('updatefound', function () {
            const installingWorker = registration.installing;
            if (!installingWorker) return;

            installingWorker.addEventListener('statechange', function () {
              if (installingWorker.state === 'installed') {
                if (navigator.serviceWorker.controller) {
                  // A new version has been downloaded and is waiting
                  showUpdateToast(registration);
                }
              }
            });
          });
        })
        .catch(function (error) {
          // Graceful fallback - app continues running perfectly
          console.warn('[PWA] Service Worker registration failed (running in standard web mode):', error);
        });

      // Reload page once the new service worker has taken control
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    });
  }

  function showUpdateToast(registration) {
    const toast = document.getElementById('pwa-update-toast');
    const refreshBtn = document.getElementById('btn-pwa-refresh');
    if (!toast) return;

    toast.style.display = 'flex';
    toast.classList.remove('is-sliding-in');
    void toast.offsetWidth;
    toast.classList.add('is-sliding-in');

    if (refreshBtn) {
      refreshBtn.onclick = function () {
        if (registration && registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        } else {
          window.location.reload();
        }
      };
    }
  }

  function initNetworkStatusListeners() {
    if (typeof window === 'undefined') return;

    const banner = document.getElementById('offline-banner');

    function updateOnlineStatus() {
      if (!banner) return;
      if (!navigator.onLine) {
        banner.style.display = 'flex';
      } else {
        banner.style.display = 'none';
      }
    }

    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    // Initial check
    if (!navigator.onLine) {
      updateOnlineStatus();
    }
  }

  // Initialize features safely
  initServiceWorker();
  initNetworkStatusListeners();

  // Expose clean public API on window
  const PopuliPWA = {
    getRegistration: function () {
      return swRegistration;
    },
    showUpdateToast: showUpdateToast
  };

  if (typeof window !== 'undefined') {
    window.PopuliPWA = PopuliPWA;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PopuliPWA;
  }
})();
