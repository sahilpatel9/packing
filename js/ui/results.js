// The trip page: title and weather, then the packing checklist, shopping list, notes and day-by-day outfits.

import { bandLabel, COLOURS, CATEGORIES, DEFAULT_EVENINGS } from '../catalog.js';
import { buildPackingList, isSnowy } from '../rules.js';
import { matchInventory, planRotation } from '../rotation.js';
import { shoppingList, isBought, timeLeft } from '../shopping.js';
import { todayISO } from '../weather.js';
import { state, currentTrip, upsertTrip } from '../state.js';
import { draftItem } from './inventory.js';
import { $, esc, plural, fmtTemp, fmtDate, tripTitle, toast } from './dom.js';

export function computeList(trip) {
  // A trip saved before evening outfits existed gets the default, like a new one.
  const list = buildPackingList({ ...trip, evenings: trip.evenings ?? DEFAULT_EVENINGS, elevation: trip.place.elevation }, trip.days);
  return matchInventory(list, state.inventory, trip.pins || {});
}

// The pick whose swap choices are showing: { line, item }. One at a time.
let swapping = null;
// Lines whose clothes are open to swap, and the trip they belong to.
const opened = new Set();
let shownTrip = null;

export function packedCount(trip) {
  const items = computeList(trip).sections.flatMap((s) => s.items);
  return { done: items.filter((it) => trip.checked?.[it.id]).length, total: items.length };
}

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 9.5 4.25 4.25 0 0 1 17.5 18z"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 6.5 4.25 4.25 0 0 1 17.5 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  snow: '<path d="M7 15a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 6.5 4.25 4.25 0 0 1 17.5 15z"/><path d="M8 19h.01M12 19h.01M16 19h.01M10 22h.01M14 22h.01"/>',
  fog: '<path d="M4 9h16M4 13h16M7 17h10"/>',
  storm: '<path d="M7 15a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 6.5 4.25 4.25 0 0 1 17.5 15z"/><path d="M13 14l-3 4h3l-2 4"/>',
};
const SKY_WORDS = { sun: 'clear', cloud: 'cloudy', rain: 'rain', snow: 'snow', fog: 'fog', storm: 'thunderstorms' };
const icon = (sky) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[sky] || ICONS.cloud}</svg>`;

// Bar colour follows temperature: the one place the interface uses colour.
const TEMP_STOPS = [[-10, [222, 236, 255]], [0, [156, 204, 255]], [8, [98, 218, 224]], [15, [134, 226, 164]], [22, [246, 208, 98]], [28, [250, 160, 88]], [35, [245, 104, 100]]];
function tempColor(c) {
  const t = Math.min(35, Math.max(-10, c));
  const i = Math.max(1, TEMP_STOPS.findIndex(([at]) => t <= at));
  const [a, ca] = TEMP_STOPS[i - 1];
  const [b, cb] = TEMP_STOPS[i];
  const k = (t - a) / (b - a);
  return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * k)).join(' ')})`;
}

// One column per day; each bar spans that day's low to high on a scale shared by the trip.
function rail(days, washDays, unit) {
  const TRACK = 40, GUTTER = 18;
  const hi = Math.max(...days.map((d) => d.tMax));
  const lo = Math.min(...days.map((d) => d.tMin));
  const span = Math.max(hi - lo, 1);
  const anyRain = days.some((d) => d.precipProb >= 20);
  return `<div class="weather"><div class="rail" role="list" aria-label="Weather for each day">${days.map((d, i) => {
    const top = GUTTER + ((hi - d.tMax) / span) * TRACK;
    const height = Math.max(6, ((d.tMax - d.tMin) / span) * TRACK);
    const rain = d.precipProb != null && d.precipProb >= 20 ? `${Math.round(d.precipProb)}%` : '';
    const wetWord = isSnowy(d) ? 'snow' : 'rain';
    const label = `${fmtDate(d.date)}: ${SKY_WORDS[d.sky] || 'cloudy'}, high ${fmtTemp(d.tMax, unit)}, low ${fmtTemp(d.tMin, unit)}${rain ? `, ${rain} chance of ${wetWord}` : ''}, ${d.source === 'forecast' ? 'forecast' : 'typical for the date'}`;
    return `<div class="day ${d.source}" role="listitem" aria-label="${esc(label)}">
      <span class="dow">${esc(fmtDate(d.date, { weekday: 'short' }))} <span class="dom">${esc(fmtDate(d.date, { day: 'numeric' }))}</span></span>
      ${icon(d.sky)}
      <div class="track" style="height:${TRACK + GUTTER * 2}px">
        <span class="t hi" style="top:${top - 18}px">${fmtTemp(d.tMax, unit)}</span>
        <span class="bar" style="top:${top}px;height:${height}px;background:linear-gradient(${tempColor(d.tMax)}, ${tempColor(d.tMin)})"></span>
        <span class="t lo" style="top:${top + height + 2}px">${fmtTemp(d.tMin, unit)}</span>
      </div>
      ${anyRain ? `<span class="wet">${rain ? `${rain} ${wetWord}` : '&nbsp;'}</span>` : ''}
      ${washDays.includes(i + 1) ? '<span class="washtag">Wash</span>' : ''}
    </div>`;
  }).join('')}</div>
  ${days.every((d) => d.source === 'forecast') ? '' : '<p class="key"><span><i class="swatch forecast"></i>Forecast</span><span><i class="swatch typical"></i>Typical for the date, from the last 5 years</span></p>'}</div>`;
}

