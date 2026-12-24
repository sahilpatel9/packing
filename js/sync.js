// Keeps your clothes, trips and shopping settings the same on every device, through one shared copy.
//
// Everything is broken into small records: a piece of clothing, a trip, one tick on it, one size.
// Each has the time it last changed, as [time, value], and a removed one stays on as [time, null] so
// that a device which still has it knows to remove it. Joining two copies is then record by record,
// and the later change wins. Light or dark and °C or °F are not included: each device has its own.
//
// Nothing here touches the browser. `device` and `remote` are handed in: see ui/sync.js and github.js.

const VERSION = 1;
const TRIES = 6;

// Parts of the shopping settings that are lists of words, and those with a value for each name.
// Splitting them up lets two devices each add to the same one.
const LISTS = ['custom', 'without', 'skip', 'passed'];
const TABLES = ['sizes', 'prices'];
// The same goes for what is ticked, bought and swapped on a trip. Their records are named
// part:["trip id","checked","line id"].
const PARTS = ['checked', 'bought', 'pins'];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const kindOf = (key) => key.slice(0, key.indexOf(':'));
const nameOf = (key) => key.slice(key.indexOf(':') + 1);
// Editing one price saves a blank pair for every other kind of clothing. Those are not choices.
const isBlank = (x) => x == null || x === '' || (Array.isArray(x) && x.every((v) => !v));
const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

function toValues({ inventory, trips, prefs }) {
  const found = {};
  for (const it of inventory || []) found[`item:${it.id}`] = it;
  for (const { checked, bought, pins, ...trip } of trips || []) {
    found[`trip:${trip.id}`] = trip;
    for (const [part, table] of Object.entries({ checked, bought, pins })) {
      for (const [line, value] of Object.entries(table || {})) if (value != null) found[`part:${JSON.stringify([trip.id, part, line])}`] = value;
    }
  }
  for (const receipt of prefs?.receipts || []) found[`receipt:${receipt}`] = true;
  for (const [name, value] of Object.entries(prefs?.shopping || {})) {
    if (LISTS.includes(name)) for (const word of value || []) found[`${name}:${word}`] = true;
    else if (TABLES.includes(name)) {
      for (const [k, v] of Object.entries(value || {})) if (!isBlank(v)) found[`${name}:${k}`] = v;
    } else if (value != null) found[`shopping:${name}`] = value;
  }
  return found;
}

const liveIn = (records) => Object.entries(records).filter(([, [, value]]) => value !== null);

// Puts the records back into the shape the app uses, keeping this device's own order and settings.
function fromRecords(records, { inventory, trips, prefs }) {
  const live = liveIn(records);
  const values = (kind) => live.filter(([key]) => kindOf(key) === kind).map(([, [, value]]) => value);
  const names = (kind) => live.filter(([key]) => kindOf(key) === kind).map(([key]) => nameOf(key));
  const inOrder = (before, now) => {
    const at = new Map((before || []).map((x, i) => [x?.id ?? x, i]));
    const place = (x) => at.get(x?.id ?? x);
    const isNew = (x) => place(x) === undefined;
    return { old: now.filter((x) => !isNew(x)).sort((a, b) => place(a) - place(b)), fresh: now.filter(isNew) };
  };
  const newLast = ({ old, fresh }) => [...old, ...fresh];
  const newFirst = ({ old, fresh }) => [...fresh, ...old];

  const plans = new Map(values('trip').map((trip) => [trip.id, { ...trip, checked: {} }]));
  for (const [key, [, value]] of live) {
    if (kindOf(key) !== 'part') continue;
    const [id, part, line] = JSON.parse(nameOf(key));
    if (PARTS.includes(part)) (plans.get(id)[part] ||= {})[line] = value;
  }

  const shopping = {};
  for (const name of LISTS) shopping[name] = newLast(inOrder(prefs?.shopping?.[name], names(name)));
  for (const name of TABLES) shopping[name] = Object.fromEntries(live.filter(([key]) => kindOf(key) === name).map(([key, [, value]]) => [nameOf(key), value]));
  for (const [key, [, value]] of live) if (kindOf(key) === 'shopping') shopping[nameOf(key)] = value;
  return {
    inventory: newLast(inOrder(inventory, values('item'))),
    trips: newFirst(inOrder(trips, [...plans.values()])),
    prefs: { ...prefs, receipts: newLast(inOrder(prefs?.receipts, names('receipt'))), shopping },
  };
}

