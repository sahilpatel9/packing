// Everything is kept in this browser's localStorage. Export gives a backup file. With syncing on,
// clothes, trips and shopping settings are also in a private GitHub repository: see sync.js.

import { COLOURS, MATERIALS, findKind } from './catalog.js';

// Saved under the app's first name, Packing. Renaming these would lose everyone's clothes and trips.
const KEYS = { inventory: 'packing.inventory', trips: 'packing.trips', prefs: 'packing.prefs' };
const SYNC = 'packing.sync'; // { key, owner, joined, at }. Never part of a backup: the key is private.
const SYNCED = 'packing.synced'; // what this device and the shared copy last agreed on, see sync.js
const DEFAULT_PREFS = { unit: 'C', theme: 'light' }; // theme: 'light' or 'dark'

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const savers = new Set();
export const onSave = (fn) => savers.add(fn);

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (Object.values(KEYS).includes(key)) savers.forEach((fn) => fn());
    return true;
  } catch {
    return false;
  }
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export const loadInventory = () => read(KEYS.inventory, []);
export const saveInventory = (items) => write(KEYS.inventory, items);
export const loadTrips = () => read(KEYS.trips, []);
export const saveTrips = (trips) => write(KEYS.trips, trips);
export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...read(KEYS.prefs, {}) });
export const savePrefs = (prefs) => write(KEYS.prefs, prefs);

export const loadSync = () => read(SYNC, null);
export const saveSync = (sync) => write(SYNC, sync);
export const loadSynced = () => read(SYNCED, {});
export const saveSynced = (records) => write(SYNCED, records);
export function forgetSync() {
  localStorage.removeItem(SYNC);
  localStorage.removeItem(SYNCED);
}

// As stored, with null for anything missing or damaged, which must not be mistaken for empty.
export function loadRaw() {
  const list = (x) => (Array.isArray(x) ? x : null);
  return { inventory: list(read(KEYS.inventory, null)), trips: list(read(KEYS.trips, null)), prefs: read(KEYS.prefs, null) };
}

// The open trip is not normally remembered, but reloading for an update should not close it.
const REOPEN = 'packing.reopen';
export function reopenAfterReload(id) {
  try { if (id) sessionStorage.setItem(REOPEN, id); } catch { /* the trip just starts closed */ }
}
export function takeReopened() {
  try {
    const id = sessionStorage.getItem(REOPEN);
    sessionStorage.removeItem(REOPEN);
    return id;
  } catch {
    return null;
  }
}

// A phone may close the app while you are away in Claude, so a check of your email is remembered for a
// while: without its panel there is nowhere to paste the answer.
const CHECKING = 'packing.checking';
const CHECK_LASTS = 3_600_000;
export const saveChecking = (at) => write(CHECKING, at);
export const forgetChecking = () => localStorage.removeItem(CHECKING);
export function isChecking(now) {
  const passed = now - Number(read(CHECKING, 0));
  return passed >= 0 && passed < CHECK_LASTS;
}

export function exportData() {
  return { app: 'packing', version: 1, exportedAt: new Date().toISOString(), inventory: loadInventory(), trips: loadTrips(), prefs: loadPrefs() };
}

// Calls `fn` when Outfitter saves something in another tab.
export const onOtherTab = (fn) => window.addEventListener('storage', (e) => {
  if (e.key === null || Object.values(KEYS).includes(e.key)) fn();
});

// Returns the cleaned inventory from a backup file, or throws with a plain reason.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not an Outfitter backup (it is not valid JSON).');
  }
  if (!data || !Array.isArray(data.inventory)) throw new Error('That file has no clothes list in it.');
  const inventory = data.inventory
    .filter((it) => it && typeof it.name === 'string' && typeof it.category === 'string')
    .map((it) => ({
      id: typeof it.id === 'string' ? it.id : uid(),
      name: it.name.slice(0, 80),
      category: it.category,
      kind: findKind(it.category, it.kind) ? it.kind : '',
      colour: COLOURS.some((c) => c.id === it.colour) ? it.colour : '',
      material: MATERIALS.some((m) => m.id === it.material) ? it.material : '',
      warmth: ['light', 'mid', 'warm'].includes(it.warmth) ? it.warmth : 'mid',
      tags: Array.isArray(it.tags) ? it.tags.filter((t) => typeof t === 'string') : [],
      qty: Math.max(1, Math.min(99, Math.floor(Number(it.qty) || 1))),
    }));
  // Which receipts these clothes came from; none in a backup made before receipts could be added.
  const receipts = Array.isArray(data.prefs?.receipts) ? data.prefs.receipts.filter((r) => typeof r === 'string') : [];
  return { inventory, trips: Array.isArray(data.trips) ? data.trips : null, receipts };
}
