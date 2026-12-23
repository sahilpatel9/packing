// Works out what to buy next: what upcoming trips are short of, then gaps in My clothes.
// Pure functions only.

import { CATEGORIES, KINDS, TAGS, WARMTHS, effectiveTags, findKind } from './catalog.js';
import { kindsToMatch } from './importer.js';
import { fit, matchInventory, packingListFor } from './rotation.js';
import { shoppingList, isBought } from './shopping.js';

const TOPS_PER_BOTTOM = 4;
const MOST_BOTTOMS = 6; // past this, more tops do not call for more bottoms

// What a wardrobe needs to cope with most trips, whatever the season. Specific things come first,
// so a pair of smart trousers put on the list also counts as a pair of trousers.
function essentials(inventory) {
  const tops = count(inventory.filter((it) => it.category === 'top'));
  const bottoms = Math.min(MOST_BOTTOMS, Math.max(2, Math.ceil(tops / TOPS_PER_BOTTOM)));
  return [
    { id: 'gap-coat', label: 'Warm coat', why: 'for cold trips and winter',
      slot: { category: 'outerwear', kinds: ['coat', 'puffer'], warmth: ['warm', 'mid'] } },
    { id: 'gap-rain', label: 'Rain jacket', why: 'for wet days in any season',
      slot: { category: 'outerwear', kinds: ['rainjacket', 'lightjacket', 'coat', 'puffer'], tags: ['waterproof'] } },
    { id: 'gap-smart-top', label: 'Smart shirt or top', why: 'for dinners, meetings and events',
      slot: { category: 'top', kinds: ['shirt', 'polo', 'longsleeve'], tags: ['smart'] } },
    { id: 'gap-smart-bottom', label: 'Smart trousers or skirt', why: 'for dinners, meetings and events',
      slot: { category: 'bottom', kinds: ['trousers', 'skirt'], tags: ['smart'] } },
    { id: 'gap-bottoms', label: 'Trousers, jeans or other bottoms', qty: bottoms, why: `about one for every four of your ${tops} tops`,
      slot: { category: 'bottom', kinds: ['trousers', 'jeans', 'skirt', 'shorts', 'leggings'] } },
    { id: 'gap-layer', label: 'Jumper or mid-layer', qty: 2, why: 'one to wear while the other is washed',
      slot: { category: 'midlayer' } },
    { id: 'gap-smart-shoes', label: 'Smart shoes', why: 'for dinners, meetings and events',
      slot: { category: 'shoes', kinds: ['smartshoes', 'boots', 'everyday'], tags: ['smart'] } },
    { id: 'gap-shoes', label: 'Everyday shoes', why: 'for walking around',
      slot: { category: 'shoes', kinds: ['trainers', 'everyday', 'boots'] } },
  ].map((it) => ({ qty: 1, ...it }));
}

const count = (items) => items.reduce((sum, it) => sum + (it.qty || 1), 0);

// Why a piece you own does not do the job, as a list of short reasons. Empty when it does.
function shortcomings(slot, p) {
  if (fit(slot, p) != null) return [];
  const reasons = [];
  if (slot.kinds && p.kind && !slot.kinds.includes(p.kind)) {
    reasons.push((findKind(p.category, p.kind)?.label || 'something else').split(' or ')[0].toLowerCase());
  }
  const own = effectiveTags(p);
  for (const t of slot.tags || []) if (!own.includes(t)) reasons.push(`not ${TAGS.find((x) => x.id === t).label.toLowerCase()}`);
  if (reasons.length) return reasons;
  const place = (id) => WARMTHS.findIndex((w) => w.id === id);
  return [place(p.warmth) < Math.min(...slot.warmth.map(place)) ? 'too light' : 'too warm'];
}

// The few pieces you own that come nearest, so you can judge whether you need another.
const SHOWN = 3;
function closestOwned(slot, inventory) {
  const fewest = (a, b) => a.length - b.length;
  return inventory.filter((p) => p.category === slot.category)
    // A sports set can be either half, so it is judged on the half that suits better.
    .map((p) => ({ p, reasons: kindsToMatch(p).map((kind) => shortcomings(slot, { ...p, kind })).sort(fewest)[0] }))
    .sort((a, b) => fewest(a.reasons, b.reasons))
    .slice(0, SHOWN)
    .map(({ p, reasons }) => ({ id: p.id, name: p.name, qty: p.qty || 1, reason: reasons.join(', ') }));
}

// Colours that go with most things, by type, the most useful first.
const EASY_COLOURS = {
  top: ['white', 'navy', 'grey', 'blue', 'black'],
  bottom: ['navy', 'beige', 'grey', 'black', 'brown'],
  midlayer: ['grey', 'navy', 'beige', 'black', 'green'],
  outerwear: ['navy', 'black', 'beige', 'grey', 'green'],
  shoes: ['white', 'brown', 'black'],
};

