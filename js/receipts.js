// Clothes read from email receipts. The app cannot open an inbox itself: Claude reads the receipts
// and passes on what was bought in a link, for you to check before anything is added.
// Pure functions, no browser APIs.

import { readClothes } from './importer.js';

const MARK = '#add=';
const MOST = 200; // pieces read from one link
const line = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);

// The clothes sit after the #, the part of an address that browsers never send to the website.
// Each one needs a name; category, kind, colour, material, warmth, tags, qty, shop and date are optional.
export function receiptLink(app, bought) {
  return `${app}${MARK}${packed(bought)}`;
}

// Brackets and quotes are written as codes too, so the link survives being pasted into a message.
export const packed = (data) => encodeURIComponent(JSON.stringify(data)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

// Finds the link in whatever was pasted. Anyone could write one, so nothing in it is trusted.
export function readReceiptLink(text) {
  let bought;
  try {
    bought = JSON.parse(decodeURIComponent(String(text).match(/#add=([^\s)\]>"']+)/)[1]));
  } catch {
    bought = null;
  }
  if (!Array.isArray(bought)) throw new Error('That is not a complete receipts link. Copy the whole link from Claude and try again.');
  const items = [];
  const skipped = [];
  for (const raw of bought.slice(0, MOST)) {
    const { item } = readClothes(raw || {});
    if (item) items.push({ ...item, shop: line(raw.shop), date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date) && !Number.isNaN(Date.parse(raw.date)) ? raw.date : '' });
    else skipped.push(line(raw?.name) || 'Unnamed item');
  }
  return { items, skipped };
}

const spelled = (it) => it.name.trim().toLowerCase();
const sameName = (a, b) => a.category === b.category && spelled(a) === spelled(b);
const samePiece = (a) => (b) => sameName(a, b) && (a.colour || '') === (b.colour || '');
// The same name with a colour missing from one of them, or another name for the same kind in the same colour.
const alike = (a) => (b) => (sameName(a, b) && (!a.colour || !b.colour)) || (a.category === b.category && a.kind === b.kind && a.colour && a.colour === b.colour);

// Names a piece on a particular receipt. Without a shop and a date there is no telling two receipts apart.
const receiptKey = (it) => (it.shop && it.date ? [it.shop, it.date, it.category, it.colour, spelled(it)].join('|').toLowerCase() : null);

// Says how each piece bought sits with what you own:
//   another: you have this very piece, so its count goes up
//   similar: you have something like it, which may be the same piece added by hand
//   new:     nothing like it
//   added:   already added from this very receipt
export function reviewReceipts(items, inventory, added = []) {
  return items.map((item) => {
    const same = inventory.find(samePiece(item));
    if (added.includes(receiptKey(item))) return { item, status: 'added', match: same || null };
    if (same) return { item, status: 'another', match: same };
    const like = inventory.find(alike(item));
    return like ? { item, status: 'similar', match: like } : { item, status: 'new', match: null };
  });
}

// Returns your clothes with the chosen pieces in, and the receipts to remember so none is added twice.
export function addReceipts(chosen, inventory, added, newId) {
  const next = [...inventory];
  for (const { shop, date, ...piece } of chosen) {
    const at = next.findIndex(samePiece(piece));
    if (at < 0) next.push({ id: newId(), ...piece });
    else next[at] = { ...next[at], qty: Math.min(99, next[at].qty + piece.qty) };
  }
  return { inventory: next, added: [...new Set([...added, ...chosen.map(receiptKey).filter(Boolean)])] };
}
