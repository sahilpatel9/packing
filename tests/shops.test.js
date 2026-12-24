import { test, assert, equal } from './harness.js';
import { searchWords, shopLinks, siteFrom, briefForClaude, usualShops, leaveOut, DEFAULT_SHOPPING } from '../js/shops.js';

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

const owned = (...names) => names.map((name) => ({ name, category: 'top', qty: 1 }));
const three = (shop) => owned(`${shop} navy shirt`, `${shop} white shirt`, `${shop} grey shirt`);

test('shops: the ones you buy from most come from the names of your clothes', () => {
  const list = [...three('Uniqlo'), ...owned('Uniqlo black T-shirt'), ...three('M&S'), ...owned('Zara white shirt', 'Plain blue shirt')];
  equal(usualShops(list), [
    { name: 'Uniqlo', site: 'uniqlo.com/uk', pieces: 4 },
    { name: 'Marks & Spencer', site: 'marksandspencer.com', pieces: 3 },
  ]); // one piece from Zara is not a habit
  equal(usualShops([]), []);
});

test('shops: twenty of the same thing count as one choice of shop', () => {
  equal(usualShops([{ name: 'Calvin Klein black boxer briefs', category: 'underwear', qty: 20 }]), []);
});

test('shops: a shop is found however its name is written', () => {
  equal(usualShops(owned('ted baker black jumper', 'Ted Baker navy jacket', 'Green Ted Baker jacket')).map((s) => s.name), ['Ted Baker']);
  equal(usualShops(owned('Marks and Spencer belt', 'M&S jumper', 'Marks & Spencer chinos')).map((s) => s.pieces), [3]);
  equal(usualShops(owned('Brown Next Pocket Jacket', 'Next navy shirt', 'next socks')).map((s) => s.name), ['Next']);
});

test('shops: everyday words are not taken for shops', () => {
  equal(usualShops(owned('Moss green jumper', 'Moss green shirt', 'Moss green socks')), []);
  equal(usualShops(owned('Shirt for next summer', 'Coat for next winter', 'Hat for next week')), []);
  equal(usualShops(owned('Nextdoor shirt', 'Nextdoor coat', 'Nextdoor hat')), []);
});

test('shops: your usual shops are searched after your favourites and before the rest, each once', () => {
  const usual = usualShops([...three('Reiss'), ...three('Next')]);
  const names = shopLinks(rain, { ...DEFAULT_SHOPPING, custom: ['rohan.co.uk'] }, usual).shops.map((s) => s.name);
  equal(names.slice(0, 3), ['rohan.co.uk', 'Next', 'Reiss']);
  equal(names.filter((n) => n === 'Next').length, 1);
  assert(names.includes('Jumia'));
});

test('shops: a usual shop you leave out, or already added as a favourite, is not repeated', () => {
  const usual = usualShops([...three('Reiss'), ...three('Next')]);
  const names = (over) => shopLinks(rain, { ...DEFAULT_SHOPPING, ...over }, usual).shops.map((s) => s.name);
  assert(!names({ without: ['reiss.com'] }).includes('Reiss'));
  assert(!names({ without: ['next.co.uk'] }).includes('Next')); // not brought back by the standard list
  assert(!names({ custom: ['reiss.com'] }).includes('Reiss'));
  assert(!names({ countries: ['ke'] }).includes('Reiss')); // these are UK shops
});

test('shops: the text for Claude names your usual shops and sizes', () => {
  const text = briefForClaude({ items: [rain], plenty: [] }, { ...DEFAULT_SHOPPING, sizes: { tops: 'Medium', shoes: '' } }, usualShops(three('Reiss')));
  assert(/shops first.*: Reiss, Marks & Spencer/.test(text), text);
  assert(text.includes('My usual sizes: tops and jumpers Medium.'), text);
  assert(!briefForClaude({ items: [rain], plenty: [] }, DEFAULT_SHOPPING).includes('My usual sizes'));
});

test('shops: a favourite typed as a plain address is the same shop as the usual one', () => {
  const names = shopLinks(rain, { ...DEFAULT_SHOPPING, custom: ['zara.com', 'uniqlo.com'] }, usualShops(three('Zara'))).shops.map((s) => s.name);
  equal(names.slice(0, 2), ['zara.com', 'uniqlo.com']);
  assert(!names.includes('Zara') && !names.includes('Uniqlo'), names.join());
});

test('shops: leaving a shop out counts only while it is one of your usual shops', () => {
  const names = shopLinks(rain, { ...DEFAULT_SHOPPING, without: ['next.co.uk'] }, []).shops.map((s) => s.name);
  assert(names.includes('Next')); // back on the standard list, where there is no tick box for it
});

test('shops: a choice about a shop that is not on screen is remembered', () => {
  const usual = usualShops([...three('Reiss'), ...three('Next')]);
  equal(leaveOut(['zara.com/uk', 'reiss.com'], usual, ['next.co.uk']), ['zara.com/uk', 'next.co.uk']);
});

test('shops: the text for Claude gives your price ranges', () => {
  const text = briefForClaude({ items: [rain], plenty: [] }, { ...DEFAULT_SHOPPING, prices: { tshirt: [15, 30], coat: [100, 0] } });
  assert(text.includes('What I would pay for each: T-shirt £15 to £30; coat £100 or more.'), text);
  assert(!briefForClaude({ items: [rain], plenty: [] }, DEFAULT_SHOPPING).includes('What I would pay'));
});
