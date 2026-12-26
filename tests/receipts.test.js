import { test, assert, equal } from './harness.js';
import { parseBackup } from '../js/store.js';
import { receiptLink, readReceiptLink, readBought, receiptRequest, checkFrom, reviewReceipts, addReceipts } from '../js/receipts.js';

const APP = 'https://example.test/packing/';
const thrown = (fn) => { try { fn(); } catch (err) { return err.message; } return ''; };

test('receipts: a link carries clothes to the app with details worked out', () => {
  const link = receiptLink(APP, [{ name: 'Navy merino jumper', qty: 2, shop: 'Uniqlo', date: '2026-11-03' }]);
  assert(link.startsWith(`${APP}#add=`), 'opens the app');
  equal(readReceiptLink(link), {
    items: [{ name: 'Navy merino jumper', category: 'midlayer', kind: 'jumper', colour: 'navy', material: 'wool', warmth: 'warm', tags: ['casual'], qty: 2, shop: 'Uniqlo', date: '2026-11-03' }],
    skipped: [],
  });
});

test('receipts: a link that is not one, or was cut short, says so plainly', () => {
  const whole = receiptLink(APP, [{ name: 'Blue polo' }]);
  for (const text of ['', 'https://example.test/packing/#clothes', whole.slice(0, -6), `${APP}#add=%7B%7D`, `${APP}#add=%E0%A4%A`]) {
    assert(thrown(() => readReceiptLink(text)).includes('Copy the whole link'), text);
  }
});

test('receipts: a link can be pasted with other words around it', () => {
  const link = receiptLink(APP, [{ name: "Men's shorts (navy)" }]);
  equal(readReceiptLink(`Here it is: ${link} \n`).items.map((it) => it.name), ["Men's shorts (navy)"]);
  equal(readReceiptLink(`[Open in Packing](${link})`).items.length, 1);
});

test('receipts: things that are not clothes are left out by name, and odd values are tidied', () => {
  const { items, skipped } = readReceiptLink(receiptLink(APP, [
    { name: 'Gift card' }, null, { name: 'Blue polo', qty: 5000, shop: 'S'.repeat(200), date: 'last week' },
  ]));
  equal(skipped, ['Gift card', 'Unnamed item']);
  equal([items[0].qty, items[0].shop.length, items[0].date], [99, 40, '']);
});

// ---- Checking against what you own
const bought = (name, over = {}) => readReceiptLink(receiptLink(APP, [{ name, shop: 'Uniqlo', date: '2026-11-03', ...over }])).items[0];
const owned = (name, over = {}) => { const { shop, date, ...it } = bought(name, over); return { id: name, ...it }; };
const verdict = (item, inventory, added = []) => {
  const [row] = reviewReceipts([item], inventory, added);
  return [row.status, row.match?.name ?? ''];
};

test('receipts: something you do not have is new', () => {
  equal(verdict(bought('Blue polo'), [owned('White T-shirt')]), ['new', '']);
});

test('receipts: the same piece again is another one of it', () => {
  equal(verdict(bought('Blue polo'), [owned('blue polo ')]), ['another', 'blue polo']);
});

test('receipts: the same name in another colour is a different piece', () => {
  equal(verdict(bought('Crew neck T-shirt', { colour: 'Black' }), [owned('Crew neck T-shirt', { colour: 'White' })]), ['new', '']);
});

test('receipts: a like piece under another name may be the same one, added by hand', () => {
  equal(verdict(bought('Navy merino jumper'), [owned('Old navy sweater')]), ['similar', 'Old navy sweater']);
  equal(verdict(bought('Merino jumper'), [owned('Old navy sweater')]), ['new', ''], 'no colour to go by');
});

// ---- Adding what you chose
const counts = (inventory) => inventory.map((it) => [it.name, it.qty]);
const newIds = () => { let n = 0; return () => `new-${(n += 1)}`; };

test('receipts: new pieces join your clothes, and another of a piece raises its count', () => {
  const mine = [owned('Blue polo', { qty: 2 }), owned('Old navy sweater')];
  const { inventory } = addReceipts([bought('Blue polo'), bought('Navy merino jumper', { qty: 2 })], mine, [], newIds());
  equal(counts(inventory), [['Blue polo', 3], ['Old navy sweater', 1], ['Navy merino jumper', 2]]);
  equal(inventory[2], { id: 'new-1', name: 'Navy merino jumper', category: 'midlayer', kind: 'jumper', colour: 'navy', material: 'wool', warmth: 'warm', tags: ['casual'], qty: 2 });
  equal(counts(mine), [['Blue polo', 2], ['Old navy sweater', 1]], 'your list is not changed in place, so it can be undone');
});

test('receipts: the same new piece on two receipts becomes one entry', () => {
  const { inventory } = addReceipts([bought('Blue polo'), bought('Blue polo', { date: '2026-12-01' })], [], [], newIds());
  equal(counts(inventory), [['Blue polo', 2]]);
});

