// The "What to buy" screen: what to get next, what you own that comes closest, and where to look for it.

import { COLOURS } from '../catalog.js';
import { nextBuys } from '../nextbuy.js';
import { shopLinks, briefForClaude, siteFrom, COUNTRIES, FITS, DEFAULT_SHOPPING } from '../shops.js';
import { todayISO } from '../weather.js';
import { state, setShopping } from '../state.js';
import { draftItem } from './inventory.js';
import { $, $$, esc, plural, fmtDate, toast } from './dom.js';

const shopping = () => ({ ...DEFAULT_SHOPPING, ...state.prefs.shopping });
const current = () => nextBuys({ inventory: state.inventory, trips: state.trips, today: todayISO(), skip: shopping().skip });

const colourOf = (id) => COLOURS.find((c) => c.id === id);
const fold = (colour) => `<i class="fold${colour ? '' : ' none'}"${colour ? ` style="background:${colour.hex}"` : ''}></i>`;
const joined = (words, last) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} ${last} ${words[words.length - 1]}` : words[0] || '');
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function reason(it) {
  if (!it.trips.length) return `${sentence(it.why)}. ${it.have ? `You have ${it.have}, and ${it.need} would do.` : 'You have none that would do.'}`;
  const first = `${it.trips.length > 1 ? 'The first trip leaves' : 'You leave'} ${fmtDate(it.by)}.`;
  return `For ${joined(it.trips, 'and')}. You have ${it.have || 'none'} to take and need ${it.need}. ${first}`;
}

function colours({ colours: c }) {
  if (!c?.pick.length) return '';
  const most = c.most ? ` You already have ${c.most.count} in ${colourOf(c.most.colour).label.toLowerCase()}.` : '';
  return `<p class="pick-colours">${c.pick.map((id) => fold(colourOf(id))).join('')}<span>${sentence(joined(c.pick.map((id) => colourOf(id).label.toLowerCase()), 'or'))} would add something new.${most}</span></p>`;
}

function closest(it) {
  if (!it.closest.length) return '';
  const row = (c) => {
    const why = c.reason || (it.have ? '' : 'already packed for something else');
    return `<li>${fold(colourOf(state.inventory.find((x) => x.id === c.id)?.colour))}<span><span class="name">${esc(c.name)}${c.qty > 1 ? ` ×${c.qty}` : ''}</span>${why ? `<span class="why">${esc(sentence(why))}</span>` : ''}</span></li>`;
  };
  return `<div class="closest"><h4>Closest you own</h4><ul>${it.closest.map(row).join('')}</ul></div>`;
}

const link = (l) => `<a class="shop-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.name)}</a>`;

function entry(it) {
  const { offers, shops } = shopLinks(it, shopping());
  return `<li class="buy">
    <div class="buy-main">
      <h3><span class="qty">${it.buy}</span> ${esc(it.label)}</h3>
      <p class="why">${esc(reason(it))}${it.hints.length ? ` Look for: ${esc(it.hints.join(', '))}.` : ''}</p>
      ${colours(it)}
    </div>
    ${closest(it)}
    <div class="buy-links">
      ${offers.map(link).join('')}
      ${shops.length ? `<details><summary>Search ${plural(shops.length, 'shop')}</summary><div>${shops.map(link).join('')}</div></details>` : ''}
    </div>
    <div class="buy-actions">
      <button type="button" class="link" data-got="${esc(it.key)}" aria-label="Add to my clothes: ${esc(it.label)}">Add to my clothes</button>
      ${it.trips.length ? '' : `<button type="button" class="link" data-skip="${esc(it.key)}" aria-label="Not for me: ${esc(it.label)}">Not for me</button>`}
    </div>
  </li>`;
}

const group = (id, title, items) => (items.length ? `<section class="buy-group" aria-labelledby="${id}"><h2 id="${id}">${title}</h2><ul>${items.map(entry).join('')}</ul></section>` : '');

