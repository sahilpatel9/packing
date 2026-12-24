// The "What to buy" screen: what to get next, what you own that comes closest, and where to look for it.

import { COLOURS } from '../catalog.js';
import { readClothes } from '../importer.js';
import { nextBuys } from '../nextbuy.js';
import { shopLinks, searchLinks, savingsLink, briefForClaude, siteFrom, usualShops, leaveOut, COUNTRIES, FITS, DEFAULT_SHOPPING } from '../shops.js';
import { SIZES, LONGEST, cleanSizes, readSizesLink } from '../sizes.js';
import { PRICED, cleanPrices, priceWords, readPricesLink } from '../prices.js';
import { readIdeasLink, keepIdeas, ideasToShow, outOfRange, ideasNow, refreshIdeas, passedAfterShowing, besideYours, shopOf } from '../ideas.js';
import { readSearch, findPicks } from '../find.js';
import { searchLive, bestPicks, hiddenIn, pricesFor, askedOf } from '../live.js';
import { todayISO } from '../weather.js';
import { state, setShopping } from '../state.js';
import { draftItem } from './inventory.js';
import { $, $$, esc, plural, fmtDate, toast } from './dom.js';

const shopping = () => ({ ...DEFAULT_SHOPPING, ...state.prefs.shopping });
const current = () => nextBuys({ inventory: state.inventory, trips: state.trips, today: todayISO(), skip: shopping().skip });

const usual = () => usualShops(state.inventory);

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
  const { offers, shops } = shopLinks(it, shopping(), usual());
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

const pounds = (n) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;

function beside(it) {
  const own = state.inventory.length && besideYours(it, state.inventory);
  if (!own) return '';
  const colour = colourOf(it.colour)?.label.toLowerCase();
  const text = !own.count ? 'You own nothing of this kind.'
    : own.same.length ? `You own ${own.count} of this kind. Same colour: ${joined(own.same, 'and')}.`
      : `You own ${own.count} of this kind${colour ? `, none ${colour}` : ''}.`;
  return `<p class="beside">${colour ? fold(colourOf(it.colour)) : ''}<span>${esc(text)}</span></p>`;
}