function gist(s, unit) {
  const parts = [`${bandLabel(s.band)}: ${fmtTemp(s.tMin, unit)} to ${fmtTemp(s.tMax, unit)}${unit}.`];
  parts.push(s.rainy ? `Rain likely on ${plural(s.rainy, 'day')}.` : 'Little rain expected.');
  if (s.snowy) parts.push(`Snow likely on ${plural(s.snowy, 'day')}.`);
  parts.push(s.typicalDays === 0 ? 'Live forecast.'
    : s.forecastDays === 0 ? 'Too far ahead to forecast, so this is the typical weather for these dates.'
      : `Forecast for ${plural(s.forecastDays, 'day')}, typical weather for the other ${s.typicalDays}.`);
  return parts.join(' ');
}

const dot = (id) => {
  const colour = COLOURS.find((c) => c.id === state.inventory.find((x) => x.id === id)?.colour);
  return `<span class="dot${colour ? '' : ' none'}"${colour ? ` style="background:${colour.hex}"` : ''}></span>`;
};

// The other clothes that could go on this line in place of one pick.
function swapPanel(it, pick) {
  const option = (o) => `<li><button type="button" class="option" data-use="${esc(o.id)}">${dot(o.id)}<span>${esc(o.name)}</span>${
    o.usedBy.length ? `<span class="note">moves it from ${esc(o.usedBy.join(' and ').toLowerCase())}</span>` : ''}</button></li>`;
  // Swapping a piece for another of the very same item would change nothing.
  const options = it.options.filter((o) => o.id !== pick.id);
  const fits = options.filter((o) => o.fits);
  const rest = options.filter((o) => !o.fits);
  const group = CATEGORIES.find((c) => c.id === it.slot.category)?.label.toLowerCase() || 'clothes';
  return `<div class="swap-panel" data-line="${esc(it.id)}" data-out="${esc(pick.id)}">
    <p class="swap-title">Swap ${esc(pick.name)} for</p>
    ${options.length ? `<div class="swap-list">
      ${fits.length ? `<ul>${fits.map(option).join('')}</ul>` : ''}
      ${rest.length ? `<p class="why">${fits.length ? 'Or' : 'Nothing else suits this trip, but you can use'} any of your other ${esc(group)}</p><ul>${rest.map(option).join('')}</ul>` : ''}
    </div>` : '<p class="why">You own nothing else that could go here. Add more under My clothes.</p>'}
    <button type="button" class="link" data-swap-close>Keep ${esc(pick.name)}</button>
  </div>`;
}

