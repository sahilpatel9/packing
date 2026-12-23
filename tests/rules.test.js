import { test, assert, equal, makeDays, findItem, qty } from './harness.js';
import { bandFor } from '../js/catalog.js';
import { buildPackingList, laundryPlan, summarizeWeather } from '../js/rules.js';

const trip = (over = {}) => ({ type: 'city', international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });

test('weather bands split at the documented temperatures', () => {
  equal([30, 22, 15, 8, 0, -1].map(bandFor), ['hot', 'warm', 'mild', 'cool', 'cold', 'freezing']);
});

test('laundry plan: no laundry carries the whole trip', () => {
  equal(laundryPlan(7, { mode: 'none', every: 3 }), { cycle: 7, washDays: [] });
});

test('laundry plan: machine every 3 days on a 10-day trip', () => {
  equal(laundryPlan(10, { mode: 'machine', every: 3 }), { cycle: 4, washDays: [3, 6] });
});

test('laundry plan: sink washing keeps one day in hand', () => {
  equal(laundryPlan(9, { mode: 'machine', every: 3 }).cycle, 3);
  equal(laundryPlan(9, { mode: 'sink', every: 3 }).cycle, 4);
});

test('laundry plan: a trip too short to need a wash plans none', () => {
  equal(laundryPlan(4, { mode: 'machine', every: 3 }), { cycle: 4, washDays: [] });
});

test('laundry cuts quantities', () => {
  const days = makeDays(10);
  const none = buildPackingList(trip(), days);
  const washed = buildPackingList(trip({ laundry: { mode: 'machine', every: 3 } }), days);
  equal(qty(none, 'underwear'), 11);
  equal(qty(washed, 'underwear'), 5);
  assert(qty(washed, 'top-short') + qty(washed, 'top-long') < qty(none, 'top-short') + qty(none, 'top-long'), 'fewer tops with laundry');
  assert(findItem(washed, 'detergent'), 'detergent added for machine washing');
});

test('hot trip: shorts, sandals and sun kit, no coat or jumper', () => {
  const list = buildPackingList(trip({ type: 'beach' }), makeDays(7, { tMax: 32, tMin: 24, feelsMax: 34, feelsMin: 25, uv: 9 }));
  assert(qty(list, 'bottom-shorts') >= 1, 'shorts');
  assert(qty(list, 'bottom-trousers') >= 1, 'still one pair of trousers');
  assert(findItem(list, 'shoes-sandals') && findItem(list, 'sunglasses') && findItem(list, 'sun-cream') && findItem(list, 'sun-hat'));
  assert(findItem(list, 'swimwear'), 'beach trip implies swimwear');
  assert(!findItem(list, 'coat') && !findItem(list, 'midlayer') && !findItem(list, 'top-long'));
});

test('cold trip: coat, jumper and cold-weather accessories, no shorts', () => {
  const list = buildPackingList(trip(), makeDays(5, { tMax: 5, tMin: -1, feelsMax: 3, feelsMin: -4 }));
  assert(findItem(list, 'coat').label.startsWith('Warm coat'));
  assert(findItem(list, 'midlayer') && findItem(list, 'cold-kit'));
  assert(!findItem(list, 'bottom-shorts') && !findItem(list, 'top-short'));
  assert(!findItem(list, 'thermals'), 'thermals only below freezing');
});

test('freezing trip adds thermals and an insulated coat', () => {
  const list = buildPackingList(trip(), makeDays(4, { tMax: -2, tMin: -9, feelsMax: -5, feelsMin: -14, snow: 3 }));
  assert(findItem(list, 'thermals'));
  assert(findItem(list, 'coat').label.startsWith('Insulated winter coat'));
  assert(findItem(list, 'shoes-snow'));
});

test('rain on a mild trip adds a rain jacket and umbrella', () => {
  const list = buildPackingList(trip(), makeDays(6, {}, (i) => (i < 2 ? { precipProb: 70 } : {})));
  assert(findItem(list, 'rain-jacket') && findItem(list, 'umbrella'));
  assert(findItem(list, 'rain-jacket').why.includes('2 days'));
});

test('typical-weather days judge rain by amount when there is no probability', () => {
  const s = summarizeWeather(makeDays(3, { precipProb: null, source: 'typical' }, (i) => ({ precip: i === 0 ? 5 : 0.5 })));
  equal([s.rainy, s.typicalDays], [1, 3]);
});

test('typical days need a wetter record than forecast days to count as rainy', () => {
  const at45 = (source) => summarizeWeather(makeDays(4, { precipProb: 45, source })).rainy;
  equal([at45('forecast'), at45('typical')], [4, 0]);
});

test('a wet day with snow counts as snow, not rain', () => {
  const s = summarizeWeather(makeDays(3, { feelsMax: -2, feelsMin: -8, precipProb: 80, snow: 4 }));
  equal([s.rainy, s.snowy], [0, 3]);
  assert(!findItem(buildPackingList(trip(), makeDays(3, { feelsMax: -2, feelsMin: -8, precipProb: 80, snow: 4 })), 'umbrella'));
});