// Which easy colours you have least of, and the one you have most of. Null when there is nothing to go on.
function colourAdvice(slot, inventory) {
  const easy = EASY_COLOURS[slot.category];
  if (!easy || slot.colours) return null; // some trips ask for colours of their own
  const alike = inventory.filter((p) => p.category === slot.category && p.colour && (!slot.kinds || slot.kinds.includes(p.kind)));
  if (!alike.length) return null;
  const owned = (colour) => count(alike.filter((p) => p.colour === colour));
  const [most] = [...new Set(alike.map((p) => p.colour))].map((colour) => ({ colour, count: owned(colour) })).sort((a, b) => b.count - a.count);
  const smartShoes = slot.category === 'shoes' && slot.tags?.includes('smart');
  const pick = easy.filter((c) => owned(c) < most.count && !(smartShoes && c === 'white')).sort((a, b) => owned(a) - owned(b)).slice(0, 2);
  return { pick, most: most.count > 1 ? most : null };
}

// Kinds you own this many of are named as enough, unless something on the list asks for more.
const PLENTY = { top: 10, bottom: 6, midlayer: 5, outerwear: 4, shoes: 4 };
function plentyOf(inventory, items) {
  return Object.entries(PLENTY).flatMap(([category, enough]) => KINDS[category]
    .map((k) => ({ category, kind: k.id, label: k.label, count: count(inventory.filter((p) => p.category === category && p.kind === k.id)) }))
    .filter((k) => k.count >= enough && !items.some(({ slot }) => slot.category === category && (!slot.kinds || slot.kinds.includes(k.kind)))))
    .sort((a, b) => b.count - a.count);
}

// Something on the list, as if it were already bought, so nothing later asks for it again.
const asOwned = (item, n) => ({ id: `next-${n}`, name: item.label, ...item.draft });

// Returns:
//   items:      [{ key, label, buy, have, need, hints, draft, trips, by, why }], the soonest needed first.
//               `trips` names the trips that want it and `by` is when the first one leaves; a gap in
//               the wardrobe has neither, and says `why` instead.
//               `closest` is [{ id, name, qty, reason }] from your own clothes, where an empty reason
//               means it suits; `colours` is { pick, most } or null.
//   plenty:     [{ category, kind, label, count }] you have enough of already
//   skipped:    how many gaps were left out because their key is in `skip`
//   unrecorded: types with nothing under My clothes, which may just not have been added yet
export function nextBuys({ inventory, trips, today, skip = [] }) {
  const items = [];
  const unrecorded = new Set();
  let skipped = 0;
  let clothes = inventory; // what you own, plus everything put on the list so far

  // Soonest trip first. Each later trip is short only of what the earlier ones did not already add.
  const ahead = trips.filter((t) => t.start >= today).sort((a, b) => (a.start < b.start ? -1 : 1));
  for (const trip of ahead) {
    const found = shoppingList(packingListFor(trip, clothes), clothes);
    found.unrecorded.forEach((c) => unrecorded.add(c));
    for (const line of found.items) {
      clothes = [...clothes, asOwned(line, clothes.length)];
      if (isBought(line, trip.bought)) continue; // ticked off on the trip already
      const key = `${line.id}|${line.label}`;
      const same = items.find((it) => it.key === key);
      if (same) {
        same.buy += line.buy;
        same.need = Math.max(same.need, line.need);
        same.have = Math.max(0, same.need - same.buy);
        same.draft = { ...same.draft, qty: same.buy };
        same.trips.push(trip.place.name);
      } else {
        items.push({ ...line, key, trips: [trip.place.name], by: trip.start });
      }
    }
  }

  // Each essential is checked by itself, so one good coat can be both the warm one and the waterproof one.
  for (const line of essentials(inventory)) {
    const list = matchInventory({ sections: [{ items: [line] }] }, clothes);
    const found = shoppingList(list, clothes);
    found.unrecorded.forEach((c) => unrecorded.add(c));
    for (const it of found.items) {
      if (skip.includes(it.id)) { skipped += 1; continue; }
      clothes = [...clothes, asOwned(it, clothes.length)];
      items.push({ ...it, key: it.id, trips: [], by: null, why: line.why });
    }
  }
  return {
    items: items.map((it) => ({ ...it, closest: closestOwned(it.slot, inventory), colours: colourAdvice(it.slot, inventory) })),
    plenty: plentyOf(inventory, items),
    unrecorded: CATEGORIES.map((c) => c.label.toLowerCase()).filter((c) => unrecorded.has(c)),
    skipped,
  };
}