test('receipts: opening the same link again shows its pieces as already added', () => {
  const item = bought('Blue polo');
  const { inventory, added } = addReceipts([item], [], [], newIds());
  equal(verdict(item, inventory, added), ['added', 'Blue polo']);
  equal(verdict(bought('Blue polo', { date: '2026-12-01' }), inventory, added), ['another', 'Blue polo'], 'a later order still counts');
});

test('receipts: a piece from a receipt with no shop or date is never taken as already added', () => {
  const item = bought('Blue polo', { shop: '', date: '' });
  const { inventory, added } = addReceipts([item], [], [], newIds());
  equal(verdict(item, inventory, added), ['another', 'Blue polo']);
});

test('receipts: a piece is never counted under an entry with no colour set', () => {
  const plain = { ...owned('Crew T-shirt'), id: 'plain' };
  const white = { ...owned('Crew T-shirt', { colour: 'White' }), id: 'white' };
  equal(verdict(bought('Crew T-shirt', { colour: 'Black' }), [plain]), ['similar', 'Crew T-shirt'], 'may be the same one');
  const { inventory } = addReceipts([bought('Crew T-shirt', { colour: 'White' }), bought('Crew T-shirt', { colour: 'Black' })], [plain, white], [], newIds());
  equal(inventory.map((it) => [it.id, it.colour, it.qty]), [['plain', '', 1], ['white', 'white', 2], ['new-1', 'black', 1]]);
});

test('receipts: a backup carries the receipts already added, and an older one has none', () => {
  const file = (prefs) => JSON.stringify({ app: 'packing', inventory: [], trips: [], prefs });
  equal(parseBackup(file({ receipts: ['uniqlo|2026-11-03|top|blue|blue polo', 7] })).receipts, ['uniqlo|2026-11-03|top|blue|blue polo']);
  equal(parseBackup(file({ unit: 'C' })).receipts, []);
  equal(parseBackup(JSON.stringify({ inventory: [] })).receipts, []);
});

// ---- Asking Claude from inside the app, and pasting its answer back
const ANSWER = '[{"name":"Navy merino jumper","category":"midlayer","kind":"jumper","colour":"navy","material":"wool","qty":2,"shop":"Uniqlo","date":"2026-11-03"}]';

test('receipts: a list copied from Claude reads the same as a link, whatever is around it', () => {
  const expected = { items: [{ name: 'Navy merino jumper', category: 'midlayer', kind: 'jumper', colour: 'navy', material: 'wool', warmth: 'warm', tags: ['casual'], qty: 2, shop: 'Uniqlo', date: '2026-11-03' }], skipped: [] };
  equal(readBought(ANSWER), expected);
  equal(readBought(`Found [1] piece:\n\`\`\`json\n${ANSWER}\n\`\`\`\nAnything else?`), expected);
  equal(readBought(receiptLink(APP, JSON.parse(ANSWER))), expected, 'links still work');
});

test('receipts: an answer that is not a list, or was cut short, says what to copy', () => {
  for (const text of ['', 'There are no new clothes.', ANSWER.slice(0, -4), '[{"name": }]']) {
    assert(thrown(() => readBought(text)).includes('Copy the whole answer'), text);
  }
  assert(thrown(() => readBought(`${APP}#add=%7B%7D`)).includes('Copy the whole link'), 'a broken link is still called a link');
});

test('receipts: pasting back the message meant for Claude is caught, not taken as clothes', () => {
  assert(thrown(() => readBought(receiptRequest('2026-12-17'))).includes('message for Claude'));
});

test('receipts: the message says how far back to look, and fits in a link', () => {
  const message = receiptRequest('2026-12-17');
  assert(message.includes('17 December 2026'), message);
  assert(message.includes('Leave out novelty bags and gift bags'), message);
  assert(encodeURIComponent(message).length < 8000, 'short enough to open Claude with');
});

test('receipts: each check starts a week before the newest receipt already added', () => {
  const added = ['uniqlo|2026-11-03|top|blue|blue polo', 'arket|2026-12-20|top|white|t-shirt', 'gap|2026-12-01|top||polo'];
  equal(checkFrom(added, '2026-12-26'), '2026-12-13');
});

test('receipts: with no receipts yet, or only ones dated in the future, a check covers three months', () => {
  equal(checkFrom([], '2026-12-26'), '2026-09-27');
  equal(checkFrom(['uniqlo|2027-05-01|top|blue|blue polo'], '2026-12-26'), '2026-09-27');
});

test('receipts: a piece added days ago is not counted again when Claude words its receipt differently', () => {
  const first = bought('White T-shirt', { shop: 'Arket', date: '2026-12-20' });
  const { inventory, added } = addReceipts([first], [], [], newIds());
  equal(verdict(bought('White T-shirt', { shop: 'ARKET UK', date: '2026-12-20' }), inventory, added), ['similar', 'White T-shirt'], 'another name for the shop');
  equal(verdict(bought('White T-shirt', { shop: 'Arket', date: '2026-12-22' }), inventory, added), ['similar', 'White T-shirt'], 'the day it was sent');
  equal(verdict(bought('White T-shirt', { shop: 'Arket', date: '2026-12-28' }), inventory, added), ['another', 'White T-shirt'], 'over a week later is a new order');
});
