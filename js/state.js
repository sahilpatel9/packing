// In-memory app state, mirrored to localStorage on every change.

import * as store from './store.js';

export const state = {
  prefs: store.loadPrefs(),
  inventory: store.loadInventory(),
  trips: store.loadTrips(),
  currentId: store.takeReopened(),
};

const subscribers = new Set();
export const subscribe = (fn) => subscribers.add(fn);
export const notify = () => subscribers.forEach((fn) => fn());

export const currentTrip = () => state.trips.find((t) => t.id === state.currentId) || null;

export function upsertTrip(trip, { silent = false } = {}) {
  const i = state.trips.findIndex((t) => t.id === trip.id);
  if (i >= 0) state.trips[i] = trip;
  else state.trips.unshift(trip);
  store.saveTrips(state.trips);
  if (!silent) notify();
}

export function setTrips(trips) {
  state.trips = trips;
  if (!trips.some((t) => t.id === state.currentId)) state.currentId = null;
  store.saveTrips(trips);
  notify();
}

export function setInventory(items) {
  state.inventory = items;
  store.saveInventory(items);
  notify();
}

export function setTheme(theme) {
  state.prefs = { ...state.prefs, theme };
  store.savePrefs(state.prefs);
  notify();
}

// Where to shop and what for: see DEFAULT_SHOPPING in shops.js.
export function setShopping(patch) {
  state.prefs = { ...state.prefs, shopping: { ...state.prefs.shopping, ...patch } };
  store.savePrefs(state.prefs);
  notify();
}

export function setUnit(unit) {
  state.prefs = { ...state.prefs, unit };
  store.savePrefs(state.prefs);
  notify();
}
