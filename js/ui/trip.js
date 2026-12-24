// The trip form and the saved-trips screen.

import { TRIP_TYPES, ACTIVITIES, LAUNDRY_MODES, REWEAR, PACK_STYLES, EVENINGS, DEFAULT_EVENINGS, tripKinds } from '../catalog.js';
import { eveningDays } from '../rules.js';
import { readTripText, describeFound } from '../describe.js';
import { searchPlaces, fetchTripWeather, todayISO, daysBetween } from '../weather.js';
import { state, currentTrip, upsertTrip, setTrips, notify, onReload } from '../state.js';
import { uid } from '../store.js';
import { $, $$, esc, plural, fmtDate, tripTitle, placeLine, toast } from './dom.js';
import { packedCount } from './results.js';

const MAX_DAYS = 45;
let picked = null;
let matches = [];
let searchSeq = 0;
let searchTimer;
let noteTimer;
// Once a trip has its list the form folds away, so the list comes first. Edit trip brings it back.
let editing = false;
// The rebuild waiting for its weather, if any. `closed` means the form was put away meanwhile.
let building = null;
// What the description box last ticked, so editing the words only changes what the words set.
let seen = { types: [], activities: {} };
// The form as last filled in or saved, to tell whether it holds anything that is not saved yet.
let settled = '';

const chip = (name, type, value, label) =>
  `<label class="chip"><input type="${type}" name="${name}" value="${value}"><span>${esc(label)}</span></label>`;

export function initTripForm() {
  $('#type-chips').innerHTML = TRIP_TYPES.map((t) => chip('type', 'checkbox', t.id, t.label)).join('');
  $('#laundry-chips').innerHTML = LAUNDRY_MODES.map((m) => chip('laundry', 'radio', m.id, m.label)).join('');
  $('#style-chips').innerHTML = PACK_STYLES.map((s) => chip('style', 'radio', s.id, s.label)).join('');
  $('#evening-chips').innerHTML = EVENINGS.map((e) => chip('evenings', 'radio', e.id, e.label)).join('');
  $('#rewear').innerHTML = REWEAR.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join('');
  $('#activity-rows').innerHTML = ACTIVITIES.map((a) => `
    <li>
      <label class="check"><input type="checkbox" data-act="${a.id}"> ${esc(a.label)}</label>
      <label class="count" hidden><input type="number" min="1" max="${MAX_DAYS}" value="1" inputmode="numeric" data-count="${a.id}" aria-label="${esc(a.label)}: number of ${a.unit}"> ${a.unit}</label>
    </li>`).join('');

  fillForm(currentTrip());
  onReload(refillForm);

  const input = $('#place-input');
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = input.value.trim();
    if (q.length < 2) return showMatches(null);
    searchTimer = setTimeout(() => runSearch(q), 300);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (matches.length) setPicked(matches[0]); }
  });
  $('#place-matches').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-i]');
    if (btn) setPicked(matches[Number(btn.dataset.i)]);
  });
  $('#place-change').addEventListener('click', () => { setPicked(null); input.focus(); });

  // Typing a description ticks the kinds and activities it mentions, and updates the list after a pause.
  $('#trip-note').addEventListener('input', () => {
    applyNote();
    syncForm();
    clearTimeout(noteTimer);
    noteTimer = setTimeout(onChange, 400);
  });

  const form = $('#trip-form');
  form.addEventListener('change', onChange);
  form.addEventListener('submit', onSubmit);
  $('#new-trip').addEventListener('click', startNew);
  $('#close-form').addEventListener('click', closeForm);
  $('#results').addEventListener('click', (e) => {
    if (e.target.closest('[data-do="new-trip"]')) return startNew();
    if (!e.target.closest('[data-do="edit-trip"]')) return;
    editing = true;
    fillForm(currentTrip());
    renderForm();
    window.scrollTo(0, 0);
    $('#form-title').focus({ preventScroll: true });
  });

  $('#trips-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-id]');
    if (!btn) return;
    const trip = state.trips.find((t) => t.id === btn.dataset.id);
    if (!trip) return;
    if (btn.dataset.do === 'open') {
      state.currentId = trip.id;
      cancelBuild();
      editing = false;
      fillForm(trip);
      location.hash = '#plan';
      notify();
      window.scrollTo(0, 0);
    } else {
      const before = state.trips;
      setTrips(before.filter((t) => t.id !== trip.id));
      toast(`Deleted "${tripTitle(trip)}".`, () => setTrips(before));
    }
  });
}