function idea(it) {
  const site = shopOf(it);
  const page = `href="${esc(it.url)}" target="_blank" rel="noopener noreferrer"`;
  return `<li class="idea">
    ${it.photo ? `<a class="idea-photo" ${page} tabindex="-1" aria-hidden="true"><img src="${esc(it.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>` : ''}
    <h4><a ${page}>${esc(it.name)}</a></h4>
    <p class="idea-price"><strong>${pounds(it.now)}</strong>${it.was ? ` <span>was ${pounds(it.was)}</span> <em>${Math.round(100 * (1 - it.now / it.was))}% off</em>` : ''}</p>
    ${it.why ? `<p>${esc(it.why)}</p>` : ''}
    ${beside(it)}
    <p class="idea-shop">${esc([it.shop || site, it.stock, it.saving].filter(Boolean).join('. '))}.</p>
    <div class="buy-actions">
      <a class="link" href="${esc(savingsLink(site))}" target="_blank" rel="noopener noreferrer" aria-label="Check cashback and codes for ${esc(site)}">Check cashback and codes</a>
      <button type="button" class="link" data-bought="${esc(it.url)}" aria-label="Add to my clothes: ${esc(it.name)}">Add to my clothes</button>
      <button type="button" class="link" data-pass="${esc(it.url)}" aria-label="Not for me: ${esc(it.name)}">Not for me</button>
    </div>
  </li>`;
}

// Six picks at a time, in one group for each day the prices were checked, newest first.
function different() {
  const all = ideasToShow(shopping(), state.inventory);
  const outside = outOfRange(shopping(), state.inventory);
  const ranges = outside ? `<p class="help">${plural(outside, 'pick')} ${outside === 1 ? 'is' : 'are'} outside your price ranges. <button type="button" class="link" data-prices>Change price ranges</button></p>` : '';
  if (!all.length) return outside ? `<section class="buy-group ideas" aria-labelledby="buy-ideas"><h2 id="buy-ideas" tabindex="-1">Something different</h2>${ranges}</section>` : '';
  const { now, left } = ideasNow(all);
  const ideas = all.filter((it) => now.includes(it)); // back in date order
  const more = all.length > ideas.length;
  const refresh = (place) => (more ? `<button type="button" class="secondary ${place}" data-refresh aria-describedby="ideas-rest">Refresh</button>` : '');
  const rest = !more ? 'That is every pick so far. More arrive when Claude next searches.'
    : left ? `Refresh shows others: ${left} more to see.` : 'You have seen them all, so Refresh goes round again.';
  const days = [...new Set(ideas.map((it) => it.checked))];
  return `<section class="buy-group ideas" aria-labelledby="buy-ideas"><div class="ideas-head"><h2 id="buy-ideas" tabindex="-1">Something different</h2>${refresh('at-top')}</div>
    <p class="help">Pieces on sale that are unlike what you own. Stock and prices change, so check the shop's page. <span id="ideas-rest">${rest}</span></p>
    ${days.map((day, i) => `<h3>${i ? 'Earlier picks, prices' : 'Prices'} from ${fmtDate(day, { day: 'numeric', month: 'long' })}</h3>
    <ul>${ideas.filter((it) => it.checked === day).map(idea).join('')}</ul>`).join('')}
    ${refresh('at-end')}${ranges}
  </section>`;
}

// What you searched for yourself: { text, kind, colour, … }, or null. Forgotten when the app closes.
let wanted = null;
// What the shops answered: { answers, asked }, or null while waiting for them.
let live = null;
let searches = 0;
let lastAsked = '';
const AT_ONCE = 12;
let showing = AT_ONCE;

const livePicks = () => bestPicks(live.answers, wanted, shopping());

// What to say about the shops' answer, and what to show under it.
function inShops() {
  if (!live) return { said: 'Searching the shops…', html: `<ul class="waiting" aria-hidden="true">${'<li class="idea"><span class="idea-photo"></span></li>'.repeat(4)}</ul>` };
  const { answers, asked } = live;
  if (!asked) return { said: 'The shops searched here all sell in the UK, which is not ticked.', html: '<p class="help"><button type="button" class="link" data-shops>Change where you shop</button></p>' };
  if (!answers.length) return { said: 'None of the shops answered. Check your connection, then try again.', html: '<p class="help"><button type="button" class="link" data-again>Try again</button></p>' };
  const picks = livePicks();
  const [least, most] = pricesFor(wanted, shopping());
  const yours = !wanted.least && !wanted.most && (least || most);
  const ranges = cleanPrices(shopping().prices);
  const each = !wanted.kind && !wanted.least && !wanted.most && answers.flat().some((it) => ranges[it.kind]);
  const kept = yours ? `Only ${priceWords([least, most])}, your price range for this.` : each ? 'Each piece is within your price range for its kind.' : '';
  const range = kept ? `<p class="help">${esc(kept)} <button type="button" class="link" data-prices>Change price ranges</button></p>` : '';
  const count = hiddenIn(answers, wanted, shopping()).length;
  const hidden = count ? `<p class="help">${plural(count, 'piece')} ${count === 1 ? 'is' : 'are'} hidden. <button type="button" class="link" data-unhide>Show again</button></p>` : '';
  if (!picks.length) return { said: `${plural(answers.length, 'shop')} searched, and nothing fits.`, html: `${range}${hidden}` || '<p class="help">Try fewer words or another price.</p>' };
  const both = ['mens', 'womens'].every((fit) => picks.some((it) => it.fit === fit));
  const fit = both ? `<p class="help">Men's and women's are both here. <button type="button" class="link" data-shops>Choose one</button></p>` : '';
  const more = picks.length > showing ? '<button type="button" class="secondary more" data-more>Show more</button>' : '';
  return {
    said: `${plural(picks.length, 'piece')} from ${plural(new Set(picks.map((it) => it.shop)).size, 'shop')}. Check your size on the shop's page.`,
    html: `${range}${fit}<ul>${picks.slice(0, showing).map(idea).join('')}</ul>${more}${hidden}`,
  };
}

