// ==UserScript==
// @name         Divine Padlock (Dev)
// @namespace    https://github.com/Stro0dle/ultimate-padlock
// @version      1.0.6
// @description  Test build of Divine Padlock. Disable the normal script while using it.
// @author       Stro0dle
// @match        https://*.bondageprojects.elementfx.com/R*/*
// @match        https://*.bondage-europe.com/R*/*
// @match        https://*.bondageeurope.com/R*/*
// @match        https://*.bondageprojects.com/R*/*
// @match        https://*.bondage-asia.com/club/R*
// @icon64       data:image/svg+xml,<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="%238a5a1c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" fill="%23d4a64a"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.2" fill="%238a5a1c"/></svg>
// @homepageURL  https://github.com/Stro0dle/divine-padlock
// @updateURL    https://github.com/Stro0dle/divine-padlock/raw/dev/divine-padlock-dev.user.js
// @downloadURL  https://github.com/Stro0dle/divine-padlock/raw/dev/divine-padlock-dev.user.js
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  const load = (attempt) => {
    const script = document.createElement('script');
    script.crossOrigin = 'anonymous';
    script.src = `https://stro0dle.github.io/divine-padlock/dev/bundle.js?${Date.now()}`;
    script.onerror = () => {
      script.remove();
      if (attempt < 20) setTimeout(() => load(attempt + 1), Math.min(attempt * 3000, 15000));
    };
    document.head.appendChild(script);
  };
  load(1);
})();
