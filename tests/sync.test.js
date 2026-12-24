import { testAsync, assert, equal } from './harness.js';
import { syncOnce } from '../js/sync.js';

// A stand-in for the private GitHub repository. Like the real one, it turns away a save that was
// based on an older copy than the one it holds.
function sharedCopy(text = null) {
  const copy = {
    text, version: 0, saves: 0, beforeWrite: null, offline: false,
    async read() {
      if (copy.offline) throw new Error('offline');
      return { text: copy.text, version: copy.version };
    },
    async write(next, version) {
      if (copy.offline) throw new Error('offline');
      const meanwhile = copy.beforeWrite;
      copy.beforeWrite = null;
      if (meanwhile) await meanwhile();
      if (version !== copy.version) return false;
      copy.text = next;
      copy.version++;
      copy.saves++;
      return true;
    },
  };
  return copy;
}

let clock = 1000;
const tick = () => ++clock;
const clone = (x) => JSON.parse(JSON.stringify(x));

function device(remote, data = {}) {
  const d = {
    inventory: [], trips: [], prefs: { unit: 'C', theme: 'light' }, ...clone(data),
    known: {}, joined: false, busy: false, applied: 0,
    data: () => clone({ inventory: d.inventory, trips: d.trips, prefs: d.prefs }),
    records: () => clone(d.known),
    keep: (records) => { d.known = clone(records); },
    apply: (next) => { Object.assign(d, clone(next)); d.applied++; },
    sync: async () => {
      const result = await syncOnce({ device: d, remote, now: tick, busy: () => d.busy, joining: !d.joined });
      d.joined = true;
      return result;
    },
  };
  return d;
}

const piece = (id, name, more = {}) => ({ id, name, category: 'top', qty: 1, ...more });
const trip = (id, more = {}) => ({ id, place: { name: 'Rome' }, checked: {}, ...more });
const names = (d) => d.inventory.map((it) => it.name).sort();

async function pair(data) {
  const remote = sharedCopy();
  const mac = device(remote, data);
  const phone = device(remote);
  await mac.sync();
  await phone.sync();
  return { remote, mac, phone };
}

await testAsync('sync: a new phone gets the clothes, trips, sizes and price ranges on the Mac', async () => {
  const shopping = { sizes: { shoes: 'UK 9' }, prices: { jeans: [20, 60] }, custom: ['arket.com'], countries: ['uk'], notes: 'No logos' };
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')], trips: [trip('t')], prefs: { unit: 'C', theme: 'dark', receipts: ['r|1'], shopping } });
  equal(phone.inventory, mac.inventory);
  equal(phone.trips, mac.trips);
  equal(phone.prefs.shopping.sizes, { shoes: 'UK 9' });
  equal(phone.prefs.shopping.prices, { jeans: [20, 60] });
  equal(phone.prefs.shopping.custom, ['arket.com']);
  equal(phone.prefs.shopping.countries, ['uk']);
  equal(phone.prefs.shopping.notes, 'No logos');
  equal(phone.prefs.receipts, ['r|1']);
});

await testAsync('sync: light or dark, and °C or °F, stay as they are on each device', async () => {
  const { phone } = await pair({ prefs: { unit: 'F', theme: 'dark' } });
  equal([phone.prefs.unit, phone.prefs.theme], ['C', 'light']);
});

await testAsync('sync: different pieces added on both devices are all kept', async () => {
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')] });
  mac.inventory.push(piece('b', 'Grey hoodie'));
  phone.inventory.push(piece('c', 'Black jeans'));
  await mac.sync(); await phone.sync(); await mac.sync();
  equal(names(mac), ['Black jeans', 'Blue polo', 'Grey hoodie']);
  equal(names(phone), names(mac));
});

await testAsync('sync: when the same piece is changed on both, the later change wins', async () => {
  for (const order of [['mac', 'phone'], ['phone', 'mac']]) {
    const both = await pair({ inventory: [piece('a', 'Blue polo')] });
    const { remote } = both;
    remote.offline = true;
    for (const who of order) {
      both[who].inventory[0].name = `From ${who}`;
      try { await both[who].sync(); } catch { /* offline, but the time of the change is noted */ }
    }
    remote.offline = false;
    await both.mac.sync(); await both.phone.sync(); await both.mac.sync();
    equal([names(both.mac), names(both.phone)], [[`From ${order[1]}`], [`From ${order[1]}`]]);
  }
});

