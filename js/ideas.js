// "Something different" on What to buy: pieces unlike what you own, found on sale by Claude and
// passed on in a link. Pure functions, no browser APIs.

import { CATEGORIES, COLOURS, MATERIALS, findKind } from './catalog.js';
import { inPrice } from './prices.js';
import { packed } from './receipts.js';

const MARK = '#ideas=';
const MOST = 60; // picks kept at once
const AT_ONCE = 6; // picks on show
const LONGEST = 500; // web address
// Where most small shops keep their photos, and Google Shopping's own small copies.
const PICTURES = /^(cdn\.shopify|encrypted-tbn\d\.gstatic)\.com$/;

const line = (text, longest) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, longest).trim();
const known = (list, id) => (list.some((x) => x.id === id) ? id : '');
const price = (n) => (typeof n === 'number' && n > 0 && n < 100000 ? n : 0);
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// The site in a secure web address, without "www.", or '' when it is anything else.
const siteOf = (url) => String(url ?? '').match(/^https:\/\/(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})\/[^\s"'<>\\]*$/i)?.[1].toLowerCase() || '';
export const shopOf = ({ url }) => siteOf(url);

// The address without the parts that only follow you around. Some shops name the product after the ?.
const TRACKING = /^(utm_\w*|gclid|gbraid|wbraid|fbclid|msclkid|srsltid)(=|$)/i;
function plain(address) {
  const [page, query = ''] = String(address ?? '').trim().split('#')[0].split('?');
  const kept = query.split('&').filter((part) => part && !TRACKING.test(part)).join('&');
  const url = kept ? `${page}?${kept}` : page;
  return url.length <= LONGEST ? url : '';
}

// A pick with only the fields and values this app knows, or null when it lacks something it needs.
export function cleanPick(raw) {
  const url = plain(raw?.url);
  const site = siteOf(url);
  const name = line(raw?.name, 80);
  const now = price(raw?.now);
  if (!site || !name || !now || !isDate(raw.checked)) return null;
  const from = siteOf(raw.photo);
  const category = known(CATEGORIES, raw.category);
  return {
    name,
    url,
    photo: PICTURES.test(from) || from === site || from.endsWith(`.${site}`) ? raw.photo : '',
    now,
    was: price(raw.was) > now ? raw.was : 0,
    why: line(raw.why, 160),
    stock: line(raw.stock, 60),
    saving: line(raw.saving, 160),
    checked: raw.checked,
    category,
    kind: findKind(category, raw.kind) ? raw.kind : '',
    colour: known(COLOURS, raw.colour),
    material: known(MATERIALS, raw.material),
  };
}

export const ideasLink = (app, ideas) => `${app}${MARK}${packed(ideas)}`;
export const isIdeasLink = (hash) => hash.startsWith(MARK);

// Anyone could write a link, so nothing in it is trusted.
export function readIdeasLink(text) {
  let raw;
  try {
    raw = JSON.parse(decodeURIComponent(String(text).match(/#ideas=([^\s)\]>"']+)/)[1]));
  } catch { /* handled below */ }
  if (!Array.isArray(raw)) throw new Error('That is not a complete link to new picks. Open the whole link from Claude and try again.');
  const ideas = raw.slice(0, MOST).map(cleanPick).filter(Boolean);
  if (!ideas.length) throw new Error('There are no picks in that link.');
  return ideas;
}

// `seen` numbers the refresh that last moved a pick on; a pick without it has not been seen yet.
const lastSeen = (it) => it.seen || 0;

// The picks to remember: newest first, each piece once with its latest price. Give it only the kept
// ones you have not refused or bought, so that those do not use up the room. Ones your price ranges hide
// stay, in case you change the ranges, but are the first to go when there are too many.
export function keepIdeas(fresh, kept = [], prices = {}) {
  const all = [...fresh, ...kept].sort((a, b) => b.checked.localeCompare(a.checked));
  const once = all.filter((it, i) => all.findIndex((x) => x.url === it.url) === i);
  const room = new Set([...once.filter((it) => inPrice(it, prices)), ...once.filter((it) => !inPrice(it, prices))].slice(0, MOST));
  return once.filter((it) => room.has(it)).map((it) => {
    const seen = lastSeen(kept.find((x) => x.url === it.url) || it);
    return seen ? { ...it, seen } : it;
  });
}

const spelled = (it) => it.name.trim().toLowerCase();

// `passed` lists the addresses of picks you said are not for you, and `prices` your price ranges.
export function ideasToShow({ ideas = [], passed = [], prices }, inventory) {
  const owned = new Set(inventory.map(spelled));
  return ideas.filter((it) => !passed.includes(it.url) && !owned.has(spelled(it)) && inPrice(it, prices));
}

// How many picks only your price ranges hide.
export const outOfRange = (shopping, inventory) => ideasToShow({ ...shopping, prices: {} }, inventory).filter((it) => !inPrice(it, shopping.prices)).length;

// The six to show, unseen ones first and then those seen longest ago, and how many more there are
// that you have not seen yet.
export function ideasNow(ideas) {
  const now = [...ideas].sort((a, b) => lastSeen(a) - lastSeen(b)).slice(0, AT_ONCE);
  return { now, left: ideas.filter((it) => !lastSeen(it) && !now.includes(it)).length };
}

// Marks the ones on show as seen, so that others come forward.
export function refreshIdeas(ideas, now) {
  const seen = Math.max(0, ...ideas.map(lastSeen)) + 1;
  return ideas.map((it) => (now.some((x) => x.url === it.url) ? { ...it, seen } : it));
}

// What stays refused once the hidden picks in the list are shown again: those from earlier months.
export const passedAfterShowing = ({ ideas, passed }) => passed.filter((url) => !ideas.some((it) => it.url === url));

// How many of that kind you own, and the names of any in the same colour. Null when the kind is not known.
export function besideYours({ category, kind, colour }, inventory) {
  if (!kind) return null;
  const alike = inventory.filter((it) => it.category === category && it.kind === kind);
  return {
    count: alike.reduce((sum, it) => sum + (it.qty || 1), 0),
    same: alike.filter((it) => colour && it.colour === colour).map((it) => it.name),
  };
}