// Draws only the shops' answer, so that your place on the rest of the page is kept.
function drawLive() {
  if (!$('#found-live')) return;
  const { said, html } = inShops();
  $('#found-status').textContent = said;
  $('#found-live').innerHTML = html;
}

// Asks the shops for what is wanted. An answer that comes after a newer search is dropped.
async function look() {
  const search = ++searches;
  live = null;
  showing = AT_ONCE;
  lastAsked = askedOf(wanted, shopping(), usual());
  renderBuy();
  const answer = await searchLive(wanted, shopping(), usual(), todayISO());
  if (search !== searches || !wanted) return;
  live = answer;
  drawLive();
}

// After a change to your prices or shops: asks again only when that changes what the shops are asked.
function lookAgain() {
  if (wanted && askedOf(wanted, shopping(), usual()) !== lastAsked) look();
}

function found() {
  if (!wanted) return '';
  const ideas = shopping().ideas;
  const picks = findPicks(ideasToShow(shopping(), state.inventory), wanted);
  const outside = outOfRange({ ...shopping(), ideas: findPicks(ideas, wanted) }, state.inventory);
  const { offers, shops, range } = searchLinks(wanted, shopping(), usual());
  const { said, html } = inShops();
  const ranges = outside ? `<p class="help">${plural(outside, 'pick')} that ${outside === 1 ? 'fits is' : 'fit are'} outside your price ranges. <button type="button" class="link" data-prices>Change price ranges</button></p>` : '';
  return `<section class="buy-group ideas buy-found" aria-labelledby="found-title">
    <div class="ideas-head"><h2 id="found-title" tabindex="-1">${esc(sentence(wanted.text))}</h2><button type="button" class="secondary" data-clear>Clear</button></div>
    ${beside(wanted)}
    <h3>In the shops now</h3>
    <p class="help" id="found-status" role="status">${esc(said)}</p>
    <div id="found-live">${html}</div>
    ${picks.length || ranges ? `<h3>From Something different</h3>${picks.length ? `<ul>${picks.map(idea).join('')}</ul>` : ''}${ranges}` : ''}
    <details class="other-shops"><summary>Search other shops on their own sites</summary>
      <p class="help">These cannot be searched from here, so each opens in a new tab.${range ? ` UK offers looks for ${esc(range)}, your price range for this.` : ''}</p>
      <div class="found-links">${[...offers, ...shops].map(link).join('')}</div>
    </details>
  </section>`;
}

// Shown whether or not there is anything to buy, so you can check them before you need them.
function yours() {
  const { without, sizes } = shopping();
  const shops = usual().filter((s) => !without.includes(s.site));
  const given = cleanSizes(sizes);
  const known = SIZES.filter((s) => given[s.id]);
  const missing = SIZES.filter((s) => !given[s.id]).map((s) => s.label.toLowerCase());
  return `<div class="yours">
    <section aria-labelledby="yours-shops"><h2 id="yours-shops">Shops you buy from most</h2>
      ${shops.length ? `<ol>${shops.map((s) => `<li><a href="https://${esc(s.site)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a><span class="count">${plural(s.pieces, 'piece')}</span></li>`).join('')}</ol>`
    : '<p class="help">Shops appear here once My clothes has three different pieces from one, with the shop in the name.</p>'}
    </section>
    <section aria-labelledby="yours-sizes"><h2 id="yours-sizes">Your regular sizes</h2>
      ${known.length ? `<dl>${known.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(given[s.id])}</dd></div>`).join('')}</dl>` : ''}
      ${missing.length ? `<p class="help">${known.length ? `Still to add: ${esc(joined(missing, 'and'))}.` : 'None yet.'} <button type="button" class="link" data-sizes>Add sizes</button></p>` : ''}
    </section>
  </div>`;
}

export function renderBuy() {
  if ($('#view-buy').hidden) return; // worked out afresh each time the screen is opened
  $('#buy-found').innerHTML = found();
  const root = $('#buy-list');
  const { items, plenty, unrecorded, skipped } = current();
  const passed = shopping().ideas.filter((it) => shopping().passed.includes(it.url)).length;
  $('#buy-count').textContent = items.length ? plural(items.reduce((sum, it) => sum + it.buy, 0), 'piece') : '';
  $('#copy-brief').hidden = !items.length;
  if (!state.inventory.length) {
    root.innerHTML = `<div class="empty"><h2>Add your clothes first</h2>
      <p>This list compares what you own with your trips and a wardrobe that copes with most weather. Start under <a href="#clothes">My clothes</a>.</p></div>${different()}`;
    return;
  }
  root.innerHTML = `
    ${items.length ? '' : '<div class="empty"><h2>Nothing to buy</h2><p>Your clothes cover your upcoming trips and the basics the app can check.</p></div>'}
    ${group('buy-trips', 'For your trips', items.filter((it) => it.trips.length))}
    ${group('buy-gaps', 'Gaps in your wardrobe', items.filter((it) => !it.trips.length))}
    ${different()}
    ${yours()}
    <div class="buy-notes">
      ${plenty.length ? `<p><strong>No need for more:</strong> ${plenty.map((p) => `${esc(p.label.toLowerCase().replace('t-shirt', 'T-shirt'))} (you have ${p.count})`).join(', ')}.</p>` : ''}
      ${unrecorded.length ? `<p><strong>Not checked,</strong> because My clothes has none recorded: ${esc(unrecorded.join(', '))}.</p>` : ''}
      ${skipped ? `<p>${skipped === 1 ? '1 suggestion is' : `${skipped} suggestions are`} hidden. <button type="button" class="link" data-unskip>Show again</button></p>` : ''}
      ${passed ? `<p>${plural(passed, 'pick')} under Something different ${passed === 1 ? 'is' : 'are'} hidden. <button type="button" class="link" data-unpass>Show again</button></p>` : ''}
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