function line(it, checked) {
  const isOpen = opened.has(it.id);
  const open = isOpen && swapping && swapping.line === it.id ? it.picks?.find((p) => p.id === swapping.item) : null;
  const named = (p) => `${dot(p.id)}<span>${esc(p.name)}${p.count > 1 ? ` ×${p.count}` : ''}</span>`;
  // Your clothes for this line, in brief. Opening it gives each one a Swap button.
  const own = it.picks?.length ? `<div class="picks">
      <button type="button" class="picks-toggle" data-toggle="${esc(it.id)}" aria-expanded="${isOpen}" aria-controls="picks-${esc(it.id)}">
        <span class="brief">${it.picks.map((p) => `<span class="pick">${named(p)}</span>`).join(' ')}</span>
        <span class="own">From your clothes${it.pinned ? ', with your swaps' : ''}</span>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      <div class="picks-open" id="picks-${esc(it.id)}"${isOpen ? '' : ' hidden'}>
        <ul>${it.picks.map((p) => `<li class="pick">${named(p)}
          <button type="button" class="swap" data-swap="${esc(p.id)}" data-line="${esc(it.id)}" aria-expanded="${open?.id === p.id}" aria-label="Swap ${esc(p.name)}">Swap</button></li>`).join('')}</ul>
        ${open ? swapPanel(it, open) : ''}
        ${it.pinned ? `<button type="button" class="link" data-unpin="${esc(it.id)}">Go back to the suggested picks</button>` : ''}
      </div>
    </div>` : '';
  const have = it.qty - (it.short || 0);
  const short = it.short > 0
    ? `<span class="short">You own ${have} that ${have === 1 ? 'suits' : 'suit'}, so you are ${it.short} short. Wash more often or pack something else.</span>` : '';
  return `<li class="line${checked ? ' done' : ''}">
    <label>
      <input type="checkbox" data-item="${esc(it.id)}"${checked ? ' checked' : ''}>
      <span class="qty">${it.qty}</span>
      <span class="what"><span class="name">${esc(it.label)}</span><span class="why">${esc(it.why)}</span>${short}</span>
    </label>
    ${own}
  </li>`;
}

const bagCount = (items, trip) => `${items.filter((it) => trip.checked?.[it.id]).length} of ${items.length} packed`;

const boughtCount = (items, bought) => `${items.filter((it) => isBought(it, bought)).length} of ${items.length} bought`;

// The way down to "Buy before you go", which sits below the packing list. Never claims there is
// nothing to buy: the section itself says what could not be checked.
function buyLink(items, bought) {
  const left = items.filter((it) => !isBought(it, bought)).length;
  return left ? `${plural(left, 'thing')} to buy` : 'Buy before you go';
}

// What to buy before leaving: every line your clothes cannot fill. Says so when that is nothing,
// so the section never looks missing. Left out once the trip has begun.
function shopping(trip, list) {
  const left = timeLeft(trip.start, todayISO());
  const { items, unrecorded, unchecked } = shoppingList(list, state.inventory);
  if (!left || !state.inventory.length) return '';
  // What was left out of the sum, so the section never claims to cover more than it looked at.
  const uncounted = [
    unrecorded.length ? `<p class="hint">Not counted here, because My clothes has none recorded: ${esc(unrecorded.join(', '))}.</p>` : '',
    unchecked.length ? `<p class="hint">Check these yourself, because the app cannot match them to your clothes:</p>
      <ul class="unchecked">${unchecked.map((label) => `<li>${esc(label)}</li>`).join('')}</ul>` : '',
  ].join('');
  if (!items.length) {
    return `<section class="carry shop" aria-labelledby="shop-title">
      <h2 id="shop-title" tabindex="-1">Buy before you go</h2>
      <p class="hint">${left}. ${uncounted ? 'You have enough of everything the app could check against My clothes.' : 'Nothing to buy: what you have in My clothes covers this trip.'}</p>
      ${uncounted}
    </section>`;
  }
  const row = (it) => {
    const done = isBought(it, trip.bought);
    const why = `You own ${it.have || 'none'} that ${it.have === 1 ? 'suits' : 'suit'} and need ${it.need}.${it.hints.length ? ` Look for: ${it.hints.join(', ')}.` : ''}`;
    return `<li class="line${done ? ' done' : ''}">
      <label>
        <input type="checkbox" data-buy="${esc(it.id)}"${done ? ' checked' : ''}>
        <span class="qty">${it.buy}</span>
        <span class="what"><span class="name">${esc(it.label)}</span><span class="why">${esc(why)}</span></span>
      </label>
      <button type="button" class="quiet to-clothes" data-draft="${esc(it.id)}" aria-label="Add to my clothes: ${esc(it.label)}">Add to my clothes</button>
    </li>`;
  };
  return `<section class="carry shop" aria-labelledby="shop-title">
    <div class="carry-head">
      <h2 id="shop-title" tabindex="-1">Buy before you go</h2>
      <div class="tools"><span id="bought-count">${boughtCount(items, trip.bought)}</span>
      <button type="button" class="quiet" id="copy-shopping">Copy list</button></div>
    </div>
    <p class="hint">${left}. These are the clothes you are short of for this trip. Tick what you buy, then add it to My clothes and it joins your packing list.</p>
    <ul>${items.map(row).join('')}</ul>
    ${uncounted}
  </section>`;
}

