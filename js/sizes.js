// Your regular sizes, used in the text you copy for Claude. The clothes list has no sizes in it, so
// they are typed in, or read from receipts by Claude and passed on in a link for you to check.
// Pure functions, no browser APIs.

import { packed } from './receipts.js';

export const SIZES = [
  { id: 'tops', label: 'Tops and jumpers', example: 'Medium' },
  { id: 'shirts', label: 'Smart shirts', example: '15.5 collar, slim' },
  { id: 'coats', label: 'Coats and jackets', example: 'Medium' },
  { id: 'trousers', label: 'Trousers and jeans', example: '32 waist, 32 leg' },
  { id: 'shoes', label: 'Shoes', example: 'UK 9' },
];

export const LONGEST = 60;
const MARK = '#sizes=';

// Only the sizes that were given, each on one line.
export function cleanSizes(sizes) {
  const given = SIZES.map(({ id }) => [id, String(sizes?.[id] ?? '').replace(/\s+/g, ' ').trim().slice(0, LONGEST)]);
  return Object.fromEntries(given.filter(([, size]) => size));
}

export const sizesLink = (app, sizes) => `${app}${MARK}${packed(cleanSizes(sizes))}`;
export const isSizesLink = (hash) => hash.startsWith(MARK);

// Anyone could write a link, so only sizes this app knows about are read from it.
export function readSizesLink(text) {
  let sizes = {};
  try {
    sizes = cleanSizes(JSON.parse(decodeURIComponent(String(text).match(/#sizes=([^\s)\]>"']+)/)[1])));
  } catch { /* handled below */ }
  if (!Object.keys(sizes).length) throw new Error('That is not a complete sizes link. Open the whole link from Claude and try again.');
  return sizes;
}
