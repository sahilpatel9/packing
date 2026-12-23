import { test, assert, equal } from './harness.js';
import { searchWords, shopLinks, siteFrom, briefForClaude, DEFAULT_SHOPPING } from '../js/shops.js';

const rain = {
  key: 'gap-rain', label: 'Rain jacket', buy: 1, hints: ['waterproof'], trips: [], by: null, why: 'for wet days in any season',
  draft: { category: 'outerwear', kind: 'rainjacket', warmth: 'light', tags: ['waterproof'], qty: 1 },
  closest: [{ id: 'a', name: 'Denim jacket', qty: 1, reason: 'not waterproof' }],
  colours: { pick: ['navy', 'beige'], most: { colour: 'black', count: 3 } },
};
const tee = { ...rain, key: 't', label: 'T-shirts or short-sleeve tops', buy: 3, hints: ['linen or cotton'], trips: ['Lamu'], by: '2027-04-01', why: undefined,
  draft: { category: 'top', kind: 'tshirt', warmth: 'light', tags: ['casual'], qty: 3 }, closest: [], colours: null };

test('shops: searches in shop words, not packing-list words', () => {
  equal(searchWords(tee), 't-shirt');
  equal(searchWords(rain), 'waterproof rain jacket');
  equal(searchWords(rain, 'mens'), "men's waterproof rain jacket");
  equal(searchWords({ draft: { category: 'bottom', kind: 'trousers', warmth: 'mid', tags: ['smart', 'casual'] } }), 'trousers');
  equal(searchWords({ draft: { category: 'bottom', kind: 'trousers', warmth: 'mid', tags: ['smart'] } }), 'smart trousers');
  equal(searchWords({ draft: { category: 'outerwear', kind: 'coat', warmth: 'warm', tags: ['casual'] } }), 'warm coat');
  equal(searchWords({ draft: { category: 'socks', kind: '', warmth: 'mid', tags: ['casual'] } }), 'socks');
});

test('shops: links follow the countries and your own shops', () => {
  const uk = shopLinks(rain, { ...DEFAULT_SHOPPING, countries: ['uk'] });
  assert(uk.shops.length && !uk.shops.some((s) => s.name.includes('Jumia')));
  const both = shopLinks(rain, { ...DEFAULT_SHOPPING, countries: ['uk', 'ke'], custom: ['rohan.co.uk'] });
  equal(both.shops[0].name, 'rohan.co.uk'); // yours come first
  assert(both.shops[0].url.includes(encodeURIComponent('site:rohan.co.uk')));
  equal(both.shops.find((s) => s.name === 'Jumia').url, 'https://www.jumia.co.ke/catalog/?q=waterproof%20rain%20jacket');
  equal(both.offers.map((o) => o.name), ['UK offers', 'Kenya offers']);
});

test('shops: links carry only the search words, never your clothes or trips', () => {
  const { shops, offers } = shopLinks(tee, { ...DEFAULT_SHOPPING, notes: 'chest 40' });
  for (const { url } of [...shops, ...offers]) assert(url.startsWith('https://') && !/Lamu|chest|Denim/i.test(decodeURIComponent(url)), url);
});

test('shops: a shop can be typed as a name, an address or a whole link', () => {
  for (const typed of ['rohan.co.uk', 'www.Rohan.co.uk', 'https://www.rohan.co.uk/mens?x=1', ' rohan.co.uk/ ']) equal(siteFrom(typed), 'rohan.co.uk');
  for (const bad of ['', 'rohan', 'javascript:alert(1)', 'two words.com', '-x.com']) equal(siteFrom(bad), null, bad);
});

test('shops: the text for Claude has what is needed to search and avoid duplicates', () => {
  const text = briefForClaude({ items: [tee, rain], plenty: [{ label: 'Jeans', count: 9 }] }, { ...DEFAULT_SHOPPING, fit: 'mens', custom: ['rohan.co.uk'], notes: 'Size M, under £80' });
  for (const part of ["3 x men's t-shirt", 'by 1 April 2027', "1 x men's waterproof rain jacket", 'navy or beige', 'Denim jacket (not waterproof)', 'Jeans (9)', 'rohan.co.uk', 'Marks & Spencer', 'Jumia', 'UK and Kenya', 'Size M, under £80', 'discount code']) {
    assert(text.includes(part), `missing: ${part}\n${text}`);
  }
  assert(!text.includes('Lamu')); // where you are going is not needed to shop
});
