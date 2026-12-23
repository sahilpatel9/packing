// Small shared helpers for the screens.

import { daysBetween } from '../weather.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Anything typed by you or returned by the weather service goes through this before joining HTML.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function fmtTemp(celsius, unit) {
  return `${Math.round(unit === 'F' ? (celsius * 9) / 5 + 32 : celsius)}°`;
}

export function fmtDate(iso, options = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)).replace(/,/g, '');
}

export const tripLength = (trip) => daysBetween(trip.start, trip.end) + 1;
export const tripTitle = (trip) => `${plural(tripLength(trip), 'day')} in ${trip.place.name}`;
export const placeLine = (p) => [p.name, p.region, p.country].filter((s, i, a) => s && a.indexOf(s) === i).join(', ');

let toastTimer;
export function toast(message, undo) {
  const el = $('#toast');
  // While a dialog is open everything outside it is out of reach, so the message goes inside.
  ($('dialog[open]') || document.body).append(el);
  el.textContent = message;
  if (undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => { undo(); el.hidden = true; });
    el.append(' ', btn);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 8000 : 4000);
}
