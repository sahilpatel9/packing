import { test, assert, equal } from './harness.js';
import { PRICED, cleanPrices, inPrice, priceWords, pricesLink, readPricesLink } from '../js/prices.js';
import { ideasToShow, outOfRange } from '../js/ideas.js';

const app = 'https://example.com/packing/';
const throws = (fn) => { try { fn(); } catch (err) { return err.message; } return ''; };

test('prices: a range has a lowest and a highest price, and either can be left open', () => {
  const prices = { shirt: [30, 90], polo: [25, 0], coat: [0, 250] };
  equal([29.99, 30, 90, 90.01].map((now) => inPrice({ kind: 'shirt', now }, prices)), [false, true, true, false]);
  equal([24, 900].map((now) => inPrice({ kind: 'polo', now }, prices)), [false, true]);
  equal([1, 251].map((now) => inPrice({ kind: 'coat', now }, prices)), [true, false]);
});

test('prices: a kind with no range, or a piece of no known kind, is never hidden', () => {
  assert(inPrice({ kind: 'blazer', now: 5000 }, { shirt: [30, 90] }) && inPrice({ kind: '', now: 5 }, { shirt: [30, 90] }) && inPrice({ kind: 'shirt', now: 5 }, undefined));
});

test('prices: only whole pounds for kinds the app knows are kept, the right way round', () => {
  equal(cleanPrices({ shirt: ['90', ' 30 '], polo: ['', ''], jumper: ['£40', '130.60'], coat: ['', '250'], hat: [1, 2], blazer: 'lots', tshirt: [-5, 1e9] }),
    { shirt: [30, 90], jumper: [40, 131], coat: [0, 250] });
  equal(cleanPrices(undefined), {});
  equal(cleanPrices({ constructor: [1, 2] }), {});
});

test('prices: ranges are said in plain words', () => {
  equal([priceWords([30, 90]), priceWords([30, 0]), priceWords([0, 90])], ['£30 to £90', '£30 or more', 'up to £90']);
});

test('prices: a link brings back the ranges put into it, and nothing else in it is trusted', () => {
  const link = pricesLink(app, { shirt: [30, 90], hat: [1, 2] });
  assert(link.startsWith(`${app}#prices=`), link);
  equal(readPricesLink(link), { shirt: [30, 90] });
  for (const bad of ['', '#prices=', '#prices=%7B', '#prices=null', '#prices=%7B%7D']) assert(/complete price/.test(throws(() => readPricesLink(bad))), bad);
});

test('prices: tops, layers, coats and trousers each have their own range', () => {
  equal(['tshirt', 'longsleeve', 'polo', 'shirt', 'jumper', 'cardigan', 'overshirt', 'fleecetop', 'lightjacket', 'blazer', 'coat', 'trousers', 'jeans', 'shorts'].filter((id) => !PRICED.some((k) => k.id === id)), []);
  assert(!PRICED.some((k) => k.id === 'hat' || k.id === 'boots'));
});

test('ideas: picks outside your price ranges are hidden and counted, but not ones you refused', () => {
  const pick = (name, now) => ({ name, now, kind: 'shirt', category: 'top', url: `https://shop.example/${name}` });
  const shopping = { ideas: [pick('a', 60), pick('b', 120), pick('c', 200)], passed: ['https://shop.example/c'], prices: { shirt: [30, 90] } };
  equal(ideasToShow(shopping, []).map((it) => it.name), ['a']);
  equal(outOfRange(shopping, []), 1);
  equal(outOfRange({ ...shopping, prices: {} }, []), 0);
});
