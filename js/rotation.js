// Fills packing-list lines with clothes you own, and plans what to wear each day.
// Pure functions only.

import { bandFor, effectiveTags, THRESHOLDS as T } from './catalog.js';
import { isRainy, isSnowy, needsLayer } from './rules.js';

// Returns a copy of the list where each line that maps to clothing carries:
//   picks: [{ name, count }] taken from the inventory
//   short: how many are still missing (only when you own something in that category)
export function matchInventory(list, inventory) {
  const pool = inventory.map((it) => ({ ...it, tags: it.tags || [], left: Math.max(0, it.qty || 1) }));
  const owned = new Set(pool.map((p) => p.category));
  const lines = list.sections.flatMap((s) => s.items).filter((it) => it.slot);
  // The pickiest lines choose first: required tags, then the fewest acceptable kinds.
  // So a smart shirt is not used up as a casual top, nor the only polos before golf gets them.
  const breadth = (line) => line.slot.kinds?.length || 99;
  const order = [...lines].sort((a, b) => (b.slot.tags?.length || 0) - (a.slot.tags?.length || 0) || breadth(a) - breadth(b));
  const result = new Map();

  for (const line of order) {
    const { category, kinds, warmth, tags = [], prefer = [], materials = [], avoid = [], colours = [] } = line.slot;
    const candidates = pool
      .filter((p) => p.left > 0 && p.category === category)
      .map((p) => ({ p, kindMatch: Boolean(kinds && p.kind && kinds.includes(p.kind)), tags: effectiveTags(p) }))
      // An item that says what it is must be the right kind of thing (jeans never fill a shorts line).
      .filter((c) => !kinds || !c.p.kind || c.kindMatch)
      // One that does not say is judged on warmth instead.
      .filter((c) => c.kindMatch || !warmth || !c.p.warmth || warmth.includes(c.p.warmth))
      .filter((c) => tags.every((t) => c.tags.includes(t)))
      .map((c) => {
        const at = warmth && c.p.warmth ? warmth.indexOf(c.p.warmth) : 0;
        let score = (at < 0 ? warmth.length : at) * 10;
        if (c.kindMatch) score -= 20 - kinds.indexOf(c.p.kind); // kinds are listed best first
        score -= prefer.filter((t) => c.tags.includes(t)).length * 5;
        // Earlier in the list is the stronger preference (quick-dry outranks cool when sink-washing).
        const fabric = materials.indexOf(c.p.material);
        if (fabric >= 0) score -= Math.max(2, 4 - fabric * 0.5);
        if (avoid.includes(c.p.material)) score += 6;
        if (colours.includes(c.p.colour)) score -= 5; // e.g. neutral colours on safari
        if (!tags.includes('smart') && c.tags.includes('smart')) score += 3;
        return { p: c.p, score };
      })
      .sort((a, b) => a.score - b.score);

    const picks = [];
    let need = line.qty;
    for (const { p } of candidates) {
      if (need <= 0) break;
      const take = Math.min(need, p.left);
      p.left -= take;
      need -= take;
      picks.push({ name: p.name, count: take });
    }
    result.set(line.id, { picks, short: owned.has(category) ? need : 0 });
  }

  return {
    ...list,
    sections: list.sections.map((s) => ({
      ...s,
      items: s.items.map((it) => (result.has(it.id) ? { ...it, ...result.get(it.id) } : it)),
    })),
  };
}

const UNIT_NAMES = {
  'top-short': 'T-shirt',
  'top-long': 'Long-sleeve top',
  'biz-shirts': 'Smart shirt',
  'bottom-shorts': 'Shorts',
  'bottom-trousers': 'Trousers',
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
    const wash = list.washDays.includes(i + 1);
    if (top?.over) overWears++;
    if (bottom?.over) overWears++;
    if (wash) for (const u of [...tops, ...bottoms, ...layers]) u.wears = 0;
    return { date: d.date, band, top, bottom, layer, outer: outerUnit ? { name: outerUnit.name } : null, wash };
  });

  return { days: plan, overWears };
}
