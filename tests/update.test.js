import { test, assert, equal } from './harness.js';
import { isNewer } from '../js/update.js';

test('update: only a later publish counts as a new version', () => {
  const loaded = Date.parse('Wed, 23 Dec 2026 12:26:42 GMT');
  assert(isNewer('Wed, 23 Dec 2026 12:26:43 GMT', loaded));
  equal(isNewer('Wed, 23 Dec 2026 12:26:42 GMT', loaded), false, 'the same version');
  equal(isNewer('Mon, 07 Dec 2026 19:00:00 GMT', loaded), false, 'an old copy still being served');
});

test('update: a missing or unreadable date never prompts', () => {
  equal(isNewer(null, 0), false);
  equal(isNewer('soon', 0), false);
  equal(isNewer('Wed, 23 Dec 2026 12:26:42 GMT', NaN), false);
});
