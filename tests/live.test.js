import { test, assert, equal } from './harness.js';
import { readSearch } from '../js/find.js';
import { DEFAULT_SHOPPING } from '../js/shops.js';
import { shopsToSearch, requestFor, readAnswer, bestPicks, hiddenIn, askedOf } from '../js/live.js';

const farah = { name: 'Farah', site: 'www.farah.co.uk' };
const crew = { name: 'Crew Clothing', site: 'crewclothing.co.uk' };
const product = (title, now, more = {}) => ({
  title, handle: title.toLowerCase().replace(/[^a-z]+/g, '-'), productType: '', tags: [], options: [],
  featuredImage: { url: 'https://cdn.shopify.com/s/files/1.jpg?width=600' },
  priceRange: { minVariantPrice: { amount: String(now), currencyCode: 'GBP' } },
  compareAtPriceRange: { minVariantPrice: { amount: '0.0' } },
  ...more,
});
const answer = (...nodes) => ({ data: { search: { nodes } } });
const read = (shop, ...nodes) => readAnswer(shop, answer(...nodes), '2026-12-24');
const best = (typed, answers, shopping = {}) => bestPicks(answers, readSearch(typed), { ...DEFAULT_SHOPPING, ...shopping }).map((it) => it.name);

test('live: a product from a shop becomes a pick with its photo, price and page', () => {
  const [it] = read(farah, product('Norwood Regular Fit Chinos In Beige', 36, { productType: 'Trousers', compareAtPriceRange: { minVariantPrice: { amount: '60.0' } } }));
  equal([it.name, it.shop, it.now, it.was, it.category, it.kind, it.colour], ['Norwood Regular Fit Chinos In Beige', 'Farah', 36, 60, 'bottom', 'trousers', 'beige']);
  equal(it.url, 'https://www.farah.co.uk/products/norwood-regular-fit-chinos-in-beige');
  equal(it.photo, 'https://cdn.shopify.com/s/files/1.jpg?width=600');
});

test('live: the kind and colour are found wherever the shop puts them', () => {
  const kinds = read(farah, product('The Non-Iron Chino', 36, { handle: 'non-iron-navy-chino' }), product('Core Pant', 59, { productType: 'Pants', tags: ['Color:Beige'] }), product("Men's Rincon", 80, { productType: "Men's Shorts", options: [{ name: 'Colour', optionValues: [{ name: 'Black' }] }] }), product('Banksy Suede Trainer Navy', 64));
  equal(kinds.map((it) => [it.kind, it.colour]), [['trousers', 'navy'], ['trousers', 'beige'], ['shorts', 'black'], ['trainers', 'navy']]);
});

test('live: anything odd in an answer is left out', () => {
  for (const nothing of [null, {}, { errors: [{}] }, { data: null }, { data: { search: { nodes: 'x' } } }]) equal(readAnswer(farah, nothing, '2026-12-24'), []);
  const dollars = product('Chinos', 40, { priceRange: { minVariantPrice: { amount: '40', currencyCode: 'USD' } } });
  equal(read(farah, null, dollars, product('', 40), product('Chinos', 0), product('Chinos', 40, { handle: '../"x' }), product("Boys' chinos", 20), product('Chino shorts', 20, { tags: ['Kids'] })), []);
  equal(read(farah, product('Chinos', 40, { featuredImage: null }))[0].photo, '');
  equal(read(farah, product('The Essential Chino || Beige | Stretch Cotton', 76))[0].name, 'The Essential Chino, Beige, Stretch Cotton');
});

test('live: a search for chinos shows chinos first, then other trousers, and nothing else', () => {
  const answers = [read(farah, product('Cargo Trousers', 40), product('Slim Chinos', 50), product('Chino Shorts', 30), product('Oxford Shirt', 30))];
  equal(best('chinos', answers), ['Slim Chinos', 'Cargo Trousers']);
  equal(best('chino', answers), ['Slim Chinos', 'Cargo Trousers']);
});

test('live: shops take turns, each with its best first', () => {
  const answers = [read(farah, product('Farah chinos one', 40), product('Farah chinos two', 40)), read(crew, product('Crew chinos one', 40), product('Crew chinos two', 40))];
  equal(best('chinos', answers), ['Farah chinos one', 'Crew chinos one', 'Farah chinos two', 'Crew chinos two']);
});

test('live: every other word typed has to be somewhere in what the shop says', () => {
  const answers = [read(farah, product('Slim Chinos', 40, { tags: ['Linen blend'] }), product('Wide Chinos', 40), product('Green Chinos', 40))];
  equal(best('linen chinos', answers), ['Slim Chinos']);
  equal(best('green chinos', answers), ['Green Chinos']);
});

test('live: your price range is kept to, unless a price is typed', () => {
  const answers = [read(farah, product('Cheap chinos', 20), product('Middling chinos', 50), product('Dear chinos', 150))];
  const shopping = { prices: { trousers: [30, 70] } };
  equal(best('chinos', answers, shopping), ['Middling chinos']);
  equal(best('chinos under £25', answers, shopping), ['Cheap chinos']);
});

test("live: men's or women's follows what you chose, or what you typed", () => {
  const answers = [read(farah, product('Slim chinos', 40, { tags: ['Gender_Mens'] }), product('Wide chinos', 40, { productType: "Women's Trousers" }), product('Plain chinos', 40), product("Women's crop chinos", 40, { tags: ['mens', 'womens'] }))];
  equal(best('chinos', answers, { fit: 'mens' }), ['Slim chinos', 'Plain chinos']);
  equal(best("women's chinos", answers, { fit: 'mens' }), ['Wide chinos', 'Plain chinos', "Women's crop chinos"]);
  equal(best('chinos', answers).length, 4);
});

