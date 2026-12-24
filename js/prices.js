// The price range you want for each kind of clothing: { shirt: [30, 90] }, in whole pounds, with 0 for
// an open end. Picks outside a range are hidden from Something different.
// Pure functions, no browser APIs.

import { KINDS } from './catalog.js';
import { packed } from './receipts.js';

const MARK = '#prices=';
const HIGHEST = 9999;

export const PRICED = ['top', 'midlayer', 'outerwear', 'bottom'].flatMap((category) => KINDS[category]);

const pounds = (text) => {
  const n = Math.round(Number(String(text ?? '').replace(/[£,\s]/g, '')));
  return n > 0 && n <= HIGHEST ? n : 0;
};

// Only ranges for the kinds above, with the lower price first.
export function cleanPrices(prices) {
  const given = PRICED.map(({ id }) => {
    const range = Array.isArray(prices?.[id]) ? prices[id] : [];
    const [low, high] = [pounds(range[0]), pounds(range[1])];
    return [id, high && low > high ? [high, low] : [low, high]];
  });
  return Object.fromEntries(given.filter(([, [low, high]]) => low || high));
}

export function inPrice({ kind, now }, prices) {
  const range = cleanPrices(prices)[kind];
  return !range || (now >= range[0] && (!range[1] || now <= range[1]));
}

export const priceWords = ([low, high]) => (low && high ? `£${low} to £${high}` : low ? `£${low} or more` : `up to £${high}`);

export const pricesLink = (app, prices) => `${app}${MARK}${packed(cleanPrices(prices))}`;
export const isPricesLink = (hash) => hash.startsWith(MARK);

// Anyone could write a link, so only ranges this app knows about are read from it.
export function readPricesLink(text) {
  let prices = {};
  try {
    prices = cleanPrices(JSON.parse(decodeURIComponent(String(text).match(/#prices=([^\s)\]>"']+)/)[1])));
  } catch { /* handled below */ }
  if (!Object.keys(prices).length) throw new Error('That is not a complete price ranges link. Open the whole link from Claude and try again.');
  return prices;
}
