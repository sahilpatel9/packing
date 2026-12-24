import { test, assert, equal } from './harness.js';
import { sizesLink, readSizesLink, cleanSizes } from '../js/sizes.js';

const app = 'https://example.com/packing/';
const throws = (fn) => { try { fn(); } catch (err) { return err.message; } return ''; };

test('sizes: a link brings back the sizes put into it, after the # where the website never sees them', () => {
  const link = sizesLink(app, { tops: 'Medium (M)', trousers: '32 leg' });
  assert(link.startsWith(`${app}#sizes=`) && !/[\s()]/.test(link), link);
  equal(readSizesLink(link), { tops: 'Medium (M)', trousers: '32 leg' });
});

test('sizes: nothing in a link is trusted', () => {
  equal(readSizesLink(sizesLink(app, { tops: `  Me\ndium ${'x'.repeat(200)}`, hat: 'Large', shoes: 9, coats: null })), { tops: `Me dium ${'x'.repeat(52)}`, shoes: '9' });
  for (const bad of ['', '#sizes=', '#sizes=%7B', '#sizes=%5B%5D', '#sizes=null', '#sizes=%7B%7D']) {
    assert(/complete sizes link/.test(throws(() => readSizesLink(bad))), bad);
  }
});

test('sizes: only sizes you have given are kept', () => {
  equal(cleanSizes({ tops: ' Medium ', shoes: '   ' }), { tops: 'Medium' });
  equal(cleanSizes(undefined), {});
});