// Two boxes for each kind of clothing, for the lowest and the highest price.
const priceInputs = () => $$('#price-list input');
function fillPrices() {
  const prices = cleanPrices(shopping().prices);
  for (const b of priceInputs()) b.value = prices[b.dataset.kind]?.[Number(b.dataset.end)] || '';
}
// Kept as typed, so that raising the lowest price first does not swap the boxes under your hands.
// Everything that reads the ranges cleans them.
function savePrices(e) {
  const { kind } = e.target.dataset;
  e.target.value = cleanPrices({ [kind]: [e.target.value] })[kind]?.[0] || '';
  const typed = {};
  for (const b of priceInputs()) (typed[b.dataset.kind] ||= [])[Number(b.dataset.end)] = b.value;
  setShopping({ prices: typed });
}

const sizeInputs = () => $$('#size-list input');
const typedSizes = () => cleanSizes(Object.fromEntries(sizeInputs().map((b) => [b.name, b.value])));

// Sizes from a link are only filled in: nothing is kept until they are saved.
let unsaved = false;

function openShops(fromLink) {
  const s = shopping();
  unsaved = Boolean(fromLink);
  const sizes = { ...s.sizes, ...fromLink };
  for (const b of sizeInputs()) b.value = sizes[b.name] || '';
  $('#sizes-from-link').hidden = !unsaved;
  $('#shops-cancel').hidden = !unsaved;
  $('#shops-close').textContent = unsaved ? 'Save sizes' : 'Done';
  $('#shops-close').className = unsaved ? 'primary' : 'secondary';
  const shops = usual();
  $('#usual-field').hidden = !shops.length;
  $('#usual-shops').innerHTML = shops.map((x) => chip('checkbox', 'shop-usual', { id: x.site, label: x.name })).join('');
  for (const b of $$('input[name="shop-usual"]')) b.checked = !s.without.includes(b.value);
  for (const b of $$('input[name="shop-country"]')) b.checked = s.countries.includes(b.value);
  for (const b of $$('input[name="shop-fit"]')) b.checked = b.value === s.fit;
  fillPrices();
  $('#shop-notes').value = s.notes;
  $('#shop-site').value = '';
  $('#shop-error').hidden = true;
  renderSites();
  const dialog = $('#shops-dialog');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('#shops-title').focus();
}

function openSizes(fromLink) {
  openShops(fromLink);
  $('#sizes-field').scrollIntoView({ block: 'start' });
  $('#size-list input').focus({ preventScroll: true });
}