test('live: pieces you refused are not shown again', () => {
  const answers = [read(farah, product('Slim chinos', 40), product('Wide chinos', 40))];
  equal(best('chinos', answers, { passed: ['https://www.farah.co.uk/products/slim-chinos'] }), ['Wide chinos']);
});

test('live: a shop is sent only the words and the prices, in pounds', () => {
  const ask = (typed, shopping) => JSON.parse(requestFor(readSearch(typed), { ...DEFAULT_SHOPPING, ...shopping })).variables;
  equal(ask("men's green linen shirt under £50", { notes: 'secret', sizes: { shirt: 'M' } }), { words: 'green linen shirt', prices: [{ price: { max: 50 } }] });
  equal(ask('chinos', { prices: { trousers: [30, 70] } }).prices, [{ price: { min: 30, max: 70 } }]);
  equal(ask('chinos over £50').prices, [{ price: { min: 50 } }]);
  equal(ask('chinos').prices, []);
});

test('live: your usual shops go first, left-out ones and shoe shops for clothes are not asked', () => {
  const names = (typed, shopping, usual) => shopsToSearch(readSearch(typed), { ...DEFAULT_SHOPPING, ...shopping }, usual).map((s) => s.name);
  const arne = { name: 'Arne', site: 'arneclo.com' };
  const gym = { name: 'Gymshark', site: 'gymshark.com' };
  equal(names('chinos', {}, [gym]).slice(0, 1), ['Gymshark']);
  assert(!names('chinos', { without: ['arneclo.com'] }, [arne]).includes('Arne'));
  assert(!names('chinos').includes('Kickers') && names('boots').includes('Kickers'));
  equal(names('chinos', { countries: ['ke'] }), []);
});

test('live: trainer socks are socks and a shirt dress is not a shirt, but a dress shirt is', () => {
  const answers = [read(farah, product('Trainer Socks 5 Pack', 10), product('White Trainers', 60), product('Linen Shirt Dress', 60), product('White Dress Shirt', 40))];
  equal(['trainers', 'socks', 'shirt', 'dress'].map((t) => best(t, answers)), [['White Trainers'], ['Trainer Socks 5 Pack'], ['White Dress Shirt'], ['Linen Shirt Dress', 'White Dress Shirt']]);
});

test('live: a search for shoes finds every kind of shoe', () => {
  const answers = [read(farah, product('White Trainers', 60), product('Chelsea Boots', 60), product('Casual Shoes', 60), product('Slim Chinos', 60))];
  equal(best('shoes', answers), ['Casual Shoes', 'White Trainers', 'Chelsea Boots']);
  equal(best('white shoes', answers), ['White Trainers']);
  equal(best('smart shoes', [read(farah, product('Suede Loafers', 60), product('White Trainers', 60))]), ['Suede Loafers']);
});

test("live: baby blue is a colour, not a child's size", () => {
  equal(read(farah, product('Navy Jumper', 40, { tags: ['baby blue'] }), product('Baby Cord Shirt', 40), product('Baby jumper', 10)).map((it) => it.name), ['Navy Jumper', 'Baby Cord Shirt']);
});

test('live: ladies means the same as women’s, and a size can be typed', () => {
  const answers = [read(farah, product('Wool jumper', 40, { productType: "Women's Jumpers" }), product('Cord jumper', 40, { productType: "Men's Jumpers" }), product('Chinos', 40, { options: [{ name: 'Waist', optionValues: [{ name: '32' }] }] }))];
  equal(best('ladies jumper', answers), ['Wool jumper']);
  equal(best('chinos 32', answers), ['Chinos']);
  equal(best('chinos 48', answers), []);
});

test('live: pieces you hid can be counted and shown again', () => {
  const answers = [read(farah, product('Slim chinos', 40), product('Wide chinos', 40), product('Oxford shirt', 40))];
  const passed = ['https://www.farah.co.uk/products/slim-chinos', 'https://elsewhere.example/a'];
  equal(hiddenIn(answers, readSearch('chinos'), { ...DEFAULT_SHOPPING, passed }), [passed[0]]);
});

test('live: only a change to what shops are asked is a reason to ask again', () => {
  const key = (shopping) => askedOf(readSearch('chinos'), { ...DEFAULT_SHOPPING, ...shopping }, []);
  equal(key({ fit: 'mens', notes: 'x', passed: ['y'], sizes: { shirt: 'M' }, prices: { shirt: [1, 2] } }), key({}));
  assert(key({ prices: { trousers: [30, 70] } }) !== key({}) && key({ countries: ['ke'] }) !== key({}));
});

test('live: a wider search keeps each piece to the price range for its own kind', () => {
  const answers = [read(farah, product('Wool jumper', 295), product('Cotton jumper', 50), product('Wool cardigan', 295))];
  const shopping = { prices: { jumper: [30, 90] } };
  equal(best('knitwear', answers, shopping), ['Cotton jumper', 'Wool cardigan']);
  equal(best('knitwear over £200', answers, shopping), ['Wool jumper', 'Wool cardigan']);
});

test('live: a shop left out is asked again once it is no longer one of your usual shops', () => {
  const names = shopsToSearch(readSearch('chinos'), { ...DEFAULT_SHOPPING, without: ['arneclo.com'] }, []).map((s) => s.name);
  assert(names.includes('Arne')); // there is no tick box to bring it back
});

test('live: a shoe shop is asked when its name is typed', () => {
  const names = (typed) => shopsToSearch(readSearch(typed), DEFAULT_SHOPPING).map((s) => s.name);
  assert(names('Kickers').includes('Kickers') && names('base london').includes('Base London') && names('Jones').includes('Jones Bootmaker'));
  assert(!names('linen').includes('Kickers'));
});
