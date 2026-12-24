import { test, assert, equal } from './harness.js';
import { readSearch, findPicks } from '../js/find.js';
import { searchLinks, DEFAULT_SHOPPING } from '../js/shops.js';

const pick = (name, kind, colour, now = 50, more = {}) => ({ name, kind, colour, now, category: 'top', url: `https://shop.example/${encodeURIComponent(name)}`, ...more });
const picks = [
  pick('Oatmeal T-shirt with thin coloured stripes', 'tshirt', 'multi', 20),
  pick('White and oatmeal striped crochet shirt', 'shirt', 'beige', 38),
  pick('Brown corduroy shirt', 'shirt', 'brown', 75),
  pick('Navy jumper with bright stripes', 'jumper', 'multi', 49),
  pick('Tan corduroy bomber jacket', 'lightjacket', 'brown', 84),
  pick('Dark brown wool-blend coat', 'coat', 'brown', 140, { material: 'wool', url: 'https://www.selected.com/coat' }),
  pick('Pink fleece cardigan', 'cardigan', 'pink', 115, { why: 'Goes with a shirt' }),
];
const found = (text) => findPicks(picks, readSearch(text)).map((it) => it.name);

test('find: a kind of clothing finds that kind, whatever it is called', () => {
  equal(found('shirt'), ['White and oatmeal striped crochet shirt', 'Brown corduroy shirt']); // not the T-shirt
  equal(found('sweaters'), ['Navy jumper with bright stripes']);
  equal(found('T-shirts'), ['Oatmeal T-shirt with thin coloured stripes']);
  equal(found('coats'), ['Dark brown wool-blend coat']);
});

test('find: every word has to fit, in any order and with any ending', () => {
  equal(found('corduroy shirt'), ['Brown corduroy shirt']);
  equal(found('shirts in cord'), ['Brown corduroy shirt']);
  equal(found('stripe'), ['Oatmeal T-shirt with thin coloured stripes', 'White and oatmeal striped crochet shirt', 'Navy jumper with bright stripes']);
  equal(found('striped jumper'), ['Navy jumper with bright stripes']);
  equal(found('velvet shirt'), []);
});

test('find: a colour fits by the word or by the colour of the piece', () => {
  equal(found('navy jumper'), ['Navy jumper with bright stripes']);
  equal(found('brown jacket'), ['Tan corduroy bomber jacket']);
  equal(found('green shirt'), []);
});

test('find: materials and shops can be searched for too', () => {
  equal(found('wool'), ['Dark brown wool-blend coat']);
  equal(found('selected'), ['Dark brown wool-blend coat']);
});

test('find: a highest price can be typed', () => {
  equal(found('shirt under £50'), ['White and oatmeal striped crochet shirt']);
  equal(found('under 40'), ['Oatmeal T-shirt with thin coloured stripes', 'White and oatmeal striped crochet shirt']);
});

test("find: words such as men's and for do not get in the way", () => {
  equal(found("a men's corduroy shirt for the evening").length, 0); // evening is a real word
  equal(found("a men's corduroy shirt"), ['Brown corduroy shirt']);
});

test('find: nothing typed is not a search', () => {
  for (const nothing of ['', '   ', '!!', undefined]) equal(readSearch(nothing), null);
  equal(readSearch(`  green   linen ${'x'.repeat(200)}`).text.length, 80);
});

test('find: what was typed says which kind and colour to compare with what you own', () => {
  const { kind, category, colour } = readSearch('green linen shirts');
  equal([kind, category, colour], ['shirt', 'top', 'green']);
  equal(readSearch('striped scarf').colour, ''); // a pattern, not a colour
});

test('shops: a typed search goes to every shop, with your price range in the UK search', () => {
  const shopping = { ...DEFAULT_SHOPPING, fit: 'mens', custom: ['rohan.co.uk'], prices: { shirt: [30, 90] } };
  const { offers, shops, range } = searchLinks(readSearch('green linen shirt'), shopping);
  const words = (l) => decodeURIComponent(l.url);
  equal(range, '£30 to £90');
  assert(words(offers[0]).includes("men's green linen shirt £30 to £90"), words(offers[0]));
  assert(!words(offers[1]).includes('£'), 'pounds are no use in Kenya');
  assert(words(shops[0]).includes("men's green linen shirt sale site:rohan.co.uk"), words(shops[0]));
});

