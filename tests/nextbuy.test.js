import { test, assert, equal, makeDays } from './harness.js';
import { nextBuys } from '../js/nextbuy.js';

const own = (name, category, over = {}) => ({ id: name, name, category, warmth: 'light', tags: ['casual'], qty: 1, ...over });
const place = (name) => ({ id: name, name, elevation: 0 });
const trip = (name, start, days, over = {}) => ({
  id: name, place: place(name), start, end: start, days, types: [], activities: {}, evenings: 'none',
  laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over,
});
const hot = (n, over = {}) => makeDays(n, { feelsMax: 30, feelsMin: 22, ...over });
const today = '2027-03-01';
const buy = (inventory, trips = []) => nextBuys({ inventory, trips, today });
const tops = ({ items }) => items.filter((it) => it.draft.category === 'top' && it.trips.length);

test('next buys: clothes bought for one trip are not bought again for the next', () => {
  const tees = [own('Tee', 'top', { kind: 'tshirt', qty: 2 })];
  const one = tops(buy(tees, [trip('Lamu', '2027-04-01', hot(5))]));
  equal(one.map((it) => [it.label, it.buy, it.trips]), [['T-shirts or short-sleeve tops', 3, ['Lamu']]]);
  // The second trip is longer, so it only adds the difference.
  const both = tops(buy(tees, [trip('Watamu', '2027-05-01', hot(7)), trip('Lamu', '2027-04-01', hot(5))]));
  equal(both.map((it) => [it.label, it.buy, it.have, it.trips, it.by]), [['T-shirts or short-sleeve tops', 5, 2, ['Lamu', 'Watamu'], '2027-04-01']]);
});

test('next buys: trips that have begun, and things ticked as bought, are left out', () => {
  const tees = [own('Tee', 'top', { kind: 'tshirt', qty: 2 })];
  equal(tops(buy(tees, [trip('Lamu', '2027-02-27', hot(5))])), []);
  // Ticked for the first trip, so the second, no longer, needs nothing either.
  const ticked = trip('Lamu', '2027-04-01', hot(5), { bought: { 'top-short': 3 } });
  equal(tops(buy(tees, [ticked, trip('Watamu', '2027-05-01', hot(5))])), []);
});

const gaps = (inventory, trips) => buy(inventory, trips).items.filter((it) => !it.trips.length).map((it) => [it.label, it.buy]);

test('next buys: a wardrobe with no warm coat or waterproof is told so', () => {
  equal(gaps([own('Blazer', 'outerwear', { kind: 'blazer', tags: ['smart'] })]), [['Warm coat', 1], ['Rain jacket', 1]]);
  equal(gaps([own('Parka', 'outerwear', { kind: 'coat', warmth: 'warm', tags: ['waterproof'] })]), []);
});

test('next buys: types with nothing recorded are named, never guessed at', () => {
  const { items, unrecorded } = buy([own('Tee', 'top', { kind: 'shirt', tags: ['smart'] })]);
  equal(items, []);
  equal(unrecorded, ['bottoms', 'jumpers and mid-layers', 'coats and jackets', 'shoes']);
  equal(buy([]).items, []);
});

test('next buys: too few bottoms for your tops, up to a sensible number', () => {
  const smart = { kind: 'trousers', tags: ['smart', 'casual'] };
  const wardrobe = (t, b) => [own('Shirt', 'top', { kind: 'shirt', tags: ['smart'], qty: t }), own('Chinos', 'bottom', { ...smart, qty: b })];
  equal(gaps(wardrobe(16, 2)), [['Trousers, jeans or other bottoms', 2]]);
  equal(gaps(wardrobe(16, 4)), []);
  equal(gaps(wardrobe(90, 6)), []); // nobody needs twenty pairs
});

