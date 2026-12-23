import { test, assert, equal, makeDays, findItem } from './harness.js';
import { buildPackingList } from '../js/rules.js';
import { matchInventory } from '../js/rotation.js';
import { parseClothesMarkdown } from '../js/importer.js';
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

test('shopping: clothing it cannot check against your clothes is named', () => {
  const freezing = makeDays(5, { feelsMax: -2, feelsMin: -8, snow: 3 });
  const { unchecked } = shop(trip({ activities: { ski: 3 } }), freezing, [own('Tee', 'top', { kind: 'tshirt' })]);
  equal(unchecked, [
    'Cap or sun hat',
    'Thermal base layers (top and leggings)',
    'Ski jacket and ski trousers',
    'Pairs of ski socks',
    'Ski gloves, goggles and neck warmer',
    'Warm hat, gloves and scarf',
  ]);
});

test('shopping: a cap is named to check, but gear and toiletries are not', () => {
  const tee = [own('Tee', 'top', { kind: 'tshirt' })];
  equal(shop(trip({ types: ['beach'] }), hot(5), tee).unchecked, ['Cap or sun hat']);
  equal(shop(trip({ activities: { golf: 1 } }), makeDays(5, { feelsMax: 12 }), tee).unchecked, ['Golf shoes', 'Golf glove, balls and cap']);
});

test('shopping: sports tops do not stand in for sports shorts', () => {
  const tops = [own('Gym top', 'activewear', { kind: 'activetop', qty: 9 })];
  for (const [activities, shorts, socks] of [
    [{ gym: 2 }, 'Workout shorts or leggings', 'Pairs of workout socks'],
    [{ sport: 2 }, 'Sports shorts or leggings', 'Pairs of sports socks'],
  ]) {
    const { items, unchecked } = shop(trip({ activities }), makeDays(5, { feelsMax: 12 }), tops);
    equal(items.filter((it) => it.draft.category === 'activewear').map((it) => [it.label, it.buy]), [[shorts, 2]]);
    assert(unchecked.includes(socks), socks);
  }
});

test('shopping: activewear saved without a kind is judged by its name', () => {
  const kit = (name, qty) => own(name, 'activewear', { kind: '', qty });
  const buy = (inventory) => shop(trip({ activities: { sport: 2 } }), makeDays(5, { feelsMax: 12 }), inventory)
    .items.filter((it) => it.draft.category === 'activewear').map((it) => [it.label, it.buy]);
  equal(buy([kit('Padel top', 4)]), [['Sports shorts or leggings', 2]]);
  equal(buy([kit('Tracksuit bottoms', 4)]), [['Sports tops', 2]]);
  // Socks and jackets are neither half of the outfit.
  equal(buy([kit('Sports socks', 6), kit('Running jacket', 2)]), [['Sports tops', 2], ['Sports shorts or leggings', 2]]);
  // A name that does not say can still be either.
  equal(buy([kit('Nike Dri-FIT', 4)]), []);
});

test('shopping: sports bras count as sports tops, one or many', () => {
  for (const name of ['Sports bra', 'Sports bras', 'Running bras']) {
    const kit = [own(name, 'activewear', { kind: '', qty: 4 }), own('Gym leggings', 'activewear', { kind: 'activebottom', qty: 4 })];
    const { items } = shop(trip({ activities: { gym: 2 } }), makeDays(5, { feelsMax: 12 }), kit);
    equal([name, items.filter((it) => it.draft.category === 'activewear').map((it) => it.label)], [name, []]);
  }
});

test('shopping: high-top shoes filed under Activewear are not sports tops', () => {
  for (const name of ['High-top trainers', 'Nike high tops', 'Low-top sneakers', 'Mid-top trainers', 'High-top and low-top trainers']) {
    const { items: [shoes] } = parseClothesMarkdown(`## Activewear\n- ${name} x4`);
    const kit = [{ id: 'shoes', ...shoes }, own('Gym leggings', 'activewear', { kind: 'activebottom', qty: 4 })];
    const { items } = shop(trip({ activities: { gym: 2 } }), makeDays(5, { feelsMax: 12 }), kit);
    equal([name, shoes.kind, items.filter((it) => it.draft.category === 'activewear').map((it) => [it.label, it.buy])], [name, '', [['Workout tops', 2]]]);
  }
});

test('shopping: a sports set fills both a top and a pair of shorts', () => {
  const buy = (...inventory) => shop(trip({ activities: { gym: 2 } }), makeDays(5, { feelsMax: 12 }), inventory)
    .items.filter((it) => it.draft.category === 'activewear').map((it) => [it.label, it.buy]);
  const kit = (name, qty) => own(name, 'activewear', { kind: '', qty });
  for (const name of ['Workout set', 'Padel top and shorts', 'Tracksuit', 'Football kit']) equal([name, buy(kit(name, 2))], [name, []]);
  equal(buy(kit('Workout set', 1)), [['Workout tops', 1], ['Workout shorts or leggings', 1]]);
  // A set of just one half, or of something else, is not an outfit.
  equal(buy(kit('Set of gym tops', 4)), [['Workout shorts or leggings', 2]]);
  equal(buy(kit('Gym kit bag', 4)), [['Workout tops', 2], ['Workout shorts or leggings', 2]]);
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
