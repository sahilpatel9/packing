import { test, assert, equal, makeDays, findItem, qty } from './harness.js';
import { buildPackingList } from '../js/rules.js';
import { planRotation } from '../js/rotation.js';

const trip = (over = {}) => ({ types: [], international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const clothes = (list) => ['top-short', 'top-long', 'bottom-shorts', 'bottom-trousers', 'underwear', 'socks', 'sleepwear', 'midlayer'].reduce((sum, id) => sum + qty(list, id), 0);

// ---- How much to pack
test('style: light packs less than balanced, and extra choice packs more', () => {
  for (const feels of [2, 14, 20, 31]) {
    for (const n of [3, 7, 12]) {
      const days = makeDays(n, { feelsMax: feels, feelsMin: feels - 8 });
      const lean = clothes(buildPackingList(trip({ style: 'lean' }), days));
      const balanced = clothes(buildPackingList(trip({ style: 'balanced' }), days));
      const choice = clothes(buildPackingList(trip({ style: 'choice' }), days));
      assert(lean < balanced && balanced < choice, `${feels}° ${n}d: ${lean} / ${balanced} / ${choice}`);
    }
  }
});

test('style: the exact numbers for a mild week', () => {
  const days = makeDays(7, { feelsMax: 14, feelsMin: 7 }); // cool: long sleeves every day
  const at = (style) => { const l = buildPackingList(trip({ style }), days); return [qty(l, 'top-long'), qty(l, 'bottom-trousers'), qty(l, 'underwear'), qty(l, 'sleepwear'), qty(l, 'midlayer')]; };
  equal(at('balanced'), [4, 3, 8, 2, 2]);
  equal(at('lean'), [3, 2, 7, 1, 1]);
  equal(at('choice'), [5, 4, 9, 2, 3]);
});

test('style: packing light still gives a fresh T-shirt each day in real heat', () => {
  const days = makeDays(6, { feelsMax: 32, feelsMin: 24 });
  equal(qty(buildPackingList(trip({ style: 'lean' }), days), 'top-short'), 6);
  equal(qty(buildPackingList(trip({ style: 'lean' }), days), 'underwear'), 6, 'no spare');
});

test('style: a trip saved before the option existed is balanced', () => {
  const days = makeDays(5);
  equal(clothes(buildPackingList(trip(), days)), clothes(buildPackingList(trip({ style: 'balanced' }), days)));
  equal(buildPackingList(trip({ style: 'nonsense' }), days).style, 'balanced');
});

test('style: no style ever wears anything past its limit', () => {
  for (const style of ['lean', 'balanced', 'choice']) {
    for (const feels of [-5, 4, 12, 18, 25, 33]) {
      for (const mode of ['none', 'machine', 'sink']) {
        for (const rewear of ['low', 'normal', 'high']) {
          for (const n of [1, 2, 3, 5, 8, 14, 21]) {
            const days = makeDays(n, {}, (i) => ({ feelsMax: feels + (i % 3) * 4, feelsMin: feels - 8 }));
            const list = buildPackingList(trip({ style, laundry: { mode, every: 3 }, rewear, activities: { business: 2 } }), days);
            equal(planRotation(list, days).overWears, 0, `${style} ${feels}° ${mode} ${rewear} ${n}d`);
          }
        }
      }
    }
  }
});

test('explain: the reasons quote this trip\'s own numbers', () => {
  const list = buildPackingList(trip({ laundry: { mode: 'machine', every: 3 }, style: 'choice' }), makeDays(9));
  assert(list.explain.length >= 5 && list.explain.every((e) => typeof e === 'string' && e.length > 20));
  assert(list.explain[0].includes('3 days'), list.explain[0]);
  assert(list.explain.some((e) => e.startsWith('Extra choice')));
});

// ---- Toiletries
const section = (list, id) => (list.sections.find((s) => s.id === id)?.items || []).map((it) => it.id);

test('toiletries: the daily basics are always listed, in the suitcase', () => {
  const list = buildPackingList(trip(), makeDays(4));
  for (const id of ['toothbrush', 'deodorant', 'perfume', 'wash', 'skincare', 'shave', 'hair', 'toiletries-bag']) {
    assert(section(list, 'toiletries').includes(id), `expected ${id}`);
  }
  assert(!section(list, 'hand').includes('toothbrush'));
});

test('toiletries: weather and trip length add to them', () => {
  const beach = section(buildPackingList(trip({ types: ['beach'] }), makeDays(8, { feelsMax: 31, feelsMin: 23, uv: 9 })), 'toiletries');
  assert(beach.includes('after-sun') && beach.includes('lip-balm') && beach.includes('nail-clippers'));
  const mild = section(buildPackingList(trip(), makeDays(3, { feelsMax: 18, feelsMin: 11, uv: 3 })), 'toiletries');
  assert(!mild.includes('after-sun') && !mild.includes('lip-balm') && !mild.includes('nail-clippers'));
  assert(findItem(buildPackingList(trip(), makeDays(3, { feelsMax: 2, feelsMin: -4 })), 'lip-balm'));
});