const wearText = (p) => (p ? `${esc(p.name)}${p.wear > 1 ? ` <span class="again">wear ${p.wear}</span>` : ''}` : '');

function rotationTable(plan, days, unit) {
  const evenings = plan.some((d) => d.evening);
  return `<table class="rota stack">
    <thead><tr><th>Day</th><th>Weather</th><th>Top</th><th>Bottom</th><th>Layers</th>${evenings ? '<th>Evening</th>' : ''}</tr></thead>
    <tbody>${plan.map((d, i) => {
      const day = days[i];
      const layers = [d.layer?.name, d.outer?.name].filter(Boolean).map(esc).join(', ');
      return `<tr${d.wash ? ' class="wash"' : ''}>
        <td data-l="Day"><strong>${esc(fmtDate(d.date))}</strong>${d.wash ? ' <span class="washtag">Wash tonight</span>' : ''}</td>
        <td data-l="Weather">${bandLabel(d.band)}, ${fmtTemp(day.tMin, unit)} to ${fmtTemp(day.tMax, unit)}</td>
        <td data-l="Top">${wearText(d.top)}</td>
        <td data-l="Bottom">${wearText(d.bottom)}</td>
        <td data-l="Layers">${layers}</td>
        ${evenings ? `<td data-l="Evening">${d.evening ? [d.evening.top?.name, d.evening.bottom?.name].filter(Boolean).map(esc).join(', ') : ''}</td>` : ''}
      </tr>`;
    }).join('')}</tbody>
  </table>`;
}