function startNew() {
  state.currentId = null;
  cancelBuild();
  editing = false;
  fillForm(null);
  notify();
  window.scrollTo(0, 0);
  $('#place-input').focus({ preventScroll: true });
}

function closeForm() {
  clearTimeout(noteTimer);
  onChange(); // a description typed a moment ago may not be saved yet
  // Leaving without a new place or dates stops their rebuild; one for this same trip can finish quietly.
  if (building && isFor(currentTrip(), building)) building.closed = true;
  else cancelBuild();
  fold();
}

function cancelBuild() {
  if (!building) return;
  building = null;
  $('#build').disabled = false;
  $('#build').textContent = buildLabel();
}

// Folds the form away, with the keyboard left on the button that brings it back.
function fold() {
  editing = false;
  fillForm(currentTrip());
  renderForm();
  if ($('#view-plan').hidden) return; // another screen is showing: leave it where it is
  window.scrollTo(0, 0);
  $('[data-do="edit-trip"]')?.focus({ preventScroll: true });
}

const buildLabel = () => (currentTrip() ? 'Rebuild packing list' : 'Build packing list');

export function renderForm() {
  const trip = currentTrip();
  if (!trip) editing = false;
  const folded = Boolean(trip) && !editing;
  $('#trip-form').hidden = folded;
  $('#view-plan').classList.toggle('folded', folded);
  $('#form-title').textContent = trip ? 'Edit trip' : 'Where are you going?';
  if (!$('#build').disabled) $('#build').textContent = buildLabel();
  $('#new-trip').hidden = !trip;
  renderClose();
}

// A new place or new dates need new weather, so they are not saved until the list is rebuilt.
function renderClose() {
  const trip = currentTrip();
  $('#close-form').hidden = !trip;
  $('#close-form').textContent = !trip || sameWeather(trip) ? 'Done' : 'Discard changes';
}

async function runSearch(q) {
  const seq = ++searchSeq;
  try {
    const found = await searchPlaces(q);
    if (seq !== searchSeq) return; // a newer search has started
    matches = found;
    showMatches(found.length ? found : 'No place found with that name. Check the spelling or try a nearby city.');
  } catch (err) {
    if (seq === searchSeq) showMatches(err.message);
  }
}

function showMatches(result) {
  const list = $('#place-matches');
  if (!result) { list.hidden = true; list.innerHTML = ''; matches = []; return; }
  list.hidden = false;
  list.innerHTML = typeof result === 'string'
    ? `<li class="none">${esc(result)}</li>`
    : result.map((p, i) => `<li><button type="button" data-i="${i}"><strong>${esc(p.name)}</strong> <span>${esc([p.region, p.country].filter(Boolean).join(', '))}</span></button></li>`).join('');
}

function setPicked(place) {
  picked = place;
  searchSeq++;
  showMatches(null);
  $('#place-input').hidden = Boolean(place);
  $('#place-help').hidden = Boolean(place);
  $('#place-picked').hidden = !place;
  $('#place-name').textContent = place ? placeLine(place) : '';
  if (!place) $('#place-input').value = '';
  renderClose();
}

// Ticks or unticks only what changed in the description since it was last read:
// anything ticked by hand stays as it is.
function applyNote() {
  const found = readTripText($('#trip-note').value);
  for (const box of $$('input[name="type"]')) {
    const now = found.types.includes(box.value);
    if (seen.types.includes(box.value) !== now) box.checked = now;
  }
  for (const box of $$('[data-act]')) {
    const id = box.dataset.act;
    const now = found.activities[id] || 0;
    if ((seen.activities[id] || 0) === now) continue;
    box.checked = now > 0;
    if (now) $(`[data-count="${id}"]`).value = now;
  }
  seen = found;
  showFound();
}

