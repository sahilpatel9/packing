// Notices when a newer version of the app has been published while this one is still open.
// The installed Mac app can stay open for weeks, and an open page never picks up new code by itself.
//
// GitHub Pages stamps every file with the time of the latest publish, so the page's own date is
// the version that is running, and asking for that date again says whether there is a newer one.

const CHECK_GAP = 60_000; // at most one check a minute

export function isNewer(lastModified, loadedAt) {
  const published = Date.parse(lastModified || '');
  return Number.isFinite(published) && Number.isFinite(loadedAt) && published > loadedAt;
}

// Calls `onNew` once, the first time you come back to the app after an update.
export function watchForUpdate(onNew) {
  const loadedAt = Date.parse(document.lastModified);
  let checkedAt = Date.now();
  let found = false;
  async function check() {
    if (found || document.visibilityState !== 'visible' || Date.now() - checkedAt < CHECK_GAP) return;
    checkedAt = Date.now();
    try {
      const res = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
      if (found || !res.ok || !isNewer(res.headers.get('last-modified'), loadedAt)) return;
      found = true;
      onNew();
    } catch {
      // Offline: try again next time.
    }
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
}
