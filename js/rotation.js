// Fills packing-list lines with clothes you own, and plans what to wear each day.
// Pure functions only.

import { bandFor, effectiveTags, DEFAULT_EVENINGS, THRESHOLDS as T } from './catalog.js';
import { kindsToMatch } from './importer.js';
import { buildPackingList, isRainy, isSnowy, needsLayer } from './rules.js';

// How much a repeat costs when choosing the next piece for a line. Small next to a poor fit
// (wrong warmth costs 10), so variety only decides between clothes that suit about equally.
const REPEAT = { item: 3, colour: 1.5, kind: 1 };

// Does this piece of clothing suit the line, and how well? Lower scores suit better; null means no.
export function fit(slot, p) {
  const { kinds, warmth, tags = [], prefer = [], materials = [], avoid = [], colours = [] } = slot;
  const own = effectiveTags(p);
  const kindMatch = Boolean(kinds && p.kind && kinds.includes(p.kind));
  // An item that says what it is must be the right kind of thing (jeans never fill a shorts line).
  if (kinds && p.kind && !kindMatch) return null;
  // One that does not say is judged on warmth instead.
  if (!kindMatch && warmth && p.warmth && !warmth.includes(p.warmth)) return null;
  if (!tags.every((t) => own.includes(t))) return null;
  const at = warmth && p.warmth ? warmth.indexOf(p.warmth) : 0;
  let score = (at < 0 ? warmth.length : at) * 10;
  if (kindMatch) score -= 20 - kinds.indexOf(p.kind); // kinds are listed best first
  score -= prefer.filter((t) => own.includes(t)).length * 5;
  // Earlier in the list is the stronger preference (quick-dry outranks cool when sink-washing).
  const fabric = materials.indexOf(p.material);
  if (fabric >= 0) score -= Math.max(2, 4 - fabric * 0.5);
  if (avoid.includes(p.material)) score += 6;
  if (colours.includes(p.colour)) score -= 5; // e.g. neutral colours on safari
  if (!tags.includes('smart') && !prefer.includes('smart') && own.includes('smart')) score += 3;
  return score;
}