function openPrices() {
  openShops();
  $('#prices-field').scrollIntoView({ block: 'start' });
  $('#price-list input').focus({ preventScroll: true });
}

// Keeps the price ranges in a link, with Undo. Returns why it could not, or ''.
export function openPricesLink(link) {
  try {
    const { prices: before } = shopping();
    setShopping({ prices: { ...before, ...readPricesLink(link) } });
    lookAgain();
    $('#buy-ideas')?.scrollIntoView({ block: 'start' });
    toast('Price ranges saved.', () => { setShopping({ prices: before }); lookAgain(); });
    return '';
  } catch (err) {
    return err.message;
  }
}

// Opens the sizes in a link for checking. Returns why it could not, or ''.
export function openSizesLink(link) {
  try {
    openSizes(readSizesLink(link));
    return '';
  } catch (err) {
    return err.message;
  }
}

// Shows the picks in a link and keeps them, with Undo. Returns why it could not, or ''.
export function openIdeasLink(link) {
  let fresh;
  try {
    fresh = readIdeasLink(link);
  } catch (err) {
    return err.message;
  }
  const { ideas: before, prices } = shopping();
  const added = ideasToShow({ ...shopping(), ideas: fresh }, state.inventory).filter((it) => !before.some((x) => x.url === it.url));
  setShopping({ ideas: keepIdeas(fresh, ideasToShow({ ...shopping(), prices: {} }, state.inventory), prices) });
  const title = $('#buy-ideas');
  title?.scrollIntoView({ block: 'start' });
  title?.focus({ preventScroll: true });
  if (added.length) toast(`${plural(added.length, 'new pick')}.`, () => setShopping({ ideas: before }));
  else if (outOfRange({ ...shopping(), ideas: fresh }, state.inventory)) toast('The new picks are outside your price ranges.');
  else toast('You have already seen these picks.');
  return '';
}

const chip = (type, name, x) => `<label class="chip"><input type="${type}" name="${name}" value="${esc(x.id)}"><span>${esc(x.label)}</span></label>`;

