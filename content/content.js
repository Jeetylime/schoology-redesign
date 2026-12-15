/*
 * Redesign for Schoology — content script entry point.
 * All modules have registered themselves on `globalThis.SGYR` by now
 * (manifest order); start the lifecycle.
 */
(() => {
  'use strict';

  const SGYR = globalThis.SGYR;
  if (!SGYR || !SGYR.bootstrap) return;
  if (SGYR.__started) return; // Guard against double injection.
  SGYR.__started = true;

  SGYR.bootstrap.init().catch((err) => {
    SGYR.log.error('Startup failed; leaving Schoology unchanged.', err);
    SGYR.bootstrap.standDown();
  });
})();