// Returns a copy of the list where each line that maps to clothing carries:
//   picks:   [{ id, name, count }] taken from the inventory, spread across different items
//   short:   how many are still missing (only when you own something in that category)
//   options: [{ id, name, fits, usedBy }] other clothes you could swap in
//   pinned:  true when some of the picks are your own choices
// `pins` maps a line id to the item ids you chose for it; they are honoured before anything else.
export function matchInventory(list, inventory, pins = {}) {
  // A sports set goes in once for each half, so it can be the top on one line and the shorts on another.
  const pool = inventory.flatMap((it) => kindsToMatch(it).map((kind, _, kinds) =>
    ({ ...it, kind, half: kinds.length > 1, tags: it.tags || [], left: Math.max(0, it.qty || 1) })));
  // The right type for the line and, for a set, the half the line is about.
  const belongs = (line, p) => p.category === line.slot.category && (!p.half || !line.slot.kinds || line.slot.kinds.includes(p.kind));
  const owned = new Set(pool.map((p) => p.category));
  const lines = list.sections.flatMap((s) => s.items).filter((it) => it.slot);
  // The pickiest lines choose first: required tags, then a leaning to smart, then the fewest
  // acceptable kinds. So a smart shirt is not used up as a casual top, evening outfits get the
  // smart-casual pieces before daytime does, and golf gets polos before they are all gone.
  const strict = (line) => (line.slot.tags?.length || 0) + (line.slot.prefer?.includes('smart') ? 0.5 : 0);
  const breadth = (line) => line.slot.kinds?.length || 99;
  const order = [...lines].sort((a, b) => strict(b) - strict(a) || breadth(a) - breadth(b));
  const taken = new Map(lines.map((line) => [line.id, []]));
  const pinnedLines = new Set();

  // Your own choices come first, so no other line can take them.
  for (const line of order) {
    const units = taken.get(line.id);
    for (const id of pins[line.id] || []) {
      if (units.length >= line.qty) break;
      const p = pool.find((x) => x.id === id && belongs(line, x) && x.left > 0);
      if (!p) continue; // deleted since, or all of it is already spoken for
      p.left--;
      units.push(p);
      pinnedLines.add(line.id);
    }
  }

  // Then each line takes one piece at a time. Every pick makes another of the same item, colour
  // or kind a little less attractive, so ten tops are not ten of the same white T-shirt.
  for (const line of order) {
    const units = taken.get(line.id);
    const candidates = pool
      .filter((p) => belongs(line, p))
      .map((p) => ({ p, score: fit(line.slot, p) }))
      .filter((c) => c.score != null);
    const seen = { item: new Map(), colour: new Map(), kind: new Map() };
    const note = (p) => {
      seen.item.set(p, (seen.item.get(p) || 0) + 1);
      if (p.colour) seen.colour.set(p.colour, (seen.colour.get(p.colour) || 0) + 1);
      if (p.kind) seen.kind.set(p.kind, (seen.kind.get(p.kind) || 0) + 1);
    };
    units.forEach(note);
    const cost = (c) => c.score
      + (seen.item.get(c.p) || 0) * REPEAT.item
      + (seen.colour.get(c.p.colour) || 0) * REPEAT.colour
      + (seen.kind.get(c.p.kind) || 0) * REPEAT.kind;
    while (units.length < line.qty) {
      let best = null;
      for (const c of candidates) {
        if (c.p.left > 0 && (!best || cost(c) < cost(best))) best = c;
      }
      if (!best) break;
      best.p.left--;
      units.push(best.p);
      note(best.p);
    }
  }

  const users = new Map(); // item -> labels of the lines using it
  for (const line of lines) {
    for (const p of taken.get(line.id)) users.set(p, (users.get(p) || new Set()).add(line.label));
  }

  const result = new Map();
  for (const line of lines) {
    const units = taken.get(line.id);
    const picks = [];
    for (const p of units) {
      const pick = picks.find((x) => x.p === p);
      if (pick) pick.count++;
      else picks.push({ p, count: 1 });
    }
    // What else could go here: anything of the same category not already wholly on this line.
    const options = pool
      .filter((p) => belongs(line, p))
      .map((p) => ({ p, score: fit(line.slot, p), here: units.filter((u) => u === p).length }))
      .filter((o) => o.here < Math.max(1, o.p.qty || 1) && (o.p.left > 0 || [...(users.get(o.p) || [])].some((l) => l !== line.label)))
      .sort((a, b) => (a.score == null) - (b.score == null) || (a.p.left === 0) - (b.p.left === 0) || (a.score ?? 0) - (b.score ?? 0))
      .map((o) => ({
        id: o.p.id,
        name: o.p.name,
        fits: o.score != null,
        usedBy: o.p.left > 0 ? [] : [...users.get(o.p)].filter((l) => l !== line.label),
      }));
    result.set(line.id, {
      picks: picks.map(({ p, count }) => ({ id: p.id, name: p.name, count })),
      short: owned.has(line.slot.category) ? line.qty - units.length : 0,
      options,
      pinned: pinnedLines.has(line.id),
    });
  }

  return {
    ...list,
    sections: list.sections.map((s) => ({
      ...s,
      items: s.items.map((it) => (result.has(it.id) ? { ...it, ...result.get(it.id) } : it)),
    })),
  };
}

// A saved trip's packing list, filled in with these clothes.
export function packingListFor(trip, inventory) {
  // A trip saved before evening outfits existed gets the default, like a new one.
  const list = buildPackingList({ ...trip, evenings: trip.evenings ?? DEFAULT_EVENINGS, elevation: trip.place.elevation }, trip.days);
  return matchInventory(list, inventory, trip.pins || {});
}

