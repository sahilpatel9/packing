import { test, assert, equal } from './harness.js';
import { askForCheck, answerTo } from '../js/check.js';
import { readBought } from '../js/receipts.js';

// A shared file that someone else saves to first, `clashes` times over.
function sharedFile(clashes = 0) {
  const file = { text: null, version: 0 };
  return {
    file,
    read: async () => ({ text: file.text, version: file.version }),
    write: async (text, version) => {
      if (clashes > 0) { clashes -= 1; file.version += 1; return false; }
      if (version !== file.version) return false;
      Object.assign(file, { text, version: version + 1 });
      return true;
    },
  };
}
const outcome = async (run) => { try { await run(); return ''; } catch (err) { return err.message; } };

const asked = sharedFile(2);
await askForCheck(asked, { id: 'abc', from: '2026-12-17', at: 5 });
test('check: a request is left for Claude, even when another device saves at the same moment', () => {
  const left = JSON.parse(asked.file.text);
  equal([left.id, left.at], ['abc', 5]);
  assert(left.request.includes('17 December 2026'), left.request);
});

const refused = await outcome(() => askForCheck(sharedFile(99), { id: 'abc', from: '2026-12-17', at: 5 }));
test('check: a request that cannot be left says so', () => {
  assert(refused.includes('Try again'), refused);
});

test('check: there is no answer until one comes for this very request', () => {
  for (const text of [null, '', '{"id": "ab', '[]', 'null', '{"id":"older","clothes":[]}']) equal(answerTo('abc', text), null, String(text));
});

test('check: clothes that were found can go straight to the review', () => {
  const answer = answerTo('abc', '{"id":"abc","clothes":[{"name":"Blue polo","shop":"Uniqlo","date":"2026-12-20"}]}');
  equal(answer.problem, '');
  equal(readBought(answer.clothes).items.map((it) => [it.name, it.shop]), [['Blue polo', 'Uniqlo']]);
});

test('check: nothing new is an answer too', () => {
  equal(answerTo('abc', '{"id":"abc","clothes":[]}'), { clothes: '', problem: '' });
});

test('check: a check that went wrong gives its reason, or a plain one', () => {
  equal(answerTo('abc', '{"id":"abc","problem":"Gmail is not connected."}'), { clothes: '', problem: 'Gmail is not connected.' });
  assert(answerTo('abc', '{"id":"abc"}').problem.length > 0, 'never left blank');
  assert(answerTo('abc', JSON.stringify({ id: 'abc', problem: 'x'.repeat(5000) })).problem.length <= 200, 'kept short');
});
