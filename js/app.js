// Entry point: wires the screens together.

import { state, subscribe, followOtherTabs, setUnit, setTheme } from './state.js';
import { watchForUpdate } from './update.js';
import { reopenAfterReload } from './store.js';
import { $, $$, toast } from './ui/dom.js';
import { initTripForm, renderForm, renderTrips } from './ui/trip.js';
import { initResults, renderResults } from './ui/results.js';
import { initInventory, renderInventory } from './ui/inventory.js';
import { initBuy, renderBuy, openSizesLink, openIdeasLink, openPricesLink } from './ui/buy.js';
import { isSizesLink } from './sizes.js';
import { isIdeasLink } from './ideas.js';
import { isPricesLink } from './prices.js';
import { initReceipts, isReceiptLink, openReceipts, resumeEmailCheck } from './ui/receipts.js';
import { initSync } from './ui/sync.js';

const VIEWS = ['plan', 'clothes', 'buy', 'trips'];

function showView() {
  const link = isReceiptLink(location.hash) ? location.href : '';
  const sizes = isSizesLink(location.hash) ? location.href : '';
  const ideas = isIdeasLink(location.hash) ? location.href : '';
  const prices = isPricesLink(location.hash) ? location.href : '';
  if (sizes || ideas || prices) history.replaceState(null, '', '#buy');
  const name = link ? 'clothes' : VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plan';
  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== name;
  for (const a of $$('[data-nav]')) {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  renderBuy();
  const problem = (link && openReceipts(link)) || (sizes && openSizesLink(sizes)) || (ideas && openIdeasLink(ideas)) || (prices && openPricesLink(prices));
  if (!problem) return;
  if (link) history.replaceState(null, '', '#clothes');
  toast(problem);
}

function renderUnits() {
  for (const b of $$('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === state.prefs.unit));
}

// Light unless Dark is picked in the header. The system's dark setting is deliberately not followed.
function renderTheme() {
  const shown = state.prefs.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = shown;
  for (const b of $$('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === shown));
  $('#theme-color').content = shown === 'dark' ? '#1a2d4d' : '#d3e6fb';
}

function renderAll() {
  renderTheme();
  renderUnits();
  renderForm();
  renderResults();
  renderInventory();
  renderBuy();
  renderTrips();
}

for (const b of $$('[data-unit]')) b.addEventListener('click', () => setUnit(b.dataset.unit));
for (const b of $$('[data-theme-set]')) b.addEventListener('click', () => setTheme(b.dataset.themeSet));
document.addEventListener('packed-changed', renderTrips);

initTripForm();
initResults();
initInventory();
initBuy();
initReceipts();
window.addEventListener('hashchange', showView); // after the screens, which close their dialogs on the same event
subscribe(renderAll);
followOtherTabs();
renderAll();
showView();
resumeEmailCheck();
initSync();

// Never reloads by itself: something may be half typed.
watchForUpdate(() => { $('#update').innerHTML = '<button type="button">New version: reload</button>'; });
$('#update').addEventListener('click', (e) => {
  if (!e.target.closest('button')) return;
  reopenAfterReload(state.currentId);
  location.reload();
});
