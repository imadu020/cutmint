/* CutMint PWA registration + honest offline badge.
   The badge only claims "offline ready" after the service worker is
   active, which means the precache finished. It never claims features
   that need the network work offline (the FFmpeg export engine is only saved after its first online use). */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;

  var READY_TEXT = "Offline ready \u2014 editor opens offline. Export engine (~32 MB) saves after first online use.";
  var OFFLINE_TEXT = "You're offline \u2014 saved editor loaded; export works only if the engine was saved before.";
  var ACCENT = '#d81b60';
  var deferredInstall = null;
  var badge = null, badgeText = null, installBtn = null, hideTimer = null;
  var swReady = false;

  function buildBadge() {
    if (badge) return badge;
    var style = document.createElement('style');
    style.textContent =
      '#pwa-badge{position:fixed;left:12px;bottom:12px;z-index:9999;display:flex;align-items:center;gap:8px;' +
      'max-width:min(420px,calc(100vw - 24px));background:#111827;color:#fff;border:1px solid rgba(255,255,255,.25);' +
      'border-radius:999px;padding:8px 8px 8px 12px;font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35)}' +
      '#pwa-badge .pwa-dot{flex:0 0 auto;width:9px;height:9px;border-radius:50%;background:' + ACCENT + '}' +
      '#pwa-badge.pwa-offline .pwa-dot{background:#f59e0b}' +
      '#pwa-badge button{flex:0 0 auto;border:0;border-radius:999px;cursor:pointer;font:inherit;font-weight:700}' +
      '#pwa-install{background:' + ACCENT + ';color:#111827;padding:5px 12px}' +
      '#pwa-close{background:transparent;color:#d1d5db;padding:5px 8px}';
    document.head.appendChild(style);

    badge = document.createElement('div');
    badge.id = 'pwa-badge';
    badge.setAttribute('role', 'status');
    var dot = document.createElement('span'); dot.className = 'pwa-dot'; dot.setAttribute('aria-hidden', 'true');
    badgeText = document.createElement('span');
    installBtn = document.createElement('button');
    installBtn.id = 'pwa-install'; installBtn.type = 'button'; installBtn.textContent = 'Install app';
    installBtn.hidden = true;
    installBtn.addEventListener('click', function () {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function () { deferredInstall = null; installBtn.hidden = true; });
    });
    var closeBtn = document.createElement('button');
    closeBtn.id = 'pwa-close'; closeBtn.type = 'button'; closeBtn.textContent = '\u00d7';
    closeBtn.setAttribute('aria-label', 'Dismiss offline notice');
    closeBtn.addEventListener('click', function () {
      badge.hidden = true;
      try { sessionStorage.setItem('pwa-badge-dismissed', '1'); } catch (e) {}
    });
    badge.appendChild(dot); badge.appendChild(badgeText);
    badge.appendChild(installBtn); badge.appendChild(closeBtn);
    document.body.appendChild(badge);
    return badge;
  }

  function show() {
    if (!swReady) return; /* never claim offline-ready before precache done */
    var offline = !navigator.onLine;
    var dismissed = false;
    try { dismissed = sessionStorage.getItem('pwa-badge-dismissed') === '1'; } catch (e) {}
    if (dismissed && !offline) return;
    buildBadge();
    badge.hidden = false;
    badge.classList.toggle('pwa-offline', offline);
    badgeText.textContent = offline ? OFFLINE_TEXT : READY_TEXT;
    installBtn.hidden = !deferredInstall;
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    /* Online + ready is a one-time reassurance: fade it away so it
       never sits over the tool. Offline (or an install offer) stays. */
    if (!offline && !deferredInstall) {
      hideTimer = setTimeout(function () { if (badge) badge.hidden = true; }, 8000);
    }
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstall = e;
    show();
  });
  window.addEventListener('appinstalled', function () {
    deferredInstall = null;
    if (installBtn) installBtn.hidden = true;
  });
  window.addEventListener('offline', show);
  window.addEventListener('online', show);

  function register() {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function () { swReady = true; show(); })
      .catch(function () { /* no SW, no badge: never fake offline support */ });
  }
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
})();
