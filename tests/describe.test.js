import { test, assert, equal, makeDays, findItem, qty } from './harness.js';
import { readTripText, describeFound } from '../js/describe.js';
import { buildPackingList } from '../js/rules.js';
import { matchInventory } from '../js/rotation.js';

const trip = (over = {}) => ({ types: [], international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const ids = (list) => list.sections.flatMap((s) => s.items).map((it) => it.id);

// ---- Reading a description
test('describe: picks out kinds and activities with their counts', () => {
  const found = readTripText('A relaxed week in Kenya: safari, a few beach days and padel twice');
  equal(found.types, ['beach', 'safari']);
  equal(found.activities, { sport: 2 });
  equal(describeFound(found), ['Beach', 'Safari', 'Sport (2 sessions)']);
});

test('describe: reads numbers before and after the word', () => {
  equal(readTripText('3 days of hiking, two rounds of golf and a wedding').activities, { hiking: 3, golf: 2, formal: 1 });
  equal(readTripText('Golf 4 times, hiking for 2 days, a couple of nights out').activities, { hiking: 2, golf: 4, nightlife: 2 });
  equal(readTripText('10 day trip with tennis').activities, { sport: 1 }, 'the trip length is not a count');
});

test('describe: a plain casual trip ticks nothing', () => {
  equal(readTripText('Just a casual trip to see the country'), { types: [], activities: {} });
  equal(readTripText(''), { types: [], activities: {} });
  equal(readTripText(undefined), { types: [], activities: {} });
});

test('describe: common traps are not misread', () => {
  equal(readTripText('Working out most mornings').types, [], '"working out" is not a work trip');
  equal(readTripText('Working out most mornings').activities, { gym: 1 });
  equal(readTripText('Golf club dinner').activities, { golf: 1 }, 'a golf club is not a night out');
  equal(readTripText('Work conference, 3 days of meetings').types, ['business']);
  equal(readTripText('Work conference, 3 days of meetings').activities.business, 3);
});

// ---- Several kinds at once
test('kinds: a trip can be beach and safari together', () => {
  const days = makeDays(8, { feelsMax: 29, feelsMin: 17, uv: 9 });
  const both = ids(buildPackingList(trip({ types: ['beach', 'safari'] }), days));
  for (const id of ['shoes-sandals', 'swimwear', 'beach-bag', 'binoculars', 'repellent', 'sun-hat', 'safari-shirt']) {
    assert(both.includes(id), `expected ${id}`);
  }
  const beach = ids(buildPackingList(trip({ types: ['beach'] }), days));
  assert(!beach.includes('binoculars') && !beach.includes('safari-shirt'), 'beach alone has no safari gear');
});

test('kinds: no kind at all is a plain trip with a day bag', () => {
  const list = buildPackingList(trip(), makeDays(4));
  assert(ids(list).includes('day-bag'));
  assert(!ids(list).includes('beach-bag') && !ids(list).includes('binoculars'));
});

test('kinds: trips saved with a single type still work', () => {
  const days = makeDays(4, { feelsMax: 24 });
  equal(ids(buildPackingList({ ...trip(), types: undefined, type: 'beach' }, days)), ids(buildPackingList(trip({ types: ['beach'] }), days)));
});

test('safari: adds a warm layer for dawn drives and advice on colours', () => {
  const list = buildPackingList(trip({ types: ['safari'] }), makeDays(5, { feelsMax: 30, feelsMin: 20 }));
  assert(findItem(list, 'safari-layer'), 'warm layer even in hot weather');
  assert(list.notes.some((n) => n.includes('neutral colours')));
});

test('safari: neutral colours are picked first from your clothes', () => {
  const days = makeDays(4, { feelsMax: 30, feelsMin: 20 });
  const own = (name, colour) => ({ id: name, name, category: 'top', kind: 'tshirt', colour, material: 'cotton', warmth: 'light', tags: ['casual'], qty: 1 });
  const clothes = [own('Red tee', 'red'), own('White tee', 'white'), own('Beige tee', 'beige'), own('Green tee', 'green')];
  const picks = (types) => findItem(matchInventory(buildPackingList(trip({ types }), days), clothes), 'top-short').picks.map((p) => p.name);
  equal(picks(['safari']).slice(0, 2), ['Beige tee', 'Green tee']);
  equal(picks(['city']).slice(0, 2), ['Red tee', 'White tee']);
});

// ---- Sport and golf
test('sport: one kit per session, fewer with laundry, and shared trainers with the gym', () => {
  const days = makeDays(8);
  equal(qty(buildPackingList(trip({ activities: { sport: 6 } }), days), 'sport-tops'), 6);
  equal(qty(buildPackingList(trip({ activities: { sport: 6 } }), days), 'sport-shorts'), 6);
  equal(qty(buildPackingList(trip({ activities: { sport: 6 }, laundry: { mode: 'machine', every: 2 } }), days), 'sport-tops'), 2);
  equal(qty(buildPackingList(trip({ activities: { sport: 6 }, laundry: { mode: 'machine', every: 2 } }), days), 'sport-shorts'), 2);
  const both = buildPackingList(trip({ activities: { sport: 2, gym: 2 } }), days);
  equal(ids(both).filter((id) => id === 'gym-shoes').length, 1);
});

test('golf: polos and trousers that are not jeans', () => {
  const days = makeDays(6, { feelsMax: 24 });
  const list = matchInventory(buildPackingList(trip({ activities: { golf: 2 } }), days), [
    { id: 'j', name: 'Blue jeans', category: 'bottom', kind: 'jeans', material: 'denim', warmth: 'mid', tags: ['casual'], qty: 3 },
    { id: 'c', name: 'Navy chinos', category: 'bottom', kind: 'trousers', material: 'cotton', warmth: 'mid', tags: ['casual'], qty: 3 },
    { id: 'p', name: 'White polo', category: 'top', kind: 'polo', material: 'cotton', warmth: 'light', tags: ['casual'], qty: 6 },
  ]);
  equal(qty(list, 'golf-tops'), 2);
  equal(findItem(list, 'golf-tops').picks.map((p) => p.name), ['White polo']);
  equal(findItem(list, 'golf-bottoms').picks.map((p) => p.name), ['Navy chinos']);
});