await testAsync('sync: something removed on one device goes from the other, and does not come back', async () => {
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo'), piece('b', 'Grey hoodie')], trips: [trip('t')] });
  phone.inventory = phone.inventory.filter((it) => it.id !== 'a');
  phone.trips = [];
  await phone.sync(); await mac.sync(); await phone.sync(); await mac.sync();
  equal([names(mac), names(phone)], [['Grey hoodie'], ['Grey hoodie']]);
  equal([mac.trips, phone.trips], [[], []]);
});

await testAsync('sync: undoing a removal brings the piece back on both', async () => {
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')] });
  const before = clone(phone.inventory);
  phone.inventory = [];
  await phone.sync(); await mac.sync();
  phone.inventory = before;
  await phone.sync(); await mac.sync();
  equal([names(mac), names(phone)], [['Blue polo'], ['Blue polo']]);
});

await testAsync('sync: two devices saving at the same moment lose nothing', async () => {
  const { remote, mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')] });
  mac.inventory.push(piece('b', 'Grey hoodie'));
  phone.inventory.push(piece('c', 'Black jeans'));
  remote.beforeWrite = () => phone.sync();
  await mac.sync(); await phone.sync();
  equal(names(mac), ['Black jeans', 'Blue polo', 'Grey hoodie']);
  equal(names(phone), names(mac));
});

await testAsync('sync: a change made while waiting for GitHub is kept', async () => {
  const { remote, mac } = await pair({ inventory: [piece('a', 'Blue polo')] });
  mac.inventory.push(piece('b', 'Grey hoodie'));
  remote.beforeWrite = () => { mac.inventory.push(piece('c', 'Black jeans')); };
  await mac.sync(); await mac.sync();
  equal(names(mac), ['Black jeans', 'Blue polo', 'Grey hoodie']);
  assert(remote.text.includes('Black jeans'), 'shared');
});

await testAsync('sync: with nothing changed, nothing is saved or redrawn', async () => {
  const { remote, mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')], prefs: { shopping: { skip: [], sizes: {} } } });
  const [saves, drawn] = [remote.saves, mac.applied + phone.applied];
  await mac.sync(); await phone.sync(); await mac.sync();
  equal([remote.saves, mac.applied + phone.applied], [saves, drawn]);
});

await testAsync('sync: joining a phone that has clothes of its own adds them to the shared list', async () => {
  const remote = sharedCopy();
  const mac = device(remote, { inventory: [piece('a', 'Blue polo', { qty: 3 })] });
  const phone = device(remote, { inventory: [piece('a', 'Blue polo', { qty: 1 }), piece('z', 'Red scarf')] });
  await mac.sync(); await phone.sync(); await mac.sync();
  equal(names(mac), ['Blue polo', 'Red scarf']);
  equal(names(phone), names(mac));
  equal(phone.inventory.find((it) => it.id === 'a').qty, 3, 'the shared list wins where the two differ');
});

await testAsync('sync: the same piece entered separately on each device is not listed twice on joining', async () => {
  const remote = sharedCopy();
  const mac = device(remote, { inventory: [piece('a', 'Blue polo')] });
  const phone = device(remote, { inventory: [piece('z', 'Blue polo'), piece('y', 'Blue polo')] });
  await mac.sync(); await phone.sync(); await mac.sync();
  equal(mac.inventory.length, 2, 'one matched, and the second of the phone’s two is its own');
  equal(phone.inventory.length, 2);
});

await testAsync('sync: joining with an old copy does not bring back what was removed since', async () => {
  const { remote, mac } = await pair({ inventory: [piece('a', 'Blue polo'), piece('b', 'Grey hoodie')] });
  mac.inventory = mac.inventory.filter((it) => it.id !== 'a');
  await mac.sync();
  const old = device(remote, { inventory: [piece('a', 'Blue polo'), piece('b', 'Grey hoodie')] });
  await old.sync(); await mac.sync();
  equal([names(mac), names(old)], [['Grey hoodie'], ['Grey hoodie']]);
});

await testAsync('sync: a list that has gone missing from the device is brought back, not removed everywhere', async () => {
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')], trips: [trip('t')] });
  phone.data = () => ({ inventory: null, trips: null, prefs: null });
  await phone.sync(); await mac.sync();
  equal([names(mac), mac.trips.length], [['Blue polo'], 1]);
  equal([names(phone), phone.trips.length], [['Blue polo'], 1]);
});

await testAsync('sync: while something is half done here, changes are sent but none are brought in', async () => {
  const { mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')] });
  mac.inventory.push(piece('b', 'Grey hoodie'));
  await mac.sync();
  phone.inventory.push(piece('c', 'Black jeans'));
  phone.busy = true;
  equal(await phone.sync(), { waiting: true });
  equal(names(phone), ['Black jeans', 'Blue polo'], 'left alone');
  await mac.sync();
  equal(names(mac), ['Black jeans', 'Blue polo', 'Grey hoodie'], 'sent');
  phone.busy = false;
  equal(await phone.sync(), { waiting: false });
  equal(names(phone), names(mac));
});

await testAsync('sync: a phone whose clock is slow can still change what the Mac changed', async () => {
  const { remote, mac, phone } = await pair({ inventory: [piece('a', 'Blue polo')] });
  mac.inventory[0].name = 'Navy polo';
  await mac.sync(); await phone.sync();
  phone.inventory[0].name = 'Green polo';
  await syncOnce({ device: phone, remote, now: () => 5, joining: false });
  await mac.sync();
  equal(names(mac), ['Green polo']);
});

await testAsync('sync: a shared copy it cannot read is left alone, and so is the device', async () => {
  for (const text of ['{ not json', '[]', '{"app":"outfitter","version":2,"records":{}}']) {
    const remote = sharedCopy(text);
    const mac = device(remote, { inventory: [piece('a', 'Blue polo')] });
    let message = '';
    try { await mac.sync(); } catch (err) { message = err.message; }
    assert(message, `refused ${text}`);
    equal([remote.text, names(mac)], [text, ['Blue polo']]);
  }
});

await testAsync('sync: ticks, bought items and swaps made on both devices for one trip are all kept', async () => {
  const { mac, phone } = await pair({ trips: [trip('t', { checked: { socks: true } })] });
  phone.trips[0].checked = { socks: true, shirts: true, shoes: true };
  phone.trips[0].bought = { hat: 1 };
  mac.trips[0].checked = { socks: false, belt: true };
  mac.trips[0].pins = { shirts: ['a', 'b'] };
  await phone.sync(); await mac.sync(); await phone.sync();
  for (const d of [mac, phone]) {
    const { checked, bought, pins } = d.trips[0];
    equal([checked.socks, checked.belt, checked.shirts, checked.shoes, bought, pins], [false, true, true, true, { hat: 1 }, { shirts: ['a', 'b'] }]);
  }
});

await testAsync('sync: ticking a trip that was deleted on the other device settles down', async () => {
  const { remote, mac, phone } = await pair({ trips: [trip('t'), trip('u')] });
  mac.trips = mac.trips.filter((t) => t.id !== 't');
  phone.trips.find((t) => t.id === 't').checked = { socks: true };
  await mac.sync(); await phone.sync(); await mac.sync(); await phone.sync();
  equal([mac.trips.map((t) => t.id), phone.trips.map((t) => t.id)], [['u'], ['u']]);
  const saves = remote.saves;
  await mac.sync(); await phone.sync();
  equal(remote.saves, saves);
});

await testAsync('sync: price boxes left blank on the first device do not wipe the ranges on the second', async () => {
  const remote = sharedCopy();
  const phone = device(remote, { prefs: { shopping: { prices: { jeans: ['20', '60'], shirt: ['', ''] } } } });
  const mac = device(remote, { prefs: { shopping: { prices: { shirt: [30, 90] } } } });
  await phone.sync(); await mac.sync(); await phone.sync();
  for (const d of [mac, phone]) equal([d.prefs.shopping.prices.jeans, d.prefs.shopping.prices.shirt], [['20', '60'], [30, 90]]);
});
