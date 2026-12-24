// Tiny test harness that runs in a browser or any JavaScript shell.

export const results = [];

export function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, message: String(err && err.message ? err.message : err) });
  }
}

// For things that wait. Call it with `await` at the top level of a test file.
export async function testAsync(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, message: String(err && err.message ? err.message : err) });
  }
}

export function assert(cond, message = 'assertion failed') {
  if (!cond) throw new Error(message);
}

export function equal(actual, expected, message = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message ? message + ': ' : ''}expected ${e}, got ${a}`);
}

// Builds a run of weather days. `over` sets fields for every day; `each(i)` per day.
export function makeDays(n, over = {}, each = () => ({})) {
  return Array.from({ length: n }, (_, i) => ({
    date: `2027-03-${String(i + 1).padStart(2, '0')}`,
    tMax: 20, tMin: 12, feelsMax: 20, feelsMin: 12,
    precip: 0, precipProb: 0, snow: 0, wind: 10, uv: 3, sky: 'sun', source: 'forecast',
    ...over,
    ...each(i),
  }));
}

export const findItem = (list, id) => list.sections.flatMap((s) => s.items).find((it) => it.id === id);
export const qty = (list, id) => findItem(list, id)?.qty ?? 0;
