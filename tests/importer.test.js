import { test, assert, equal, makeDays, findItem } from './harness.js';
import { parseClothesMarkdown, clothesTemplate, readClothes } from '../js/importer.js';
import { CATEGORIES, KINDS, COLOURS, MATERIALS, WARMTHS, TAGS, findKind } from '../js/catalog.js';
import { buildPackingList } from '../js/rules.js';
import { matchInventory } from '../js/rotation.js';

const one = (md) => {
  const { items, skipped } = parseClothesMarkdown(md);
  equal(skipped, [], 'nothing skipped');
  equal(items.length, 1, 'one item');
  return items[0];
};

test('import: a table row fills every field', () => {
  const it = one(`
| Name | Type | Kind | Colour | Material | Warmth | Good for | Qty |
|---|---|---|---|---|---|---|---|
| Oxford shirt | Tops | Shirt | Blue | Cotton | Medium | Smart, casual | 2 |`);
  equal(it, { name: 'Oxford shirt', category: 'top', kind: 'shirt', colour: 'blue', material: 'cotton', warmth: 'mid', tags: ['smart', 'casual'], qty: 2 });
});

test('import: table headers can be reordered and use other spellings', () => {
  const it = one(`
| Quantity | Item | Color | Fabric | Category |
|:--|:--|:--|:--|:--|
| 3 | Plain tee | Gray | Polyester | Tops |`);
  equal([it.name, it.category, it.kind, it.colour, it.material, it.qty], ['Plain tee', 'top', 'tshirt', 'grey', 'synthetic', 3]);
});

test('import: blank cells are worked out from the name', () => {
  const it = one(`
| Name | Type | Kind | Colour | Material | Warmth | Good for | Qty |
|---|---|---|---|---|---|---|---|
| Navy merino jumper | | | | | | | 1 |`);
  equal(it, { name: 'Navy merino jumper', category: 'midlayer', kind: 'jumper', colour: 'navy', material: 'wool', warmth: 'warm', tags: ['casual'], qty: 1 });
});

test('import: headings give the type, bullets give the items', () => {
  const { items, skipped } = parseClothesMarkdown(`# My clothes

## Tops
- White T-shirt x3 (cotton, casual)
- 2 linen shirts (blue, smart)

## Coats and jackets
* Black rain jacket (synthetic)

## Socks
1. Black socks ×8
`);
  equal(skipped, []);
  equal(items.map((it) => [it.name, it.category, it.kind, it.colour, it.material, it.qty]), [
    ['White T-shirt', 'top', 'tshirt', 'white', 'cotton', 3],
    ['linen shirts', 'top', 'shirt', 'blue', 'linen', 2],
    ['Black rain jacket', 'outerwear', 'rainjacket', 'black', 'synthetic', 1],
    ['Black socks', 'socks', '', 'black', '', 8],
  ]);
  equal(items[0].warmth, 'light');
  equal(items[1].tags, ['smart']);
});

test('import: a plain list with no headings still finds the type', () => {
  const { items, skipped } = parseClothesMarkdown('- Dark jeans x2\n- Brown leather boots\n- Grey fleece\n- Button-down shirt\n- Swim shorts');
  equal(skipped, []);
  equal(items.map((it) => [it.category, it.kind, it.material]), [
    ['bottom', 'jeans', 'denim'],
    ['shoes', 'boots', 'leather'],
    ['midlayer', 'fleecetop', 'fleece'],
    ['top', 'shirt', ''],
    ['swimwear', 'swimshorts', ''],
  ]);
});

test('import: a heading applies to a table only when the table has no Type column', () => {
  const { items } = parseClothesMarkdown(`## Bottoms
| Name | Qty |
|---|---|
| Linen pair | 2 |

| Name | Type | Qty |
|---|---|---|
| White trainers | | 1 |
| Striped socks | | 6 |`);
  equal(items.map((it) => [it.name, it.category, it.qty]), [['Linen pair', 'bottom', 2], ['White trainers', 'shoes', 1], ['Striped socks', 'socks', 6]]);
});

test('import: gym clothes under Activewear become active kinds', () => {
  const { items } = parseClothesMarkdown('## Activewear\n- Running T-shirt\n- Gym shorts\n- Yoga mat strap');
  equal(items.map((it) => it.kind), ['activetop', 'activebottom', '']);
  assert(items.every((it) => it.category === 'activewear'));
});