export function renderResults() {
  const root = $('#results');
  const trip = currentTrip();
  if (!trip) {
    root.innerHTML = `<div class="empty">
      <h2>Your packing list appears here</h2>
      <p>Pick a destination and dates. The list is worked out from the weather on those days, what you plan to do, and how often you can wash clothes.</p>
    </div>`;
    return;
  }
  if (shownTrip !== trip.id) { opened.clear(); swapping = null; shownTrip = trip.id; }
  const unit = state.prefs.unit;
  const list = computeList(trip);
  const rotation = planRotation(list, trip.days);
  const items = list.sections.flatMap((s) => s.items);
  const done = items.filter((it) => trip.checked?.[it.id]).length;
  const where = [trip.place.region, trip.place.country].filter(Boolean).join(', ');
  // Two bags: the hand luggage is its own checklist, everything else is the suitcase.
  const hand = list.sections.find((s) => s.id === 'hand');
  const suitcase = list.sections.filter((s) => s.id !== 'hand');
  const shop = shopping(trip, list);

  root.innerHTML = `
    <header class="trip-head">
      <div class="trip-title">
        <h1>${esc(tripTitle(trip))}</h1>
        <div class="trip-actions">
          <button type="button" class="quiet" data-do="edit-trip">Edit trip</button>
          <button type="button" class="quiet" data-do="new-trip">New trip</button>
        </div>
      </div>
      <p class="dates">${esc(fmtDate(trip.start))} to ${esc(fmtDate(trip.end, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}${where ? `, ${esc(where)}` : ''}</p>
      <p class="gist">${esc(gist(list.summary, unit))}</p>
      ${trip.note ? `<p class="trip-note"><span class="why">Your note:</span> ${esc(trip.note)}</p>` : ''}
      ${shop || list.notes.length ? `<p class="jumps">
        ${shop ? `<button type="button" class="link" data-jump="shop-title" id="buy-link">${buyLink(shoppingList(list, state.inventory).items, trip.bought)}</button>` : ''}
        ${list.notes.length ? `<button type="button" class="link" data-jump="notes-title">${plural(list.notes.length, 'travel note')}</button>` : ''}
      </p>` : ''}
    </header>
    ${rail(trip.days, list.washDays, unit)}

    <section class="packing" aria-labelledby="list-title">
      <div class="head-row">
        <h2 id="list-title">Packing list</h2>
        <div class="tools"><span id="packed-count">${done} of ${items.length} packed</span>
        <button type="button" class="quiet" id="copy-list">Copy list</button></div>
      </div>
      ${hand ? `<div class="carry" data-bag>
        <div class="carry-head">
          <h3>Hand luggage</h3>
          <span class="bag-count">${bagCount(hand.items, trip)}</span>
        </div>
        <p class="hint">Keep these with you on the journey, not in the suitcase.</p>
        <ul>${hand.items.map((it) => line(it, trip.checked?.[it.id])).join('')}</ul>
      </div>` : ''}
      <div data-bag>
        <div class="carry-head bag-title">
          <h3>Suitcase</h3>
          <span class="bag-count">${bagCount(suitcase.flatMap((s) => s.items), trip)}</span>
        </div>
        ${state.inventory.length ? '' : '<p class="hint">Add what you own under <a href="#clothes">My clothes</a> and this list will name the actual items, and warn you when you are short.</p>'}
        <details class="explain">
          <summary>How the clothing numbers are worked out</summary>
          <ul>${list.explain.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        </details>
        <div class="groups">${suitcase.map((s) => `
          <div class="group"><h4>${esc(s.label)}</h4><ul>${s.items.map((it) => line(it, trip.checked?.[it.id])).join('')}</ul></div>`).join('')}
        </div>
      </div>
    </section>

    ${shop}

    ${list.notes.length ? `<section aria-labelledby="notes-title">
      <div class="head-row"><h2 id="notes-title" tabindex="-1">Travel notes</h2></div>
      <ul class="notes">${list.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
    </section>` : ''}

    <section aria-labelledby="rota-title">
      <div class="head-row"><h2 id="rota-title">What to wear each day</h2></div>
      <p class="hint">One way to rotate what you pack so nothing is worn past its limit between washes.${rotation.days.some((d) => d.evening) ? ' The evening outfits are spread through the trip: wear them on whichever evenings suit.' : ''} Use activity clothes on the days you need them.</p>
      ${rotationTable(rotation.days, trip.days, unit)}
    </section>`;
}

function listAsText(trip) {
  const list = computeList(trip);
  const out = [`Packing list: ${tripTitle(trip)} (${fmtDate(trip.start)} to ${fmtDate(trip.end)})`];
  for (const s of list.sections) {
    out.push('', s.id === 'hand' ? 'Hand luggage' : `Suitcase: ${s.label}`);
    for (const it of s.items) {
      const own = it.picks?.length ? ` (${it.picks.map((p) => (p.count > 1 ? `${p.name} x${p.count}` : p.name)).join(', ')})` : '';
      out.push(`[${trip.checked?.[it.id] ? 'x' : ' '}] ${it.qty} x ${it.label}${own}`);
    }
  }
  return out.join('\n');
}

function shoppingAsText(trip) {
  const { items } = shoppingList(computeList(trip), state.inventory);
  return [`Buy before ${fmtDate(trip.start)}: ${tripTitle(trip)}`, '', ...items.map((it) =>
    `[${isBought(it, trip.bought) ? 'x' : ' '}] ${it.buy} x ${it.label}${it.hints.length ? ` (${it.hints.join(', ')})` : ''}`)].join('\n');
}

export function initResults() {
  const root = $('#results');
  root.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-buy]');
    const trip = currentTrip();
    if (!box || !trip) return;
    const { items } = shoppingList(computeList(trip), state.inventory);
    const bought = { ...trip.bought };
    if (box.checked) bought[box.dataset.buy] = items.find((it) => it.id === box.dataset.buy)?.buy || 0;
    else delete bought[box.dataset.buy];
    // Update in place so the checkbox keeps keyboard focus.
    upsertTrip({ ...trip, bought }, { silent: true });
    box.closest('.line').classList.toggle('done', box.checked);
    $('#bought-count').textContent = boughtCount(items, bought);
    $('#buy-link').textContent = buyLink(items, bought);
  });
  root.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const title = $(`#${jump.dataset.jump}`);
      title.scrollIntoView();
      title.focus({ preventScroll: true });
    }
    // Opened in place, so nothing else on the page moves or loses focus.
    const toggle = e.target.closest('[data-toggle]');
    if (!toggle) return;
    const id = toggle.dataset.toggle;
    const show = !opened.has(id);
    if (show) opened.add(id);
    else opened.delete(id);
    const panel = toggle.nextElementSibling;
    toggle.setAttribute('aria-expanded', String(show));
    panel.hidden = !show;
    if (!show && swapping?.line === id) {
      swapping = null;
      $('.swap-panel', panel)?.remove();
      $('[data-swap][aria-expanded="true"]', panel)?.setAttribute('aria-expanded', 'false');
    }
  });
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-draft]');
    const trip = currentTrip();
    if (!btn || !trip) return;
    const item = shoppingList(computeList(trip), state.inventory).items.find((it) => it.id === btn.dataset.draft);
    if (item) draftItem(item.draft);
  });
  root.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-item]');
    const trip = currentTrip();
    if (!box || !trip) return;
    const checked = { ...trip.checked, [box.dataset.item]: box.checked };
    // Update in place so the checkbox keeps keyboard focus.
    upsertTrip({ ...trip, checked }, { silent: true });
    box.closest('.line').classList.toggle('done', box.checked);
    const total = root.querySelectorAll('input[data-item]').length;
    $('#packed-count').textContent = `${root.querySelectorAll('input[data-item]:checked').length} of ${total} packed`;
    const bag = box.closest('[data-bag]');
    if (bag) bag.querySelector('.bag-count').textContent = `${bag.querySelectorAll('input[data-item]:checked').length} of ${bag.querySelectorAll('input[data-item]').length} packed`;
    document.dispatchEvent(new CustomEvent('packed-changed'));
  });
  root.addEventListener('click', (e) => {
    const trip = currentTrip();
    if (!trip) return;
    const swap = e.target.closest('[data-swap]');
    const use = e.target.closest('[data-use]');
    const unpin = e.target.closest('[data-unpin]');
    const close = e.target.closest('[data-swap-close]');
    if (!swap && !use && !unpin && !close) return;
    // After the list is redrawn, put keyboard focus back where the person was working.
    let focus = null;
    if (swap) {
      const same = swapping && swapping.line === swap.dataset.line && swapping.item === swap.dataset.swap;
      swapping = same ? null : { line: swap.dataset.line, item: swap.dataset.swap };
      focus = same ? { line: swap.dataset.line, item: swap.dataset.swap } : { panel: true };
      renderResults();
    } else if (close) {
      focus = swapping;
      swapping = null;
      renderResults();
    } else if (use) {
      const panel = use.closest('.swap-panel');
      const row = computeList(trip).sections.flatMap((s) => s.items).find((it) => it.id === panel.dataset.line);
      if (!row) return;
      // The whole line as it stands, with that one piece exchanged.
      const units = row.picks.flatMap((p) => Array(p.count).fill(p.id));
      units[units.indexOf(panel.dataset.out)] = use.dataset.use;
      focus = { line: row.id, item: use.dataset.use };
      swapping = null;
      upsertTrip({ ...trip, pins: { ...trip.pins, [row.id]: units } });
      toast(`Swapped in ${use.querySelector('span:not(.dot)').textContent}.`);
    } else {
      const pins = { ...trip.pins };
      delete pins[unpin.dataset.unpin];
      focus = { line: unpin.dataset.unpin };
      swapping = null;
      upsertTrip({ ...trip, pins });
    }
    const target = focus?.panel ? root.querySelector('.swap-panel button')
      : focus?.item ? root.querySelector(`[data-swap="${CSS.escape(focus.item)}"][data-line="${CSS.escape(focus.line)}"]`)
        : focus ? root.querySelector(`input[data-item="${CSS.escape(focus.line)}"]`) : null;
    target?.focus({ preventScroll: true });
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !swapping) return;
    const was = swapping;
    swapping = null;
    renderResults();
    root.querySelector(`[data-swap="${CSS.escape(was.item)}"][data-line="${CSS.escape(was.line)}"]`)?.focus({ preventScroll: true });
  });
  root.addEventListener('click', async (e) => {
    const shop = e.target.closest('#copy-shopping');
    if (!shop && !e.target.closest('#copy-list')) return;
    const trip = currentTrip();
    if (!trip) return;
    try {
      await navigator.clipboard.writeText(shop ? shoppingAsText(trip) : listAsText(trip));
      toast('Copied list.');
    } catch {
      toast('Copying is blocked in this browser. Select the list and copy it by hand.');
    }
  });
}
