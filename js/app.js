// Entry point: wires the three screens together.

import { state, subscribe, setUnit, setTheme } from './state.js';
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

// 'auto' follows the system; picking Light or Dark in the header overrides it.
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function renderTheme() {
  const choice = state.prefs.theme;
  const chosen = choice === 'light' || choice === 'dark';
  const shown = chosen ? choice : systemDark.matches ? 'dark' : 'light';
  document.documentElement.toggleAttribute('data-theme', chosen);
  if (chosen) document.documentElement.dataset.theme = choice;
  for (const b of $$('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === shown));
  $('#theme-color').content = shown === 'dark' ? '#101c30' : '#d3e6fb';
}

function renderAll() {
  renderTheme();
  renderUnits();
  renderResults();
  renderInventory();
  renderTrips();
}

for (const b of $$('[data-unit]')) b.addEventListener('click', () => setUnit(b.dataset.unit));
for (const b of $$('[data-theme-set]')) b.addEventListener('click', () => setTheme(b.dataset.themeSet));
systemDark.addEventListener('change', renderTheme);
window.addEventListener('hashchange', showView);
document.addEventListener('packed-changed', renderTrips);

initTripForm();
initResults();
initInventory();
subscribe(renderAll);
renderAll();
showView();
