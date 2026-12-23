import { test, assert, equal, makeDays, findItem } from './harness.js';
import { buildPackingList } from '../js/rules.js';
import { matchInventory } from '../js/rotation.js';
import { shoppingList, isBought, timeLeft } from '../js/shopping.js';

const trip = (over = {}) => ({ types: ['city'], international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const own = (name, category, over = {}) => ({ id: name, name, category, warmth: 'light', tags: ['casual'], qty: 1, ...over });
const shop = (t, days, inventory) => shoppingList(matchInventory(buildPackingList(t, days), inventory), inventory);
const hot = (n, over = {}) => makeDays(n, { feelsMax: 30, feelsMin: 22, ...over });

test('shopping: lists how many to buy of what you are short of', () => {
  const inventory = [own('Tee', 'top', { kind: 'tshirt', qty: 3 })];
  const list = matchInventory(buildPackingList(trip(), hot(5)), inventory);
  const line = findItem(list, 'top-short');
  const item = shoppingList(list, inventory).items.find((it) => it.id === 'top-short');
  equal([item.have, item.buy, item.need], [3, line.qty - 3, line.qty]);
});

test('shopping: nothing to buy when your clothes cover the trip', () => {
  const inventory = [own('Tee', 'top', { kind: 'tshirt', qty: 20 })];
  equal(shop(trip(), hot(5), inventory).items.filter((it) => it.draft.category === 'top'), []);
});

test('shopping: types with nothing recorded are named, not put on the list', () => {
  const { items, unrecorded } = shop(trip({ types: ['beach'] }), hot(5), [own('Tee', 'top', { kind: 'tshirt', qty: 20 })]);
  assert(unrecorded.includes('swimwear') && unrecorded.includes('socks'));
  assert(!unrecorded.includes('tops'));
  assert(!items.some((it) => it.id === 'swimwear' || it.id === 'socks'));
});

test('shopping: says what to look for, without repeating the name', () => {
  const wet = hot(5, { precipProb: 80 });
  const { items } = shop(trip({ evenings: 'some' }), wet, [own('Blazer', 'outerwear', { kind: 'blazer' }), own('Sandals', 'shoes', { kind: 'sandals' })]);
  equal(items.find((it) => it.id === 'rain-jacket').hints, ['waterproof']);
  equal(items.find((it) => it.id === 'shoes-smart').hints, []);
  const safari = shop(trip({ types: ['safari'] }), hot(5), [own('Old', 'top', { kind: 'tank' })]);
  equal(safari.items.find((it) => it.id === 'top-short').hints, ['linen or cotton', 'in beige, green, brown or grey']);
});

test('shopping: buying everything as drafted leaves nothing short', () => {
  const trips = [
    [trip({ evenings: 'some' }), hot(6, { precipProb: 80 })],
    [trip({ types: ['beach', 'safari'], evenings: 'most' }), hot(8)],
    [trip({ activities: { business: 3, golf: 2, hiking: 2, gym: 2 }, evenings: 'all' }), makeDays(7)],
    [trip({ activities: { ski: 3 } }), makeDays(7, { feelsMax: -2, feelsMin: -8, snow: 3 })],
  ];
  // One unsuitable thing of each type, so every type counts as recorded.
  const base = ['top', 'bottom', 'midlayer', 'outerwear', 'shoes', 'activewear', 'swimwear', 'underwear', 'socks', 'sleepwear']
    .map((c) => own(`Old ${c}`, c));
  trips.forEach(([t, days], i) => {
    const { items } = shop(t, days, base);
    assert(items.length, `trip ${i} starts short`);
    const bought = items.map((it) => ({ id: `new-${it.id}`, name: it.label, ...it.draft }));
    equal(shop(t, days, [...base, ...bought]).items.map((it) => it.id), [], `trip ${i}`);
  });
});

test('shopping: a tick lasts until you need more than you bought', () => {
  assert(!isBought({ id: 'a', buy: 1 }, undefined));
  assert(isBought({ id: 'a', buy: 2 }, { a: 2 }));
  assert(isBought({ id: 'a', buy: 1 }, { a: 2 }));
  assert(!isBought({ id: 'a', buy: 3 }, { a: 2 }));
});

test('shopping: counts down to the day you leave, then stops', () => {
  equal(timeLeft('2027-03-10', '2027-03-01'), '9 days until you leave');
  equal(timeLeft('2027-03-10', '2027-03-09'), 'You leave tomorrow');
  equal(timeLeft('2027-03-10', '2027-03-10'), 'You leave today');
  equal(timeLeft('2027-03-10', '2027-03-11'), null);
});