const UNIT_NAMES = {
  'top-short': 'T-shirt',
  'top-long': 'Long-sleeve top',
  'biz-shirts': 'Smart shirt',
  'bottom-shorts': 'Shorts',
  'bottom-trousers': 'Trousers',
  'eve-top': 'Evening shirt',
  'eve-bottom': 'Chinos',
  midlayer: 'Jumper',
  'rain-jacket': 'Rain jacket',
  'wind-jacket': 'Wind jacket',
};

function unitsFor(line) {
  const names = [];
  for (const pick of line.picks || []) {
    for (let i = 0; i < pick.count; i++) names.push(pick.count > 1 ? `${pick.name} ${i + 1}` : pick.name);
  }
  const generic = line.qty - names.length;
  // The coat line is worded by the weather ("Jacket", "Warm coat, ideally waterproof"): keep its own name.
  const base = line.id === 'coat' ? line.label.split(',')[0] : UNIT_NAMES[line.id] || line.label;
  for (let i = 0; i < generic; i++) names.push(line.qty > 1 ? `${base} ${names.length + 1}` : base);
  return names.map((name) => ({
    name,
    lineId: line.id,
    kind: line.kind,
    maxWears: line.wears ?? Infinity,
    wears: 0,
    lastWorn: -1,
  }));
}

// Wearable items first, then the best-suited kind, then whichever has rested longest.
function pick(units, kindRank, dayIndex) {
  if (!units.length) return null;
  const rank = (u) => kindRank[u.kind] ?? 0;
  const sorted = [...units].sort((a, b) =>
    (a.wears >= a.maxWears) - (b.wears >= b.maxWears) || rank(a) - rank(b) || a.lastWorn - b.lastWorn || a.wears - b.wears);
  const u = sorted[0];
  const over = u.wears >= u.maxWears;
  u.wears++;
  u.lastWorn = dayIndex;
  return { name: u.name, wear: u.wears, over };
}

export function planRotation(list, days) {
  const lines = list.sections.flatMap((s) => s.items).filter((it) => it.role);
  const byRole = (role) => lines.filter((l) => l.role === role).flatMap(unitsFor);
  const tops = byRole('top');
  const bottoms = byRole('bottom');
  const layers = byRole('layer');
  const outers = byRole('outer');
  const eveTops = byRole('eve-top');
  const eveBottoms = byRole('eve-bottom');
  const eveDays = new Set(eveTops.length || eveBottoms.length ? list.eveningDays || [] : []);
  let overWears = 0;

  const plan = days.map((d, i) => {
    const band = bandFor(d.feelsMax);
    const warmDay = band === 'hot' || band === 'warm';
    const coolDay = band === 'cool' || band === 'cold' || band === 'freezing';
    const top = pick(tops, coolDay ? { long: 0, short: 1, smart: 2 } : warmDay ? { short: 0, long: 1, smart: 2 } : { short: 0, long: 0, smart: 2 }, i);
    const bottom = pick(bottoms, band === 'hot' ? { shorts: 0, trousers: 1 } : warmDay ? { shorts: 0, trousers: 0 } : { trousers: 0, shorts: 1 }, i);
    const layer = needsLayer(d) ? pick(layers, {}, i) : null;
    const outerUnit = outers.find((u) =>
      u.lineId === 'coat' ? coolDay || isRainy(d) || isSnowy(d)
        : u.lineId === 'rain-jacket' ? isRainy(d)
          : (d.wind ?? 0) >= T.windKmh);
    // The second outfit of the day, on the evenings you change.
    const evening = eveDays.has(i + 1) ? { top: pick(eveTops, {}, i), bottom: pick(eveBottoms, {}, i) } : null;
    const wash = list.washDays.includes(i + 1);
    if (top?.over) overWears++;
    if (bottom?.over) overWears++;
    if (evening?.top?.over) overWears++;
    if (wash) for (const u of [...tops, ...bottoms, ...layers, ...eveTops, ...eveBottoms]) u.wears = 0;
    return { date: d.date, band, top, bottom, layer, outer: outerUnit ? { name: outerUnit.name } : null, evening, wash };
  });

  return { days: plan, overWears };
}