export function renderBuy() {
  if ($('#view-buy').hidden) return; // worked out afresh each time the screen is opened
  const root = $('#buy-list');
  const { items, plenty, unrecorded, skipped } = current();
  $('#buy-count').textContent = items.length ? plural(items.reduce((sum, it) => sum + it.buy, 0), 'piece') : '';
  $('#copy-brief').hidden = !items.length;
  if (!state.inventory.length) {
    root.innerHTML = `<div class="empty"><h2>Add your clothes first</h2>
      <p>This list compares what you own with your trips and a wardrobe that copes with most weather. Start under <a href="#clothes">My clothes</a>.</p></div>`;
    return;
  }
  root.innerHTML = `
    ${items.length ? '' : '<div class="empty"><h2>Nothing to buy</h2><p>Your clothes cover your upcoming trips and the basics the app can check.</p></div>'}
    ${group('buy-trips', 'For your trips', items.filter((it) => it.trips.length))}
    ${group('buy-gaps', 'Gaps in your wardrobe', items.filter((it) => !it.trips.length))}
    <div class="buy-notes">
      ${plenty.length ? `<p><strong>No need for more:</strong> ${plenty.map((p) => `${esc(p.label.toLowerCase().replace('t-shirt', 'T-shirt'))} (you have ${p.count})`).join(', ')}.</p>` : ''}
      ${unrecorded.length ? `<p><strong>Not checked,</strong> because My clothes has none recorded: ${esc(unrecorded.join(', '))}.</p>` : ''}
      ${skipped ? `<p>${skipped === 1 ? '1 suggestion is' : `${skipped} suggestions are`} hidden. <button type="button" class="link" data-unskip>Show again</button></p>` : ''}
    </div>`;
}

function renderSites() {
  $('#shop-sites').innerHTML = shopping().custom.map((site) => `<li><span>${esc(site)}</span><button type="button" class="link" data-site="${esc(site)}" aria-label="Remove ${esc(site)}">Remove</button></li>`).join('');
}

function addSite() {
  const input = $('#shop-site');
  const site = siteFrom(input.value);
  const error = $('#shop-error');
  error.hidden = Boolean(site);
  error.textContent = site ? '' : 'Type the shop\'s web address, such as rohan.co.uk.';
  input.focus();
  if (!site) return;
  const { custom } = shopping();
  if (!custom.includes(site)) setShopping({ custom: [...custom, site] });
  input.value = '';
  renderSites();
}

function openShops() {
  const s = shopping();
  for (const b of $$('input[name="shop-country"]')) b.checked = s.countries.includes(b.value);
  for (const b of $$('input[name="shop-fit"]')) b.checked = b.value === s.fit;
  $('#shop-notes').value = s.notes;
  $('#shop-site').value = '';
  $('#shop-error').hidden = true;
  renderSites();
  $('#shops-dialog').showModal();
  $('#shops-title').focus();
}

export function initBuy() {
  const chip = (type, name, x) => `<label class="chip"><input type="${type}" name="${name}" value="${x.id}"><span>${esc(x.label)}</span></label>`;
  $('#shop-countries').innerHTML = COUNTRIES.map((c) => chip('checkbox', 'shop-country', c)).join('');
  $('#shop-fits').innerHTML = FITS.map((f) => chip('radio', 'shop-fit', f)).join('');

  $('#open-shops').addEventListener('click', openShops);
  $('#shops-close').addEventListener('click', () => $('#shops-dialog').close());
  // Every change is kept at once; Done only closes.
  $('#shops-form').addEventListener('change', (e) => {
    if (e.target.name === 'shop-country') setShopping({ countries: $$('input[name="shop-country"]:checked').map((b) => b.value) });
    if (e.target.name === 'shop-fit') setShopping({ fit: e.target.value });
  });
  $('#shop-notes').addEventListener('input', (e) => setShopping({ notes: e.target.value.trim() }));
  $('#shops-form').addEventListener('submit', (e) => { e.preventDefault(); addSite(); });
  $('#shop-sites').addEventListener('click', (e) => {
    const site = e.target.closest('[data-site]')?.dataset.site;
    if (!site) return;
    setShopping({ custom: shopping().custom.filter((s) => s !== site) });
    renderSites();
    $('#shop-site').focus();
  });

  $('#copy-brief').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(briefForClaude(current(), shopping()));
      toast('Copied. Paste it into Claude to search for offers.');
    } catch {
      toast('Copying is blocked in this browser.');
    }
  });

  $('#buy-list').addEventListener('click', (e) => {
    const got = e.target.closest('[data-got]')?.dataset.got;
    const skip = e.target.closest('[data-skip]')?.dataset.skip;
    if (got) {
      const item = current().items.find((it) => it.key === got);
      if (item) draftItem(item.draft);
    } else if (skip) {
      const before = shopping().skip;
      setShopping({ skip: [...before, skip] });
      toast('Hidden from this list.', () => setShopping({ skip: before }));
      $('#buy-title').focus({ preventScroll: true });
    } else if (e.target.closest('[data-unskip]')) {
      setShopping({ skip: [] });
      $('#buy-title').focus({ preventScroll: true });
    }
  });
}