test('gym sessions: one set each, fewer with laundry', () => {
  const days = makeDays(7);
  equal(qty(buildPackingList(trip({ activities: { gym: 3 } }), days), 'gym-tops'), 3);
  equal(qty(buildPackingList(trip({ activities: { gym: 3 } }), days), 'gym-shorts'), 3);
  equal(qty(buildPackingList(trip({ activities: { gym: 3 }, laundry: { mode: 'machine', every: 2 } }), days), 'gym-tops'), 2);
  equal(qty(buildPackingList(trip({ activities: { gym: 3 }, laundry: { mode: 'machine', every: 2 } }), days), 'gym-shorts'), 2);
});

test('meetings add smart shirts in place of casual tops', () => {
  const days = makeDays(5);
  const plain = buildPackingList(trip(), days);
  const work = buildPackingList(trip({ type: 'business', activities: { business: 3 } }), days);
  equal(qty(work, 'biz-shirts'), 3);
  assert(qty(work, 'top-short') + qty(work, 'top-long') < qty(plain, 'top-short') + qty(plain, 'top-long'));
  assert(findItem(work, 'shoes-smart') && findItem(work, 'laptop'));
});

test('international trips add passport and adapter', () => {
  const list = buildPackingList(trip({ international: true }), makeDays(3));
  assert(findItem(list, 'passport') && findItem(list, 'adapter'));
  assert(!findItem(buildPackingList(trip(), makeDays(3)), 'passport'));
});

test('every line has a reason and a positive quantity', () => {
  const list = buildPackingList(trip({ activities: { hiking: 2, ski: 2, swim: 1, formal: 1, nightlife: 2 } }), makeDays(8, { feelsMax: 10, feelsMin: 2 }));
  for (const it of list.sections.flatMap((s) => s.items)) assert(it.qty > 0 && it.why, `bad line ${it.id}`);
});

test('tops and bottoms always cover the longest stretch between washes', () => {
  for (const feels of [-5, 4, 12, 18, 25, 33]) {
    for (const mode of ['none', 'machine', 'sink']) {
      for (const rewear of ['low', 'normal', 'high']) {
        for (let n = 1; n <= 21; n++) {
          for (const every of [1, 2, 3, 5, 7]) {
            const list = buildPackingList(trip({ laundry: { mode, every }, rewear, activities: { business: 2 } }), makeDays(n, { feelsMax: feels, feelsMin: feels - 8 }));
            const cap = (role) => list.sections.flatMap((s) => s.items).filter((it) => it.role === role).reduce((sum, it) => sum + it.qty * it.wears, 0);
            assert(cap('top') >= list.cycle, `tops short: ${feels}° ${mode} ${rewear} ${n}d every ${every}`);
            assert(cap('bottom') >= list.cycle, `bottoms short: ${feels}° ${mode} ${rewear} ${n}d every ${every}`);
          }
        }
      }
    }
  }
});

// ---- Hand luggage
const hand = (list) => list.sections.find((s) => s.id === 'hand').items.map((it) => it.id);

test('hand luggage: the basics are on every trip, in a section of their own', () => {
  const list = buildPackingList(trip(), makeDays(4, { feelsMax: 10, feelsMin: 3, uv: 2 }));
  equal(list.sections[0].id, 'hand');
  for (const id of ['photo-id', 'wallet', 'chargers', 'laptop', 'headphones', 'meds', 'sunglasses']) assert(hand(list).includes(id), `expected ${id}`);
  const elsewhere = list.sections.filter((s) => s.id !== 'hand').flatMap((s) => s.items).map((it) => it.id);
  assert(!hand(list).some((id) => elsewhere.includes(id)), 'nothing is listed in both bags');
});

test('hand luggage: passport and adapter only when travelling abroad', () => {
  const abroad = hand(buildPackingList(trip({ international: true }), makeDays(4)));
  assert(abroad.includes('passport') && abroad.includes('adapter') && !abroad.includes('photo-id'));
  const home = hand(buildPackingList(trip(), makeDays(4)));
  assert(!home.includes('passport') && !home.includes('adapter') && home.includes('photo-id'));
});

test('hand luggage: sun cream and a cap unless the whole trip is cool and dull', () => {
  const warm = hand(buildPackingList(trip(), makeDays(4, { feelsMax: 26, feelsMin: 16, uv: 7 })));
  assert(warm.includes('sun-cream') && warm.includes('sun-hat'));
  const cold = hand(buildPackingList(trip(), makeDays(4, { feelsMax: 6, feelsMin: 0, uv: 1 })));
  assert(!cold.includes('sun-cream') && !cold.includes('sun-hat') && cold.includes('sunglasses'));
  const ski = hand(buildPackingList(trip({ activities: { ski: 3 } }), makeDays(4, { feelsMax: -2, feelsMin: -9, uv: 2 })));
  assert(ski.includes('sun-cream'), 'snow glare still needs sun cream');
});

test('hand luggage: a long sunny trip also gets a full-size sunscreen in the suitcase', () => {
  const list = buildPackingList(trip({ types: ['beach'] }), makeDays(7, { feelsMax: 30, feelsMin: 22, uv: 9 }));
  assert(findItem(list, 'sunscreen-full') && hand(list).includes('sun-cream'));
});
