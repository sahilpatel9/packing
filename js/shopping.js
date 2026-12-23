// Turns the shortfalls on a packing list into things to buy before leaving.
// Pure functions only.

import { CATEGORIES, TAGS, COLOURS } from './catalog.js';
import { daysBetween } from './weather.js';

const FABRIC_WORDS = { synthetic: 'quick-dry synthetic', wool: 'wool or merino' };
const lower = (list, id) => (list.find((x) => x.id === id)?.label || id).toLowerCase();
const either = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0] || '');

// What to look for in the shop, beyond what the line's own name already says.
function hintsFor({ label, slot }) {
  const hints = (slot.tags || []).map((t) => lower(TAGS, t)).filter((t) => !label.toLowerCase().includes(t));
  // Linen is a fine shirt but not a fine sock, so it is only suggested for tops and bottoms.
  const fabrics = (slot.materials || []).filter((m) => m !== 'linen' || ['top', 'bottom'].includes(slot.category));
  if (fabrics.length) hints.push(either(fabrics.slice(0, 2).map((m) => FABRIC_WORDS[m] || m)));
  if (slot.colours?.length) hints.push(`in ${either(slot.colours.map((c) => lower(COLOURS, c)))}`);
  return hints;
}

const tagsFor = (slot) => [...new Set([...(slot.tags || []), ...(slot.prefer || [])])];

// `list` is a packing list already matched to `inventory` (see matchInventory). Returns:
//   items:      [{ id, label, buy, have, need, hints, slot, draft }], where draft fills in the Add clothes form
//   unrecorded: types the trip calls for that have nothing under My clothes. They may just not
//               have been added yet, so they are named rather than put on the list.
//   unchecked:  labels of things to wear that cannot be matched to your clothes, such as ski wear
export function shoppingList(list, inventory) {
  const recorded = new Set(inventory.map((it) => it.category));
  const all = list.sections.flatMap((s) => s.items);
  const lines = all.filter((it) => it.slot);
  const items = lines.filter((it) => it.short > 0).map((it) => ({
    id: it.id,
    label: it.label,
    buy: it.short,
    have: it.qty - it.short,
    need: it.qty,
    hints: hintsFor(it),
    slot: it.slot,
    draft: {
      category: it.slot.category,
      kind: it.slot.kinds?.[0] || '',
      warmth: it.slot.warmth?.[0] || 'mid',
      tags: tagsFor(it.slot).length ? tagsFor(it.slot) : ['casual'], // casual is the form's own default
      qty: it.short,
    },
  }));
  const missing = new Set(lines.map((it) => it.slot.category).filter((c) => !recorded.has(c)));
  return {
    items,
    unrecorded: CATEGORIES.filter((c) => missing.has(c.id)).map((c) => c.label.toLowerCase()),
    unchecked: all.filter((it) => it.worn).map((it) => it.label),
  };
}

// `bought` holds how many were bought for each line, so needing more later unticks it.
export const isBought = (item, bought) => (bought?.[item.id] || 0) >= item.buy;

// How long is left to shop, or null once the trip has begun.
export function timeLeft(start, today) {
  const n = daysBetween(today, start);
  if (n < 0) return null;
  return n === 0 ? 'You leave today' : n === 1 ? 'You leave tomorrow' : `${n} days until you leave`;
}