function showFound() {
  const el = $('#note-found');
  const labels = describeFound(seen);
  el.hidden = !$('#trip-note').value.trim();
  el.textContent = labels.length
    ? `Picked up: ${labels.join(', ')}.`
    : 'No words the app knows yet. Tick what applies below; your words are kept as a note on the list.';
}

function tripDays() {
  const start = $('#start').value;
  const end = $('#end').value;
  return start && end ? daysBetween(start, end) + 1 : null;
}

function syncForm() {
  const today = todayISO();
  $('#start').min = today;
  $('#end').min = $('#start').value || today;
  const n = tripDays();
  $('#length-help').textContent = n == null ? '' : n < 1 ? 'The return date is before the leave date.' : plural(n, 'day');
  for (const box of $$('[data-act]')) box.closest('li').querySelector('.count').hidden = !box.checked;
  const mode = $('input[name="laundry"]:checked')?.value || 'none';
  $('#every-row').hidden = mode === 'none';
  $('#style-help').textContent = PACK_STYLES.find((s) => s.id === $('input[name="style"]:checked')?.value)?.help || '';
  $('#evening-help').textContent = eveningHelp(n);
  renderClose();
}

// Says what the evening choice means for this trip, in its own numbers once the dates are known.
function eveningHelp(n) {
  const { evenings, activities } = readForm();
  const outfit = 'a shirt or smart polo, chinos and smart shoes';
  if (!(n >= 1)) return evenings === 'none' && !activities.nightlife ? 'One outfit a day, with nothing extra for evenings.' : `A second outfit for the evenings you change: ${outfit}.`;
  const count = eveningDays({ evenings, activities }, n).length;
  if (!count) return 'One outfit a day, with nothing extra for evenings.';
  const floor = evenings === 'none' ? ' (your nights out)' : '';
  return `A second outfit for ${count === n ? 'every evening' : `${count} of your ${plural(n, 'evening')}`}${floor}: ${outfit}.`;
}

function readForm() {
  const n = tripDays() || MAX_DAYS;
  const activities = {};
  for (const box of $$('[data-act]')) {
    if (!box.checked) continue;
    const raw = parseInt($(`[data-count="${box.dataset.act}"]`).value, 10);
    activities[box.dataset.act] = Math.min(n, Math.max(1, raw || 1));
  }
  return {
    types: $$('input[name="type"]:checked').map((b) => b.value),
    note: $('#trip-note').value.trim().slice(0, 300),
    international: $('#international').checked,
    activities,
    laundry: {
      mode: $('input[name="laundry"]:checked')?.value || 'none',
      every: Math.min(14, Math.max(1, parseInt($('#every').value, 10) || 3)),
    },
    rewear: $('#rewear').value,
    style: $('input[name="style"]:checked')?.value || 'balanced',
    evenings: $('input[name="evenings"]:checked')?.value || DEFAULT_EVENINGS,
  };
}

export function fillForm(trip) {
  setPicked(trip ? trip.place : null);
  $('#start').value = trip?.start || '';
  $('#end').value = trip?.end || '';
  const kinds = tripKinds(trip);
  for (const box of $$('input[name="type"]')) box.checked = kinds.includes(box.value);
  $('#trip-note').value = trip?.note || '';
  seen = readTripText(trip?.note);
  showFound();
  $('#international').checked = Boolean(trip?.international);
  for (const box of $$('[data-act]')) {
    const count = trip?.activities?.[box.dataset.act];
    box.checked = Boolean(count);
    $(`[data-count="${box.dataset.act}"]`).value = count || 1;
  }
  $(`input[name="laundry"][value="${trip?.laundry?.mode || 'none'}"]`).checked = true;
  $('#every').value = trip?.laundry?.every || 3;
  $('#rewear').value = trip?.rewear || 'normal';
  const style = PACK_STYLES.some((s) => s.id === trip?.style) ? trip.style : 'balanced';
  $(`input[name="style"][value="${style}"]`).checked = true;
  const evenings = EVENINGS.some((e) => e.id === trip?.evenings) ? trip.evenings : DEFAULT_EVENINGS;
  $(`input[name="evenings"][value="${evenings}"]`).checked = true;
  showError('');
  syncForm();
  settled = formNow();
}

