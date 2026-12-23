import { test, assert, equal, makeDays, findItem } from './harness.js';
import { buildPackingList } from '../js/rules.js';
import { matchInventory, planRotation } from '../js/rotation.js';

const trip = (over = {}) => ({ type: 'city', international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const inv = (name, category, warmth, tags = ['casual'], qty = 1) => ({ id: name, name, category, warmth, tags, qty });

test('rotation never wears anything past its limit', () => {
  for (const feels of [-5, 4, 12, 18, 25, 33]) {
    for (const mode of ['none', 'machine', 'sink']) {
      for (const rewear of ['low', 'normal', 'high']) {
        for (let n = 1; n <= 21; n++) {
          for (const every of [1, 2, 3, 5, 7]) {
            // Temperatures wobble so both top and bottom kinds get used.
            const days = makeDays(n, {}, (i) => ({ feelsMax: feels + (i % 3) * 4, feelsMin: feels - 8 }));
            const list = buildPackingList(trip({ laundry: { mode, every }, rewear, activities: { business: 2 } }), days);
            const { overWears } = planRotation(list, days);
            equal(overWears, 0, `${feels}° ${mode} ${rewear} ${n}d every ${every}`);
          }
        }
      }
    }
  }
});

test('rotation gives every day a top and a bottom and marks wash days', () => {
  const days = makeDays(10);
  const list = buildPackingList(trip({ laundry: { mode: 'machine', every: 3 } }), days);
  const plan = planRotation(list, days).days;
  equal(plan.length, 10);
  assert(plan.every((d) => d.top && d.bottom));
  equal(plan.filter((d) => d.wash).map((d) => plan.indexOf(d) + 1), [3, 6]);
});

test('rotation adds a jumper on cool days and a rain jacket only when wet', () => {
  const days = makeDays(4, {}, (i) => (i === 1 ? { feelsMax: 16, feelsMin: 9 } : i === 2 ? { precipProb: 80 } : {}));
  const plan = planRotation(buildPackingList(trip(), days), days).days;
  equal(plan.map((d) => Boolean(d.layer)), [false, true, false, false]);
  equal(plan.map((d) => Boolean(d.outer)), [false, false, true, false]);
});

test('inventory fills lines with named items and flags a shortfall', () => {
  const days = makeDays(6, { feelsMax: 26, feelsMin: 18 });
  const list = buildPackingList(trip({ rewear: 'low' }), days);
  const need = findItem(list, 'top-short').qty;
  const matched = matchInventory(list, [inv('White tee', 'top', 'light', ['casual'], 2), inv('Navy tee', 'top', 'light')]);
  const line = findItem(matched, 'top-short');
  equal(line.picks, [{ id: 'White tee', name: 'White tee', count: 2 }, { id: 'Navy tee', name: 'Navy tee', count: 1 }]);
  equal(line.short, need - 3);
  assert(line.short > 0, 'six hot days need more than three tees');
});

test('no shortfall is flagged for categories you have not entered', () => {
  const list = buildPackingList(trip(), makeDays(5));
  const matched = matchInventory(list, [inv('White tee', 'top', 'light')]);
  equal(findItem(matched, 'socks').short, 0);
  equal(findItem(matched, 'socks').picks, []);
});

test('smart shirts go to meetings before casual lines can take them', () => {
  const days = makeDays(4);
  const list = buildPackingList(trip({ activities: { business: 2 } }), days);
  const matched = matchInventory(list, [inv('Oxford shirt', 'top', 'mid', ['smart'], 2), inv('Grey tee', 'top', 'light')]);
  equal(findItem(matched, 'biz-shirts').picks, [{ id: 'Oxford shirt', name: 'Oxford shirt', count: 2 }]);
});

test('a warm-only item is not offered for a hot-weather line', () => {
  const list = buildPackingList(trip(), makeDays(3, { feelsMax: 30, feelsMin: 22 }));
  const matched = matchInventory(list, [inv('Wool trousers', 'bottom', 'warm'), inv('Linen shorts', 'bottom', 'light')]);
  equal(findItem(matched, 'bottom-shorts').picks, [{ id: 'Linen shorts', name: 'Linen shorts', count: 1 }]);
});

test('rotation uses the names of your own clothes', () => {
  const days = makeDays(3, { feelsMax: 26, feelsMin: 18 });
  const matched = matchInventory(buildPackingList(trip(), days), [inv('White tee', 'top', 'light', ['casual'], 3)]);
  const names = planRotation(matched, days).days.map((d) => d.top.name);
  equal(names, ['White tee 1', 'White tee 2', 'White tee 3']);
});

test('matching: a sports set is one choice on each line, and swapping one half keeps the other', () => {
  const days = makeDays(5);
  const list = buildPackingList({ types: [], activities: { gym: 1 }, laundry: { mode: 'none' } }, days);
  const wear = (id, kind) => ({ id, name: id, category: 'activewear', kind, colour: '', material: '', warmth: 'mid', tags: [], qty: 1 });
  const clothes = [wear('Workout set', ''), wear('Gym top', 'activetop')];
  const ids = (line) => line.picks.map((p) => p.id);

  const pinned = matchInventory(list, clothes, { 'gym-shorts': ['Workout set'], 'gym-tops': ['Workout set'] });
  equal(ids(findItem(pinned, 'gym-tops')), ['Workout set']);
  equal(ids(findItem(pinned, 'gym-shorts')), ['Workout set']);
  equal(findItem(pinned, 'gym-tops').options.map((o) => o.id), ['Gym top']);

  const swapped = matchInventory(list, clothes, { 'gym-tops': ['Gym top'] });
  equal(ids(findItem(swapped, 'gym-shorts')), ['Workout set']);
  equal(findItem(swapped, 'gym-tops').options.map((o) => [o.id, o.fits, o.usedBy]), [['Workout set', true, []]]);
});