test('import: tops and bottoms under Activewear get their kind from the name', () => {
  const { items } = parseClothesMarkdown('## Activewear\n- Padel top x4\n- Tracksuit bottoms\n- Football jersey\n- Padel top and shorts\n- Nike Dri-FIT x5\n- Sports socks x6');
  // A name that says both, or neither, is left for you to set.
  equal(items.map((it) => it.kind), ['activetop', 'activebottom', 'activetop', '', '', '']);
});

test('import: lines it cannot place are reported, not guessed', () => {
  const { items, skipped } = parseClothesMarkdown('Some notes about my wardrobe.\n\n- Lucky charm\n- Blue polo');
  equal(items.map((it) => it.name), ['Blue polo']);
  equal(skipped.length, 1);
  equal([skipped[0].line, skipped[0].text], [3, 'Lucky charm']);
  assert(skipped[0].reason.includes('no type'));
});

test('import: prose, rules and unrelated tables are ignored', () => {
  const { items, skipped } = parseClothesMarkdown('Intro text\n\n---\n\n| Day | Plan |\n|---|---|\n| Mon | Shoes shopping |\n');
  equal([items, skipped], [[], []]);
});

test('import: the starter file reads back cleanly and only uses known values', () => {
  const { items, skipped } = parseClothesMarkdown(clothesTemplate());
  equal(skipped, []);
  equal(items.length, 8);
  for (const it of items) {
    assert(CATEGORIES.some((c) => c.id === it.category), `${it.name}: type`);
    assert(!it.kind || findKind(it.category, it.kind), `${it.name}: kind`);
    assert(!it.colour || COLOURS.some((c) => c.id === it.colour), `${it.name}: colour`);
    assert(!it.material || MATERIALS.some((m) => m.id === it.material), `${it.name}: material`);
    assert(WARMTHS.some((w) => w.id === it.warmth), `${it.name}: warmth`);
    assert(it.tags.every((t) => TAGS.some((x) => x.id === t)), `${it.name}: tags`);
  }
});

// ---- Kind and material in matching
const trip = (over = {}) => ({ type: 'city', international: false, activities: {}, laundry: { mode: 'none', every: 3 }, rewear: 'normal', ...over });
const own = (name, category, extra = {}) => ({ id: name, name, category, warmth: 'mid', tags: ['casual'], qty: 1, ...extra });
const picksFor = (list, id) => (findItem(list, id)?.picks || []).map((p) => p.name);

test('kind: shorts are never offered where trousers are needed', () => {
  const days = makeDays(4, { feelsMax: 12, feelsMin: 5 });
  const list = matchInventory(buildPackingList(trip(), days), [
    own('Cargo shorts', 'bottom', { kind: 'shorts' }),
    own('Dark jeans', 'bottom', { kind: 'jeans' }),
  ]);
  equal(picksFor(list, 'bottom-trousers'), ['Dark jeans']);
});

test('kind: a rain jacket fills the rain line without a waterproof tick', () => {
  const days = makeDays(4, { feelsMax: 18, feelsMin: 11, precip: 8, precipProb: 80, sky: 'rain' });
  const list = matchInventory(buildPackingList(trip(), days), [
    own('Denim jacket', 'outerwear', { kind: 'lightjacket', material: 'denim' }),
    own('Packable shell', 'outerwear', { kind: 'rainjacket', tags: [] }),
  ]);
  equal(picksFor(list, 'rain-jacket'), ['Packable shell']);
});

test('material: quick-dry tops are chosen first when washing in the sink', () => {
  const days = makeDays(6, { feelsMax: 30, feelsMin: 22 });
  const clothes = [
    own('Cotton tee', 'top', { kind: 'tshirt', material: 'cotton', warmth: 'light', qty: 1 }),
    own('Merino tee', 'top', { kind: 'tshirt', material: 'wool', warmth: 'light', qty: 1 }),
  ];
  const sink = matchInventory(buildPackingList(trip({ laundry: { mode: 'sink', every: 2 } }), days), clothes);
  equal(picksFor(sink, 'top-short')[0], 'Merino tee');
});

test('importer: the kinds the app itself uses are all understood, whatever the name says', () => {
  for (const [category, kinds] of Object.entries(KINDS)) {
    for (const { id } of kinds) equal(readClothes({ name: 'Rust suede thing', category, kind: id }).item.kind, id);
  }
  equal(readClothes({ name: 'Rust suede thing', category: 'outerwear', kind: 'constructor' }).item.kind, '');
});
