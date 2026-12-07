import { test, assert, equal, makeDays, findItem, qty } from './harness.js';
import { buildPackingList, eveningDays } from '../js/rules.js';
import { matchInventory, planRotation } from '../js/rotation.js';

const trip = (over = {}) => ({ types: ['city'], international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const own = (name, category, over = {}) => ({ id: name, name, category, warmth: 'light', tags: ['casual'], qty: 1, ...over });
const hot = (n) => makeDays(n, { feelsMax: 30, feelsMin: 22 });
const names = (list, id) => (findItem(list, id)?.picks || []).map((p) => p.name);

// ---- Evening outfits

test('evenings: spread evenly through the trip, and nights out are always covered', () => {
  equal(eveningDays({ evenings: 'none' }, 10), []);
  equal(eveningDays({ evenings: 'some' }, 10), [2, 6, 9]);
  equal(eveningDays({ evenings: 'most' }, 10).length, 7);
  equal(eveningDays({ evenings: 'all' }, 4), [1, 2, 3, 4]);
  equal(eveningDays({ evenings: 'some' }, 1), [1], 'a one-night trip still gets one');
  equal(eveningDays({ evenings: 'none', activities: { nightlife: 2 } }, 10), [3, 8]);
  equal(eveningDays({ evenings: 'some', activities: { nightlife: 5 } }, 10).length, 5);
  equal(eveningDays({}, 10), [], 'a trip that has not said gets none from the rules');
});

test('evenings: a second outfit of shirt, chinos and smart shoes is added', () => {
  const none = buildPackingList(trip({ evenings: 'none' }), hot(10));
  assert(!findItem(none, 'eve-top') && !findItem(none, 'eve-bottom') && !findItem(none, 'shoes-smart'));
  const some = buildPackingList(trip({ evenings: 'some' }), hot(10));
  equal([qty(some, 'eve-top'), qty(some, 'eve-bottom'), qty(some, 'shoes-smart')], [2, 1, 1]);
  equal(some.sections.find((s) => s.id === 'evening').label, 'Evening outfits');
  const all = buildPackingList(trip({ evenings: 'all' }), hot(10));
  equal([qty(all, 'eve-top'), qty(all, 'eve-bottom')], [5, 3]);
  // The daytime clothes are untouched: this is on top of them.
  equal(qty(some, 'top-short'), qty(none, 'top-short'));
});

test('evenings: washing and re-wearing shrink the evening clothes too', () => {
  const days = hot(10);
  equal(qty(buildPackingList(trip({ evenings: 'all', laundry: { mode: 'machine', every: 3 } }), days), 'eve-top'), 2);
  equal(qty(buildPackingList(trip({ evenings: 'all', rewear: 'low' }), days), 'eve-top'), 10);
  equal(qty(buildPackingList(trip({ evenings: 'all', style: 'lean' }), days), 'eve-top'), 4);
  assert(qty(buildPackingList(trip({ evenings: 'all', style: 'choice' }), days), 'eve-top') > 5);
});

test('evenings: nights out now bring the full evening outfit', () => {
  const list = buildPackingList(trip({ activities: { nightlife: 2 } }), hot(7));
  assert(findItem(list, 'eve-top') && findItem(list, 'eve-bottom') && findItem(list, 'shoes-smart'));
  assert(!findItem(list, 'night-top'));
});

test('evenings: the day-by-day plan dresses those evenings and never over-wears', () => {
  const days = hot(10);
  const list = buildPackingList(trip({ evenings: 'some' }), days);
  const plan = planRotation(list, days);
  equal(plan.days.map((d, i) => (d.evening ? i + 1 : 0)).filter(Boolean), [2, 6, 9]);
  assert(plan.days.every((d) => !d.evening || (d.evening.top && d.evening.bottom)));
  for (const evenings of ['some', 'most', 'all']) {
    for (const mode of ['none', 'machine', 'sink']) {
      for (const rewear of ['low', 'normal', 'high']) {
        for (const style of ['lean', 'balanced', 'choice']) {
          for (let n = 1; n <= 16; n++) {
            for (const every of [1, 2, 3, 5]) {
              const d = hot(n);
              const l = buildPackingList(trip({ evenings, rewear, style, laundry: { mode, every }, activities: { nightlife: 3 } }), d);
              equal(planRotation(l, d).overWears, 0, `${evenings} ${mode} ${rewear} ${style} ${n}d every ${every}`);
            }
          }
        }
      }
    }
  }
});

test('evenings: smart long-sleeve polos and chinos are picked from your clothes', () => {
  const list = matchInventory(buildPackingList(trip({ evenings: 'some' }), hot(10)), [
    own('White tee', 'top', { kind: 'tshirt', qty: 6 }),
    own('Navy long-sleeve polo', 'top', { kind: 'longsleeve', warmth: 'mid', tags: ['casual', 'smart'], colour: 'navy' }),
    own('Linen shirt', 'top', { kind: 'shirt', tags: ['smart'], colour: 'white', material: 'linen' }),
    own('Blue jeans', 'bottom', { kind: 'jeans', warmth: 'mid' }),
    own('Beige chinos', 'bottom', { kind: 'trousers', warmth: 'mid', tags: ['casual', 'smart'] }),
    own('Navy shorts', 'bottom', { kind: 'shorts', qty: 4 }),
  ]);
  equal(names(list, 'eve-top'), ['Linen shirt', 'Navy long-sleeve polo']);
  equal(names(list, 'eve-bottom'), ['Beige chinos']);
  equal(names(list, 'bottom-trousers'), ['Blue jeans'], 'daytime trousers take what is left');
});

// ---- A second pair of trousers and of shoes

test('second pair: two pairs of long trousers and two everyday shoes from five days', () => {
  const long = buildPackingList(trip({ evenings: 'none' }), hot(10));
  equal(qty(long, 'bottom-trousers'), 2);
  equal(qty(long, 'shoes-everyday'), 2);
  assert(findItem(long, 'shoes-everyday').label.startsWith('Pairs of'));
  const short = buildPackingList(trip({ evenings: 'none' }), hot(4));
  equal([qty(short, 'bottom-trousers'), qty(short, 'shoes-everyday')], [1, 1]);
  const light = buildPackingList(trip({ evenings: 'none', style: 'lean' }), hot(10));
  equal([qty(light, 'bottom-trousers'), qty(light, 'shoes-everyday')], [1, 1]);
  // Evening chinos are the second pair, so no third is added.
  equal(qty(buildPackingList(trip({ evenings: 'some' }), hot(10)), 'bottom-trousers'), 1);
});

// ---- Variety

test('variety: picks are spread across different items, colours and kinds', () => {
  const days = hot(6);
  const list = buildPackingList(trip({ rewear: 'low', evenings: 'none' }), days);
  equal(qty(list, 'top-short'), 6);
  const matched = matchInventory(list, [
    own('White tee', 'top', { kind: 'tshirt', colour: 'white', qty: 6 }),
    own('Navy tee', 'top', { kind: 'tshirt', colour: 'navy', qty: 2 }),
    own('Green polo', 'top', { kind: 'polo', colour: 'green' }),
    own('Blue linen shirt', 'top', { kind: 'shirt', colour: 'blue' }),
  ]);
  const picks = findItem(matched, 'top-short').picks;
  equal(picks.length, 4, 'all four different tops are used');
  equal(picks.reduce((sum, p) => sum + p.count, 0), 6);
  assert(picks.find((p) => p.name === 'White tee').count <= 3, 'not six of the same T-shirt');
  equal(findItem(matched, 'top-short').short, 0);
});

test('variety: a poor fit is still not chosen just to be different', () => {
  const matched = matchInventory(buildPackingList(trip({ evenings: 'none' }), hot(3)), [
    own('Linen shorts', 'bottom', { kind: 'shorts', qty: 3 }),
    own('Wool trousers', 'bottom', { warmth: 'warm' }),
  ]);
  equal(names(matched, 'bottom-shorts'), ['Linen shorts']);
});

test('variety: two different pairs of everyday shoes', () => {
  const matched = matchInventory(buildPackingList(trip({ evenings: 'none' }), hot(7)), [
    own('Boat shoes', 'shoes', { kind: 'everyday', colour: 'brown', qty: 2 }),
    own('White trainers', 'shoes', { kind: 'trainers', colour: 'white' }),
  ]);
  equal(names(matched, 'shoes-everyday'), ['Boat shoes', 'White trainers']);
});

// ---- Swapping

const wardrobe = [
  own('White tee', 'top', { kind: 'tshirt', colour: 'white', qty: 2 }),
  own('Navy tee', 'top', { kind: 'tshirt', colour: 'navy' }),
  own('Green polo', 'top', { kind: 'polo', colour: 'green' }),
  own('Grey tee', 'top', { kind: 'tshirt', colour: 'grey' }),
  own('Wool jumper shirt', 'top', { kind: 'longsleeve', warmth: 'warm' }),
  own('Linen shirt', 'top', { kind: 'shirt', tags: ['smart'], colour: 'white' }),
  own('Navy shorts', 'bottom', { kind: 'shorts' }),
];

test('swap: each line lists the other clothes you could use instead', () => {
  const list = buildPackingList(trip({ evenings: 'some' }), hot(3));
  equal(qty(list, 'top-short'), 3);
  const line = findItem(matchInventory(list, wardrobe), 'top-short');
  equal(line.picks.map((p) => p.name), ['White tee', 'Navy tee', 'Green polo']);
  equal(line.pinned, false);
  const opt = (name) => line.options.find((o) => o.name === name);
  assert(opt('Grey tee').fits && !opt('Grey tee').usedBy.length, 'a spare T-shirt is offered');
  assert(opt('White tee'), 'the second white tee is still free');
  assert(!opt('Navy tee') && !opt('Green polo'), 'what is already wholly on the line is not offered');
  equal(opt('Linen shirt').usedBy, ['Evening shirts or smart polos'], 'says where else it is in use');
  equal(opt('Wool jumper shirt').fits, false, 'anything else in the category is offered last');
  equal(line.options[line.options.length - 1].name, 'Wool jumper shirt');
  assert(!line.options.some((o) => o.name === 'Navy shorts'), 'never another category');
});

test('swap: your choice is used, and the rest of the line still fills itself', () => {
  const list = buildPackingList(trip({ evenings: 'some' }), hot(3));
  const line = findItem(matchInventory(list, wardrobe, { 'top-short': ['Grey tee', 'Wool jumper shirt'] }), 'top-short');
  equal(line.picks.map((p) => p.name), ['Grey tee', 'Wool jumper shirt', 'White tee']);
  equal(line.pinned, true);
});

test('swap: taking something another line was using makes that line choose again', () => {
  const list = buildPackingList(trip({ evenings: 'some' }), hot(3));
  const clothes = [...wardrobe, own('Blue oxford shirt', 'top', { kind: 'shirt', tags: ['smart'], colour: 'blue' })];
  equal(names(matchInventory(list, clothes), 'eve-top'), ['Linen shirt']);
  const swapped = matchInventory(list, clothes, { 'top-short': ['Linen shirt'] });
  equal(names(swapped, 'top-short')[0], 'Linen shirt');
  equal(names(swapped, 'eve-top'), ['Blue oxford shirt']);
});

test('swap: a choice that no longer exists or belongs elsewhere is ignored', () => {
  const list = buildPackingList(trip({ evenings: 'none' }), hot(3));
  const line = findItem(matchInventory(list, wardrobe, { 'top-short': ['Sold it', 'Navy shorts'], 'no-such-line': ['White tee'] }), 'top-short');
  equal(line.picks.map((p) => p.name), ['White tee', 'Navy tee', 'Green polo']);
  equal(line.pinned, false);
});

test('swap: you can never be given more of something than you own', () => {
  const list = buildPackingList(trip({ evenings: 'none' }), hot(3));
  const line = findItem(matchInventory(list, wardrobe, { 'top-short': ['Navy tee', 'Navy tee', 'Navy tee'] }), 'top-short');
  equal(line.picks.find((p) => p.name === 'Navy tee').count, 1);
  equal(line.picks.reduce((sum, p) => sum + p.count, 0), 3);
});

test('warm trips: light trousers are picked before jeans, and jeans lead otherwise', () => {
  const clothes = [
    own('Blue jeans', 'bottom', { kind: 'jeans', warmth: 'mid', material: 'denim' }),
    own('Linen trousers', 'bottom', { kind: 'trousers', material: 'linen' }),
    own('Navy shorts', 'bottom', { kind: 'shorts', qty: 4 }),
  ];
  const warm = matchInventory(buildPackingList(trip({ evenings: 'none' }), hot(4)), clothes);
  equal(findItem(warm, 'bottom-trousers').label, 'Light trousers or jeans');
  equal(names(warm, 'bottom-trousers'), ['Linen trousers']);
  const mild = matchInventory(buildPackingList(trip({ evenings: 'none' }), makeDays(4)), clothes);
  equal(names(mild, 'bottom-trousers')[0], 'Blue jeans');
});