test('next buys: a gap that a trip already asks for is listed once', () => {
  const cold = makeDays(4, { tMax: 4, feelsMax: 3, tMin: -1, feelsMin: -3, precipProb: 70, precip: 5 });
  const { items } = buy([own('Blazer', 'outerwear', { kind: 'blazer', tags: ['smart'] })], [trip('Oslo', '2027-04-01', cold)]);
  equal(items.map((it) => [it.label, it.trips]), [['Warm coat, ideally waterproof', ['Oslo']]]);
});

const find = (result, label) => result.items.find((it) => it.label === label);

test('next buys: names the closest things you own and why they do not do', () => {
  const coats = [
    own('Navy blazer', 'outerwear', { kind: 'blazer', tags: ['smart'] }),
    own('Denim jacket', 'outerwear', { kind: 'lightjacket' }),
    own('Old parka', 'outerwear', { kind: 'coat', warmth: 'warm' }),
  ];
  const rain = find(buy(coats), 'Rain jacket');
  equal(rain.closest.map((c) => [c.name, c.reason]), [['Denim jacket', 'not waterproof'], ['Old parka', 'not waterproof'], ['Navy blazer', 'blazer, not waterproof']]);
});

test('next buys: the ones you own that do suit come first, with no excuse given', () => {
  const inventory = [own('Vest', 'top', { kind: 'longsleeve' }), own('White tee', 'top', { kind: 'tshirt', colour: 'white', qty: 2 })];
  const tee = find(buy(inventory, [trip('Lamu', '2027-04-01', hot(5))]), 'T-shirts or short-sleeve tops');
  equal(tee.closest[0], { id: 'White tee', name: 'White tee', qty: 2, reason: '' });
  equal(tee.closest[1].reason, 'long-sleeve top');
});

test('next buys: suggests colours you lack over ones you have plenty of', () => {
  const pair = (colour, qty) => own(`${colour} jeans`, 'bottom', { kind: 'jeans', colour, qty });
  const inventory = [own('Tee', 'top', { kind: 'shirt', tags: ['smart'], qty: 24 }), pair('black', 3), pair('navy', 1), own('Chinos', 'bottom', { kind: 'trousers', colour: 'grey', tags: ['smart'] })];
  const { colours } = find(buy(inventory), 'Trousers, jeans or other bottoms');
  equal(colours, { pick: ['beige', 'brown'], most: { colour: 'black', count: 3 } });
  // With no colours recorded there is nothing to go on, so nothing is claimed.
  equal(find(buy([own('Blazer', 'outerwear', { kind: 'blazer' })]), 'Warm coat').colours, null);
});

test('next buys: says what you have plenty of, unless a trip still needs more', () => {
  const inventory = [own('Tee', 'top', { kind: 'tshirt', qty: 14 }), own('Shirt', 'top', { kind: 'shirt', tags: ['smart'], qty: 3 })];
  equal(buy(inventory).plenty, [{ category: 'top', kind: 'tshirt', label: 'T-shirt', count: 14 }]);
  equal(buy(inventory, [trip('Lamu', '2027-04-01', hot(30))]).plenty, []);
});

test('next buys: a gap you are not interested in stays off the list', () => {
  const coats = [own('Blazer', 'outerwear', { kind: 'blazer', tags: ['smart'] })];
  const result = nextBuys({ inventory: coats, trips: [], today, skip: ['gap-rain'] });
  equal([result.items.map((it) => it.label), result.skipped], [['Warm coat'], 1]);
});

test('next buys: types a trip needs but you have not recorded are named too', () => {
  const { unrecorded } = buy([own('Tee', 'top', { kind: 'tshirt', qty: 30 })], [trip('Lamu', '2027-04-01', hot(5), { types: ['beach'] })]);
  assert(unrecorded.includes('swimwear') && unrecorded.includes('socks'), unrecorded.join());
});

test('next buys: smart shoes are never suggested in white', () => {
  const inventory = [own('Boots', 'shoes', { kind: 'boots', colour: 'black', qty: 2 })];
  equal(find(buy(inventory), 'Smart shoes').colours, { pick: ['brown'], most: { colour: 'black', count: 2 } });
});