test('shops: a typed price or fit replaces your usual one', () => {
  const shopping = { ...DEFAULT_SHOPPING, fit: 'mens', prices: { shirt: [30, 90] } };
  const { offers, range } = searchLinks(readSearch("women's shirt under £20"), shopping);
  const words = decodeURIComponent(offers[0].url);
  equal(range, '');
  assert(words.includes("q=women's shirt under £20 sale"), words);
  assert(decodeURIComponent(searchLinks(readSearch('Mango shirt'), shopping).offers[0].url).includes("q=men's Mango shirt"), 'Mango is not a fit');
});

test('shops: anything odd in a typed search stays inside the search', () => {
  const { offers } = searchLinks(readSearch('shirt&udm=2#x"<b>'), DEFAULT_SHOPPING);
  equal(offers[0].url, 'https://www.google.com/search?q=shirt%26udm%3D2%23x%22%3Cb%3E%20sale%20discount%20UK&gl=uk&hl=en');
});

test('find: shoes and shorts do not find short-sleeve shirts', () => {
  const short = [pick('Yellow and blue checked short-sleeve shirt', 'shirt', 'multi', 80)];
  equal(['shoes', 'shorts', 'shirt', 'short-sleeve shirt'].map((t) => findPicks(short, readSearch(t)).length), [0, 0, 1, 1]);
  equal(findPicks([pick('Striped rugby shirt', 'longsleeve', 'multi')], readSearch('rugby shirt')).length, 1);
});

test('find: prices can be typed in the usual ways', () => {
  const cheap = ['White and oatmeal striped crochet shirt'];
  const both = [...cheap, 'Brown corduroy shirt'];
  equal(['under 50 pounds', 'under £50.50', 'up to 50', '£50', '£20-£50', '£20 to 50', 'below £50'].map((p) => found(`shirt ${p}`)), Array(7).fill(cheap));
  equal(found('shirt under £1,000'), both);
  equal(found('shirt over £50'), ['Brown corduroy shirt']);
  equal(found('shirt between £70 and £80'), ['Brown corduroy shirt']);
});

test('find: a shop with two words in its name is found', () => {
  const list = [pick('Navy and ecru Fair Isle jumper', 'jumper', 'multi', 79, { url: 'https://www.johnlewis.com/p1' }), ...picks];
  equal(findPicks(list, readSearch('John Lewis')).map((it) => it.name), ['Navy and ecru Fair Isle jumper']);
  equal(findPicks(list, readSearch('John Lewis jumper')).length, 1);
});

test('find: a wider type of clothing finds every kind of it', () => {
  const list = picks.map((it) => ({ ...it, category: { jumper: 'midlayer', cardigan: 'midlayer', lightjacket: 'outerwear', coat: 'outerwear' }[it.kind] || 'top' }));
  const names = (t) => findPicks(list, readSearch(t)).map((it) => it.kind);
  equal(names('tops'), ['tshirt', 'shirt', 'shirt']);
  equal(names('knitwear'), ['jumper', 'cardigan']);
  equal(names('striped tops'), ['tshirt', 'shirt']);
});

test('shops: a typed price of any sort replaces your range', () => {
  const shopping = { ...DEFAULT_SHOPPING, prices: { shirt: [30, 90] } };
  equal(['shirt', 'shirt £50', 'shirt over £50'].map((t) => searchLinks(readSearch(t), shopping).range), ['£30 to £90', '', '']);
});

test('shops: a search for chinos uses your range for trousers, unless a price is typed', () => {
  const shopping = { ...DEFAULT_SHOPPING, prices: { trousers: [30, 70], jeans: [40, 90] } };
  equal(['chinos', 'navy trousers', 'black jeans', 'chinos under £60'].map((t) => searchLinks(readSearch(t), shopping).range), ['£30 to £70', '£30 to £70', '£40 to £90', '']);
});
