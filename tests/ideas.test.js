import { test, assert, equal } from './harness.js';
import { ideasLink, readIdeasLink, keepIdeas, ideasToShow, besideYours, passedAfterShowing } from '../js/ideas.js';

const app = 'https://example.com/packing/';
const throws = (fn) => { try { fn(); } catch (err) { return err.message; } return ''; };

const shirt = {
  name: 'Yellow striped shirt', url: 'https://www.shop.example/products/yellow-shirt', photo: 'https://cdn.shopify.com/s/files/yellow.jpg?v=1',
  now: 60, was: 140, why: 'Your first yellow', stock: 'Medium in stock', saving: '5% cashback listed', checked: '2026-12-24',
  category: 'top', kind: 'shirt', colour: 'yellow', material: 'cotton',
};
const read = (...ideas) => readIdeasLink(ideasLink(app, ideas));

test('ideas: a link brings back the picks put into it, after the # where the website never sees them', () => {
  const link = ideasLink(app, [shirt]);
  assert(link.startsWith(`${app}#ideas=`) && !/[\s()']/.test(link), link);
  equal(readIdeasLink(link), [shirt]);
});

test('ideas: a pick needs a name, a price, a date and a secure shop page, or it is left out', () => {
  const bad = [
    { name: ' ' }, { now: 0 }, { now: 'free' }, { checked: 'today' }, { checked: '2026-13-40' },
    { url: 'http://shop.example/a' }, { url: 'javascript:alert(1)' }, { url: 'https://shop.example@evil.example/a' }, { url: 'https://shop.example/a"onclick="b' }, { url: undefined },
  ];
  for (const change of bad) assert(/no picks/.test(throws(() => read({ ...shirt, ...change }))), JSON.stringify(change));
  equal(read({ ...shirt, now: 0 }, null, shirt).length, 1, 'the good one is kept');
});

test('ideas: something that is not an ideas link is refused in plain words', () => {
  for (const text of ['', '#ideas=', '#ideas=%7B', '#ideas=%7B%7D', '#ideas=null']) assert(/complete/.test(throws(() => readIdeasLink(text))), text);
});

test('ideas: photos come only from the shop itself, its picture service or Google Shopping', () => {
  const photo = (url) => read({ ...shirt, photo: url })[0].photo;
  equal(photo('https://images.shop.example/a.jpg'), 'https://images.shop.example/a.jpg');
  equal(photo('https://encrypted-tbn3.gstatic.com/shopping?q=tbn:abc_1'), 'https://encrypted-tbn3.gstatic.com/shopping?q=tbn:abc_1');
  equal(photo('https://tracker.example/a.gif'), '');
  equal(photo('https://evilgstatic.com/a.gif'), '');
  equal(photo('https://notshop.example/a.jpg'), '');
  equal(photo('http://cdn.shopify.com/a.jpg'), '');
});

test('ideas: a price before is shown only when it was higher, and tracking is taken off the address', () => {
  equal(read({ ...shirt, was: 60 })[0].was, 0);
  equal(read({ ...shirt, was: 'lots' })[0].was, 0);
  equal(read({ ...shirt, url: `${shirt.url}?utm_source=x&srsltid=9#top` })[0].url, shirt.url);
});

test('ideas: an address that names the product after the ? keeps it', () => {
  const url = 'https://shop.example/shirt/?product=2';
  equal(read({ ...shirt, url: `${url}&gclid=abc` })[0].url, url);
  equal(keepIdeas(read({ ...shirt, url }, { ...shirt, url: 'https://shop.example/shirt/?product=1' })).length, 2);
  assert(/no picks/.test(throws(() => read({ ...shirt, url: `https://shop.example/${'a'.repeat(600)}` }))), 'never cut short');
});

test('ideas: words are kept to a line and unknown kinds of clothes are dropped', () => {
  const [it] = read({ ...shirt, why: `a\n b ${'x'.repeat(500)}`, category: 'hat', kind: 'shirt', colour: 'puce', material: 7 });
  assert(it.why.startsWith('a b x') && it.why.length === 160, it.why);
  equal([it.category, it.kind, it.colour, it.material], ['', '', '', '']);
});

const pick = (name, checked, over = {}) => ({ ...shirt, name, url: `https://shop.example/${name}`, checked, ...over });
const names = (ideas) => ideas.map((it) => it.name);

test('ideas: new picks go on top and earlier ones stay', () => {
  equal(names(keepIdeas([pick('c', '2027-01-01')], [pick('a', '2026-12-24'), pick('b', '2026-12-24')])), ['c', 'a', 'b']);
});

test('ideas: opening an old link again neither repeats a pick nor brings back an old price', () => {
  const kept = keepIdeas([pick('a', '2026-12-24', { now: 60 })], [pick('a', '2027-01-01', { now: 40 }), pick('b', '2027-01-01')]);
  equal(names(kept), ['a', 'b']);
  equal(kept[0].now, 40);
  equal(keepIdeas([pick('a', '2027-02-01', { now: 30 })], kept).map((it) => it.now), [30, 60], 'a newer price replaces the older one');
});

test('ideas: the oldest picks drop off once there are twelve', () => {
  const old = Array.from({ length: 12 }, (_, i) => pick(`old${i}`, '2026-12-24'));
  const kept = names(keepIdeas([pick('new', '2027-01-01')], old));
  equal([kept.length, kept[0], kept.includes('old11')], [12, 'new', false]);
});

test('ideas: a pick is hidden once you say it is not for you, or once it is in My clothes', () => {
  const ideas = [pick('Rust blazer', '2026-12-24'), pick('Red scarf', '2026-12-24'), pick('Blue shirt', '2026-12-24')];
  equal(names(ideasToShow({ ideas, passed: ['https://shop.example/Red scarf'] }, [{ name: ' rust BLAZER ' }])), ['Blue shirt']);
  equal(ideasToShow({}, []), []);
});

test('ideas: each pick is compared with the same kind of thing you own', () => {
  const own = (name, kind, colour, qty = 1) => ({ name, category: 'top', kind, colour, qty });
  const mine = [own('Navy shirt', 'shirt', 'navy', 3), own('Lemon shirt', 'shirt', 'yellow'), own('Yellow polo', 'polo', 'yellow')];
  equal(besideYours(shirt, mine), { count: 4, same: ['Lemon shirt'] });
  equal(besideYours({ ...shirt, colour: 'orange' }, mine), { count: 4, same: [] });
  equal(besideYours({ ...shirt, kind: 'tank' }, mine), { count: 0, same: [] });
  equal(besideYours({ ...shirt, colour: '' }, mine), { count: 4, same: [] }, 'an unknown colour matches nothing');
  equal(besideYours({ ...shirt, category: '', kind: '' }, mine), null);
  equal(besideYours({ ...shirt, kind: '' }, mine), null);
});

test('ideas: picks you have hidden do not push out ones you may still want', () => {
  const month = (name, day) => Array.from({ length: 6 }, (_, i) => pick(`${name}${i}`, day));
  const before = [...month('feb', '2027-02-01'), ...month('jan', '2027-01-01')];
  const passed = month('feb', '2027-02-01').map((it) => it.url);
  const kept = names(keepIdeas(month('mar', '2027-03-01'), ideasToShow({ ideas: before, passed }, [])));
  equal([kept.length, kept.includes('jan5'), kept.includes('feb0')], [12, true, false]);
});

test('ideas: showing hidden picks again does not forget ones refused in earlier months', () => {
  const ideas = [pick('a', '2027-01-01'), pick('b', '2027-01-01')];
  equal(passedAfterShowing({ ideas, passed: ['https://shop.example/old', 'https://shop.example/a'] }), ['https://shop.example/old']);
});