export function initBuy() {
  $('#shop-countries').innerHTML = COUNTRIES.map((c) => chip('checkbox', 'shop-country', c)).join('');
  $('#shop-fits').innerHTML = FITS.map((f) => chip('radio', 'shop-fit', f)).join('');

  $('#size-list').innerHTML = SIZES.map((s) => `<label for="size-${s.id}">${esc(s.label)}</label><input id="size-${s.id}" name="${s.id}" type="text" maxlength="${LONGEST}" autocomplete="off" placeholder="${esc(s.example)}">`).join('');

  $('#price-list').innerHTML = PRICED.map((k) => `<div class="price-row"><span>${esc(k.label)}</span>${['lowest', 'highest'].map((end, i) => `<input type="text" inputmode="numeric" maxlength="6" autocomplete="off" data-kind="${k.id}" data-end="${i}" placeholder="£" aria-label="${esc(k.label)}, ${end} price in pounds">`).join('<i>to</i>')}</div>`).join('');
  $('#price-list').addEventListener('change', savePrices);
  $('#price-list').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter would otherwise press Add shop
    savePrices(e);
  });

  const finish = () => {
    if (unsaved) {
      setShopping({ sizes: typedSizes() });
      toast('Sizes saved.');
    }
    $('#shops-dialog').close();
  };
  $('#open-shops').addEventListener('click', () => openShops());
  $('#shops-close').addEventListener('click', finish);
  $('#shops-cancel').addEventListener('click', () => $('#shops-dialog').close());
  $('#shops-dialog').addEventListener('close', lookAgain);
  $('#size-list').addEventListener('input', () => { if (!unsaved) setShopping({ sizes: typedSizes() }); });
  // Enter would otherwise press Add shop.
  $('#size-list').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    finish();
  });
  // Every other change is kept at once; Done only closes.
  $('#shops-form').addEventListener('change', (e) => {
    if (e.target.name === 'shop-country') setShopping({ countries: $$('input[name="shop-country"]:checked').map((b) => b.value) });
    if (e.target.name === 'shop-usual') setShopping({ without: leaveOut(shopping().without, usual(), $$('input[name="shop-usual"]:not(:checked)').map((b) => b.value)) });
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

  $('#buy-search').addEventListener('submit', (e) => {
    e.preventDefault();
    wanted = readSearch($('#buy-words').value);
    if (wanted) look();
    else renderBuy();
    $('#found-title')?.focus();
  });
  // The cross in the box, or deleting the words, puts the results away.
  $('#buy-words').addEventListener('input', (e) => {
    if (e.target.value.trim() || !wanted) return;
    wanted = null;
    renderBuy();
  });

  $('#copy-brief').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(briefForClaude(current(), shopping(), usual()));
      toast('Copied. Paste it into Claude to search for offers.');
    } catch {
      toast('Copying is blocked in this browser.');
    }
  });

  // A shop may take a photo down. Errors on pictures do not bubble, so this listens on the way in.
  $('#view-buy').addEventListener('error', (e) => { e.target.closest('.idea-photo')?.remove(); }, true);
  $('#view-buy').addEventListener('click', (e) => {
    const got = e.target.closest('[data-got]')?.dataset.got;
    const skip = e.target.closest('[data-skip]')?.dataset.skip;
    const bought = e.target.closest('[data-bought]')?.dataset.bought;
    const pass = e.target.closest('[data-pass]')?.dataset.pass;
    if (got) {
      const item = current().items.find((it) => it.key === got);
      if (item) draftItem(item.draft);
    } else if (skip) {
      const before = shopping().skip;
      setShopping({ skip: [...before, skip] });
      toast('Hidden from this list.', () => setShopping({ skip: before }));
      $('#buy-title').focus({ preventScroll: true });
    } else if (bought) {
      const it = [...shopping().ideas, ...(wanted && live ? livePicks() : [])].find((x) => x.url === bought);
      if (it) draftItem(readClothes(it).item || { name: it.name, category: 'top', tags: ['casual'], qty: 1 });
    } else if (e.target.closest('[data-refresh]')) {
      const { now } = ideasNow(ideasToShow(shopping(), state.inventory));
      const atEnd = e.target.closest('.at-end');
      setShopping({ ideas: refreshIdeas(shopping().ideas, now) });
      if (atEnd) $('#buy-ideas').scrollIntoView({ block: 'start' });
      (atEnd ? $('#buy-ideas') : $('[data-refresh]')).focus({ preventScroll: true });
    } else if (pass) {
      const before = shopping().passed;
      const inResults = e.target.closest('#buy-found');
      setShopping({ passed: [...before, pass] });
      toast('Hidden. It will not be suggested again.', () => setShopping({ passed: before }));
      ((inResults && $('#found-title')) || $('#buy-ideas') || $('#buy-title')).focus({ preventScroll: true });
    } else if (e.target.closest('[data-unpass]')) {
      setShopping({ passed: passedAfterShowing(shopping()) });
      $('#buy-title').focus({ preventScroll: true });
    } else if (e.target.closest('[data-clear]')) {
      wanted = null;
      $('#buy-words').value = '';
      renderBuy();
      $('#buy-words').focus();
    } else if (e.target.closest('[data-more]')) {
      const next = showing;
      showing += AT_ONCE;
      drawLive();
      $$('#found-live .idea h4 a')[next]?.focus({ preventScroll: true });
    } else if (e.target.closest('[data-unhide]')) {
      const hidden = hiddenIn(live.answers, wanted, shopping());
      setShopping({ passed: shopping().passed.filter((url) => !hidden.includes(url)) });
      $('#found-title').focus({ preventScroll: true });
    } else if (e.target.closest('[data-again]')) {
      look();
      $('#found-title').focus({ preventScroll: true });
    } else if (e.target.closest('[data-shops]')) {
      openShops();
    } else if (e.target.closest('[data-prices]')) {
      openPrices();
    } else if (e.target.closest('[data-sizes]')) {
      openSizes();
    } else if (e.target.closest('[data-unskip]')) {
      setShopping({ skip: [] });
      $('#buy-title').focus({ preventScroll: true });
    }
  });
}
