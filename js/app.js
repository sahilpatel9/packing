// Entry point: wires the three screens together.

import { state, subscribe, setUnit } from './state.js';
import { $, $$ } from './ui/dom.js';
import { initTripForm, renderTrips } from './ui/trip.js';
import { initResults, renderResults } from './ui/results.js';
import { initInventory, renderInventory } from './ui/inventory.js';

const VIEWS = ['plan', 'clothes', 'trips'];

function showView() {
  const name = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plan';
  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== name;
  for (const a of $$('[data-nav]')) {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function renderUnits() {
  for (const b of $$('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === state.prefs.unit));
}

function renderAll() {
  renderUnits();
  renderResults();
  renderInventory();
  renderTrips();
}

for (const b of $$('[data-unit]')) b.addEventListener('click', () => setUnit(b.dataset.unit));
window.addEventListener('hashchange', showView);
document.addEventListener('packed-changed', renderTrips);

initTripForm();
initResults();
initInventory();
subscribe(renderAll);
renderAll();
showView();