const formNow = () => JSON.stringify([picked?.id, $('#start').value, $('#end').value, readForm()]);

// The trip has changed on another device or tab. An open form saves every field at once, so the old
// ones would undo that. A form with something unsaved in it is left alone.
function refillForm() {
  if (currentTrip() && formNow() === settled) fillForm(currentTrip());
}

function showError(message) {
  const el = $('#form-error');
  el.textContent = message;
  el.hidden = !message;
}

function validate() {
  if (!picked) return 'Pick a destination from the list first.';
  const start = $('#start').value;
  const end = $('#end').value;
  if (!start || !end) return 'Choose the dates you leave and return.';
  if (end < start) return 'The return date is before the leave date.';
  if (start < todayISO()) return 'The leave date is in the past. Choose today or later.';
  const n = tripDays();
  if (n > MAX_DAYS) return `Trips can be up to ${MAX_DAYS} days long. This one is ${n}.`;
  return '';
}

const isFor = (trip, { place, start, end }) => trip && place && trip.place.id === place.id && trip.start === start && trip.end === end;
const sameWeather = (trip) => isFor(trip, { place: picked, start: $('#start').value, end: $('#end').value });

// Changing activities, laundry and so on updates the list at once: no new weather is needed.
function onChange() {
  syncForm();
  const trip = currentTrip();
  if (!sameWeather(trip)) return;
  upsertTrip({ ...trip, ...readForm() });
  settled = formNow();
}

async function onSubmit(e) {
  e.preventDefault();
  const problem = validate();
  showError(problem);
  if (problem) return;

  const btn = $('#build');
  btn.disabled = true;
  btn.textContent = 'Checking the weather…';
  // The place and dates as they were when the button was pressed: the form can change while the weather loads.
  const run = { place: picked, start: $('#start').value, end: $('#end').value, closed: false };
  building = run;
  const { place, start, end } = run;
  const id = currentTrip()?.id;
  try {
    const days = await fetchTripWeather(place, start, end);
    const existing = currentTrip();
    // Cancelled, or the trip was deleted while waiting.
    if (building !== run || existing?.id !== id) return;
    const trip = {
      ...(run.closed ? existing : readForm()),
      id: id || uid(),
      createdAt: existing?.createdAt || Date.now(),
      place,
      start,
      end,
      days,
      checked: isFor(existing, run) ? existing.checked : {},
      pins: existing?.pins || {},
      bought: existing?.bought || {},
    };
    state.currentId = trip.id;
    if (run.closed) {
      keepFocus(() => upsertTrip(trip));
    } else {
      upsertTrip(trip);
      fold();
    }
  } catch (err) {
    if (building !== run) return;
    const message = err.message || 'Something went wrong building the list. Try again.';
    if (run.closed) toast(message);
    else showError(message);
  } finally {
    if (building === run) cancelBuild(); // finished: free the button
  }
}

// Redrawing the list replaces whatever had the keyboard, so hand it to the same control again.
function keepFocus(redraw) {
  const el = document.activeElement;
  const inList = el?.closest('#results');
  const same = inList && [...el.attributes].filter((a) => a.name === 'id' || a.name.startsWith('data-'))
    .map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  redraw();
  if (same) $(`#results ${same}`)?.focus({ preventScroll: true });
}

export function renderTrips() {
  const root = $('#trips-list');
  if (!state.trips.length) {
    root.innerHTML = '<p class="empty">No saved trips yet. Build a packing list and it is kept here automatically. <a href="#plan">Plan a trip</a></p>';
    return;
  }
  root.innerHTML = `<ul class="rows">${state.trips.map((t) => {
    const { done, total } = packedCount(t);
    return `<li>
      <div class="what"><span class="name">${esc(tripTitle(t))}</span>
      <span class="why">${esc(fmtDate(t.start))} to ${esc(fmtDate(t.end, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}. ${done} of ${total} packed.</span></div>
      <button type="button" class="quiet" data-do="open" data-id="${esc(t.id)}">Open</button>
      <button type="button" class="quiet" data-do="delete" data-id="${esc(t.id)}">Delete</button>
    </li>`;
  }).join('')}</ul>`;
}