// Marks what has changed on this device since `known`. A list that cannot be read comes in as null,
// and is taken as lost rather than emptied: otherwise one damaged phone would clear every device.
function noteChanges(known, data, now) {
  const next = { ...known };
  const found = toValues(data);
  // Never earlier than the change it replaces, so a slow clock cannot make a new change look old.
  const time = (key) => (known[key] ? Math.max(now, known[key][0] + 1) : now);
  const lost = (key) => data[{ item: 'inventory', trip: 'trips', part: 'trips' }[kindOf(key)] || 'prefs'] == null;
  for (const [key, value] of Object.entries(found)) if (!known[key] || !same(known[key][1], value)) next[key] = [time(key), value];
  for (const [key, [, value]] of Object.entries(known)) if (value !== null && !(key in found) && !lost(key)) next[key] = [time(key), null];
  return next;
}

// Where the times are equal the shared copy stands, so every device ends up with the same thing.
function join(theirs, ours) {
  const all = { ...theirs };
  for (const [key, record] of Object.entries(ours)) if (!theirs[key] || record[0] > theirs[key][0]) all[key] = record;
  // A tick made on one device goes with its trip when the other has deleted that.
  for (const [key, [time, value]] of liveIn(all)) {
    if (kindOf(key) === 'part' && !all[`trip:${JSON.parse(nameOf(key))[0]}`]?.[1]) all[key] = [time + 1, null];
  }
  return all;
}

// On joining, clothes entered by hand on both devices match in everything but their hidden id.
function withoutTwins(theirs, ours) {
  const looks = ({ id, ...rest }) => JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)));
  const unmatched = new Map();
  for (const [key, [, value]] of Object.entries(theirs)) {
    if (kindOf(key) !== 'item' || value === null || ours[key]) continue;
    unmatched.set(looks(value), (unmatched.get(looks(value)) || 0) + 1);
  }
  return Object.fromEntries(Object.entries(ours).filter(([key, [, value]]) => {
    if (kindOf(key) !== 'item' || value === null || theirs[key]) return true;
    const left = unmatched.get(looks(value)) || 0;
    if (left) unmatched.set(looks(value), left - 1);
    return !left;
  }));
}

function sameRecords(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key]));
}

function shows(records, data) {
  const found = toValues(data);
  const live = liveIn(records);
  return data.inventory && data.trips && live.length === Object.keys(found).length && live.every(([key, [, value]]) => key in found && same(found[key], value));
}

function readShared(text) {
  if (text === null) return {};
  let doc;
  try { doc = JSON.parse(text); } catch { /* handled below */ }
  if (doc?.app === 'outfitter' && doc.version > VERSION) throw new Error('Your other device has a newer version of Outfitter. Reload the app here, then sync again.');
  const sound = doc?.app === 'outfitter' && isObject(doc.records) && Object.values(doc.records).every((r) => Array.isArray(r) && r.length === 2 && Number.isFinite(r[0]));
  if (!sound) throw new Error('The shared copy on GitHub is damaged, so nothing was changed. Its earlier versions are in the history there.');
  return doc.records;
}

// One record to a line, so the history on GitHub shows what changed.
function writeShared(records) {
  const lines = Object.keys(records).sort().map((key) => `${JSON.stringify(key)}: ${JSON.stringify(records[key])}`);
  return `{"app": "outfitter", "version": ${VERSION}, "records": {\n${lines.join(',\n')}\n}}\n`;
}

// Brings this device and the shared copy together.
//   device   data(), records(), keep(records), apply(data)
//   remote   read() gives { text, version }; write(text, version) gives false if someone else saved first
//   busy     true while something is half done here: changes are sent, but none are brought in
//   joining  true the first time, when nobody can say how old this device's things are.
//            It always saves, so a key that can only read is found out straight away
// Gives { waiting: true } if there is something to bring in later.
export async function syncOnce({ device, remote, now, busy = () => false, joining = false }) {
  if (!joining) device.keep(noteChanges(device.records(), device.data(), now()));
  for (let i = 0; i < TRIES; i++) {
    const { text, version } = await remote.read();
    const theirs = readShared(text);
    // From here to the save nothing waits, so nothing can change underneath.
    const data = device.data();
    let ours = noteChanges(device.records(), data, joining ? 0 : now());
    if (joining) ours = withoutTwins(theirs, ours);
    const all = join(theirs, ours);
    const news = !shows(all, data);
    const waiting = news && busy();
    if (news && !waiting) device.apply(fromRecords(all, data));
    device.keep(waiting ? ours : all);
    if (text !== null && !joining && sameRecords(theirs, all)) return { waiting };
    if (await remote.write(writeShared(all), version)) return { waiting };
  }
  throw new Error('Your other device keeps saving at the same time. Try again in a minute.');
}
