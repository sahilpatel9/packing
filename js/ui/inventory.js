// The "My clothes" screen: what you own, search and filters, bulk import, backup and restore.

import { CATEGORIES, WARMTHS, TAGS, COLOURS, MATERIALS, KINDS, kindsFor, findKind } from '../catalog.js';
import { state, setInventory, setFromReceipts, setTrips } from '../state.js';
import { uid, exportData, parseBackup } from '../store.js';
import { parseClothesMarkdown, clothesTemplate } from '../importer.js';
import { $, $$, esc, plural, toast } from './dom.js';

let editingId = null;
let closeAfterAdding = false;
const NO_FILTERS = { text: '', category: '', kind: '', colour: '', material: '', warmth: '', tag: '' };
let filters = { ...NO_FILTERS };

const option = (x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`;
const options = (first, list) => `<option value="">${esc(first)}</option>${list.map(option).join('')}`;
const label = (list, id) => list.find((x) => x.id === id)?.label || '';

export function initInventory() {
  $('#item-category').innerHTML = CATEGORIES.map(option).join('');
  $('#item-colour').innerHTML = options('Not set', COLOURS);
  $('#item-material').innerHTML = options('Not set', MATERIALS);
  $('#item-warmth').innerHTML = WARMTHS.map(option).join('');
  $('#item-tags').innerHTML = TAGS.map((t) => `<label class="chip"><input type="checkbox" name="tag" value="${t.id}"><span>${esc(t.label)}</span></label>`).join('');
  resetForm();

  $('#item-category').addEventListener('change', (e) => fillKinds(e.target.value));
  $('#item-colour').addEventListener('change', paintDot);
  // A kind can say what the item is good for: a blazer is smart, a rain jacket is waterproof.
  $('#item-kind').addEventListener('change', (e) => {
    const implied = findKind($('#item-category').value, e.target.value)?.implies || [];
    for (const b of $$('input[name="tag"]')) if (implied.includes(b.value)) b.checked = true;
  });

  $('#item-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#item-name').value.trim();
    const error = $('#item-error');
    error.hidden = Boolean(name);
    error.textContent = name ? '' : 'Give it a name, such as "Grey hoodie".';
    if (!name) return $('#item-name').focus();
    const item = {
      id: editingId || uid(),
      name,
      category: $('#item-category').value,
      kind: $('#item-kind').value,
      colour: $('#item-colour').value,
      material: $('#item-material').value,
      warmth: $('#item-warmth').value,
      tags: $$('input[name="tag"]:checked').map((b) => b.value),
      qty: Math.min(99, Math.max(1, parseInt($('#item-qty').value, 10) || 1)),
    };
    const wasEditing = Boolean(editingId);
    const done = wasEditing || closeAfterAdding;
    setInventory(wasEditing ? state.inventory.map((it) => (it.id === item.id ? item : it)) : [...state.inventory, item]);
    // Keep everything but the name and colour when adding, so a run of similar items is quick to enter.
    resetForm(wasEditing ? null : item);
    if (done) $('#item-dialog').close();
    else $('#item-name').focus();
    toast(wasEditing ? `Saved changes to "${name}".` : `Added "${name}" to my clothes.`);
    if (wasEditing) showPiece(item.id);
  });
  $('#item-cancel').addEventListener('click', () => $('#item-dialog').close());
  $('#item-remove').addEventListener('click', () => {
    const before = state.inventory;
    const item = before.find((it) => it.id === editingId);
    if (!item) return;
    // The keyboard moves to the next piece along, or the one before it at the end.
    const ids = $$('.piece').map((b) => b.dataset.id);
    const at = ids.indexOf(item.id);
    $('#item-dialog').close();
    setInventory(before.filter((it) => it.id !== item.id));
    toast(`Removed "${item.name}".`, () => setInventory(before));
    showPiece(ids[at + 1] || ids[at - 1]);
  });

  // ---- Opening and closing the two dialogs
  $('#view-clothes').addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]')?.dataset.open;
    if (open === 'add') { resetForm(); openItem('#item-name'); }
    if (open === 'files') { $('#files-dialog').showModal(); $('#files-title').focus(); }
  });
  $('#files-close').addEventListener('click', () => $('#files-dialog').close());
  for (const d of $$('dialog')) d.addEventListener('close', () => document.body.append($('#toast')));
  window.addEventListener('hashchange', () => { for (const d of $$('dialog[open]')) d.close(); });

  $('#clothes-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-do="clear"]')) return clearFilters();
    const btn = e.target.closest('button[data-id]');
    if (!btn) return;
    const item = state.inventory.find((it) => it.id === btn.dataset.id);
    if (!item) return;
    resetForm();
    editingId = item.id;
    $('#item-name').value = item.name;
    $('#item-category').value = item.category;
    fillKinds(item.category, item.kind);
    $('#item-colour').value = item.colour || '';
    $('#item-material').value = item.material || '';
    $('#item-warmth').value = item.warmth;
    for (const b of $$('input[name="tag"]')) b.checked = item.tags.includes(b.value);
    $('#item-qty').value = item.qty;
    paintDot();
    $('#item-form-title').textContent = 'Edit clothes';
    $('#item-save').textContent = 'Save changes';
    $('#item-cancel').textContent = 'Cancel';
    $('#item-remove').hidden = false;
    openItem('#item-form-title');
  });

  // ---- Search and filters
  $('#filter-colour').innerHTML = options('Any colour', COLOURS);
  $('#filter-material').innerHTML = options('Any material', MATERIALS);
  $('#filter-warmth').innerHTML = options('Any warmth', WARMTHS);
  $('#filter-tag').innerHTML = options('Any use', TAGS);
  fillKindFilter();
  $('#filter-text').addEventListener('input', (e) => { filters.text = e.target.value; renderInventory(); });
  for (const sel of $$('#clothes-filters select')) {
    sel.addEventListener('change', () => {
      filters[sel.dataset.filter] = sel.value;
      renderInventory();
    });
  }
  // A pile shows only its type; pressing it again shows everything.
  $('#shelf').addEventListener('click', (e) => {
    const type = e.target.closest('button')?.dataset.type;
    if (!type) return;
    filters.category = filters.category === type ? '' : type;
    filters.kind = '';
    fillKindFilter();
    renderInventory();
  });
  $('#filter-more').addEventListener('click', (e) => {
    const open = $('#clothes-filters').classList.toggle('open');
    e.target.setAttribute('aria-expanded', String(open));
  });
  $('#filter-clear').addEventListener('click', clearFilters);

  // ---- Add many at once
  $('#import-choose').addEventListener('click', () => $('#import-file').click());
  $('#import-template').addEventListener('click', () => download('my-clothes.md', clothesTemplate(), 'text/markdown'));
  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importFile(file);
  });
  $('#import-report').addEventListener('click', (e) => {
    if (e.target.closest('button')) $('#import-report').hidden = true;
  });

  // ---- Backup
  $('#backup-download').addEventListener('click', () => download('outfitter-backup.json', JSON.stringify(exportData(), null, 2), 'application/json'));
  $('#backup-restore').addEventListener('click', () => $('#backup-file').click());
  $('#backup-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { inventory, trips, receipts } = parseBackup(await file.text());
      const before = { inventory: state.inventory, trips: state.trips, receipts: state.prefs.receipts || [] };
      setFromReceipts(inventory, receipts);
      if (trips) setTrips(trips);
      toast(`Restored ${plural(inventory.length, 'item')} from the backup.`, () => { setFromReceipts(before.inventory, before.receipts); setTrips(before.trips); });
    } catch (err) {
      toast(err.message);
    }
  });
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The kinds on offer depend on the type; some types (socks, underwear) have none.
function fillKinds(category, value = '') {
  const kinds = kindsFor(category);
  const sel = $('#item-kind');
  sel.innerHTML = kinds.length ? options('Not set', kinds) : '<option value="">None for this type</option>';
  sel.disabled = !kinds.length;
  sel.value = kinds.some((k) => k.id === value) ? value : '';
}

function fillKindFilter() {
  const sel = $('#filter-kind');
  const groups = CATEGORIES.filter((c) => KINDS[c.id] && (!filters.category || filters.category === c.id));
  sel.innerHTML = `<option value="">Any kind</option>${groups.map((c) => (filters.category
    ? KINDS[c.id].map(option).join('')
    : `<optgroup label="${esc(c.label)}">${KINDS[c.id].map(option).join('')}</optgroup>`)).join('')}`;
  sel.disabled = !groups.length;
  sel.value = filters.kind;
}

function paintDot() {
  const colour = COLOURS.find((c) => c.id === $('#item-colour').value);
  const dot = $('#item-colour-dot');
  dot.style.background = colour ? colour.hex : '';
  dot.classList.toggle('none', !colour);
}

function resetForm(keep) {
  editingId = null;
  closeAfterAdding = false;
  $('#item-name').value = '';
  $('#item-category').value = keep?.category || 'top';
  fillKinds($('#item-category').value, keep?.kind);
  $('#item-colour').value = '';
  $('#item-material').value = keep?.material || '';
  $('#item-warmth').value = keep?.warmth || 'light';
  for (const b of $$('input[name="tag"]')) b.checked = keep ? keep.tags.includes(b.value) : b.value === 'casual';
  $('#item-qty').value = 1;
  paintDot();
  $('#item-form-title').textContent = 'Add clothes';
  $('#item-save').textContent = 'Add to my clothes';
  $('#item-cancel').textContent = 'Close';
  $('#item-remove').hidden = true;
  $('#item-error').hidden = true;
}

function openItem(focus) {
  $('#item-dialog').showModal();
  $('#item-dialog').scrollTop = 0;
  $(focus).focus({ preventScroll: true });
}

// Opens the form filled in for something just bought; only a name is left to type.
export function draftItem(draft) {
  resetForm(draft);
  closeAfterAdding = true;
  $('#item-qty').value = draft.qty;
  $('#item-name').value = draft.name || '';
  $('#item-colour').value = draft.colour || '';
  paintDot();
  openItem('#item-name');
}

// Puts the keyboard on a piece in the list, bringing it into view if it has moved.
function showPiece(id) {
  const piece = id && $(`.piece[data-id="${CSS.escape(id)}"]`);
  if (!piece) return;
  piece.scrollIntoView({ block: 'nearest' });
  piece.focus({ preventScroll: true });
}

function clearFilters() {
  filters = { ...NO_FILTERS };
  $('#filter-text').value = '';
  for (const sel of $$('#clothes-filters select')) sel.value = '';
  fillKindFilter();
  renderInventory();
}

// ---- Bulk import
const sameItem = (it) => `${it.category}|${it.name.trim().toLowerCase()}`;

async function importFile(file) {
  if (file.size > 1_000_000) return toast('That file is too large to be a clothes list.');
  let parsed;
  try {
    parsed = parseClothesMarkdown(await file.text());
  } catch {
    return toast('That file could not be read.');
  }
  const before = state.inventory;
  const seen = new Set(before.map(sameItem));
  const fresh = [];
  let already = 0;
  for (const it of parsed.items) {
    const key = sameItem(it);
    if (seen.has(key)) { already += 1; continue; }
    seen.add(key);
    fresh.push({ id: uid(), ...it });
  }
  if (fresh.length) {
    setInventory([...before, ...fresh]);
    toast(`Added ${plural(fresh.length, 'item')} to my clothes.`, () => { setInventory(before); $('#import-report').hidden = true; });
  }
  showReport(file.name, fresh, already, parsed.skipped);
}

function showReport(filename, fresh, already, skipped) {
  const pieces = fresh.reduce((sum, it) => sum + it.qty, 0);
  const lines = [];
  if (fresh.length) lines.push(`<p><strong>Added ${plural(fresh.length, 'item')}</strong> (${plural(pieces, 'piece')}) from ${esc(filename)}.</p>`);
  else if (already) lines.push(`<p><strong>Nothing new</strong> in ${esc(filename)}.</p>`);
  else if (!skipped.length) lines.push(`<p><strong>No clothes found</strong> in ${esc(filename)}. Download the starter file to see the layout it needs.</p>`);
  if (already) lines.push(`<p>${already === 1 ? '1 item was' : `${already} items were`} already in my clothes and left alone.</p>`);
  if (skipped.length) {
    const shown = skipped.slice(0, 8);
    lines.push(`<p>${skipped.length === 1 ? '1 line was' : `${skipped.length} lines were`} not added:</p>
      <ul>${shown.map((s) => `<li>Line ${s.line}, "${esc(s.text)}": ${esc(s.reason)}.</li>`).join('')}
      ${skipped.length > shown.length ? `<li>and ${skipped.length - shown.length} more.</li>` : ''}</ul>`);
  }
  const root = $('#import-report');
  root.innerHTML = `${lines.join('')}<button type="button" class="link">Dismiss</button>`;
  root.hidden = false;
}

// ---- The list
function matches(it) {
  if (filters.category && it.category !== filters.category) return false;
  if (filters.kind && it.kind !== filters.kind) return false;
  if (filters.colour && it.colour !== filters.colour) return false;
  if (filters.material && it.material !== filters.material) return false;
  if (filters.warmth && it.warmth !== filters.warmth) return false;
  if (filters.tag && !it.tags.includes(filters.tag)) return false;
  const words = filters.text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [it.name, label(CATEGORIES, it.category), findKind(it.category, it.kind)?.label, label(COLOURS, it.colour), label(MATERIALS, it.material), ...it.tags].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

export const colourOf = (it) => COLOURS.find((c) => c.id === it.colour);
export const swatch = (colour) => `<i class="fold${colour ? '' : ' none'}"${colour ? ` style="background:${colour.hex}"` : ''}></i>`;

const SPLIT_FROM = 13; // a type with fewer items than this reads better as one run than under several headings

export function details(it, kind) {
  // Short forms keep the line scannable: "Wool or merino" reads as "wool" here.
  const short = (s) => (s || '').split(/,| or /)[0];
  const made = [colourOf(it)?.label, short(label(MATERIALS, it.material))].filter(Boolean).join(' ');
  const text = [made, kind && short(findKind(it.category, it.kind)?.label), label(WARMTHS, it.warmth), ...it.tags.map((t) => label(TAGS, t))].filter(Boolean).join(', ').toLowerCase();
  return esc(text.charAt(0).toUpperCase() + text.slice(1));
}

// The shelf: a pile for each type, with a small folded block in its own colour for every piece.
const MOST_BLOCKS = 120; // a bigger pile than this shares blocks out, and its number still says how many
let shelved = null;
function renderShelf() {
  const shelf = $('#shelf');
  shelf.hidden = !state.inventory.length;
  if (shelved !== state.inventory) {
    shelved = state.inventory;
    const piles = CATEGORIES.map((c) => {
      const own = shelved.filter((it) => it.category === c.id);
      return { ...c, own, total: own.reduce((sum, it) => sum + it.qty, 0) };
    }).filter((p) => p.total);
    const each = Math.ceil(Math.max(1, ...piles.map((p) => p.total)) / MOST_BLOCKS);
    shelf.innerHTML = piles.map((p) => {
      const blocks = [...COLOURS, null].map((c) => {
        const n = p.own.filter((it) => (colourOf(it) || null) === c).reduce((sum, it) => sum + it.qty, 0);
        return swatch(c).repeat(n && Math.max(1, Math.round(n / each)));
      }).join('');
      return `<button type="button" data-type="${p.id}" aria-label="${esc(p.label)}, ${plural(p.total, 'piece')}">
        <span class="pile">${blocks}</span><span class="pile-name">${esc(p.label)}</span><span class="pile-count">${p.total}</span></button>`;
    }).join('');
  }
  for (const b of $$('button', shelf)) b.setAttribute('aria-pressed', String(b.dataset.type === filters.category));
}

// Pieces of one type, split by kind and then run through the colours, so like sits beside like.
function byKind(category, items) {
  const place = (it) => (COLOURS.indexOf(colourOf(it)) + COLOURS.length + 1) % (COLOURS.length + 1); // no colour goes last
  const sorted = [...items].sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
  const groups = kindsFor(category).map((k) => ({ label: k.label, items: sorted.filter((it) => it.kind === k.id) }));
  const rest = sorted.filter((it) => !findKind(category, it.kind));
  const all = [...groups, { label: kindsFor(category).length ? 'Kind not set' : '', items: rest }].filter((g) => g.items.length);
  return items.length < SPLIT_FROM ? [{ label: '', items: all.flatMap((g) => g.items) }] : all;
}

const piece = (it, kind) => `<li><button type="button" class="piece" data-id="${esc(it.id)}">
  ${swatch(colourOf(it))}<span class="what"><span class="name"><span class="vh">Edit </span>${esc(it.name)}</span><span class="why">${details(it, kind)}</span></span>
  ${it.qty > 1 ? `<span class="many">×${it.qty}</span>` : ''}</button></li>`;

export function renderInventory() {
  const items = state.inventory;
  const pieces = items.reduce((sum, it) => sum + it.qty, 0);
  $('#clothes-count').textContent = items.length ? plural(pieces, 'piece') : '';
  $('#clothes-filters').hidden = !items.length;
  $('#clothes-hint').hidden = !items.length;
  const selects = $$('#clothes-filters select');
  for (const sel of selects) sel.classList.toggle('on', Boolean(sel.value));
  const on = selects.filter((sel) => sel.value).length;
  $('#filter-more').textContent = on ? `Filters (${on})` : 'Filters';
  renderShelf();

  const root = $('#clothes-list');
  const status = $('#filter-status');
  if (!items.length) {
    status.hidden = true;
    root.innerHTML = `<div class="empty"><h2>Nothing here yet</h2>
      <p>Add the clothes you travel with, and your packing lists will name them and warn you when you are short. Already have a list? Use Import and backup to add it in one go.</p></div>`;
    return;
  }
  const filtering = Object.values(filters).some(Boolean);
  const shown = items.filter(matches);
  status.hidden = !filtering;
  $('#filter-count').textContent = `Showing ${shown.length} of ${plural(items.length, 'item')}.`;
  if (!shown.length) {
    root.innerHTML = '<p class="empty">None of your clothes match. Try fewer filters, or <button type="button" class="link" data-do="clear">clear them all</button>.</p>';
    return;
  }
  root.innerHTML = CATEGORIES.map((c) => ({ ...c, items: shown.filter((it) => it.category === c.id) })).filter((c) => c.items.length).map((c) => `
    <section class="type" aria-labelledby="type-${c.id}">
      <h2 id="type-${c.id}">${esc(c.label)}</h2>
      <div>${byKind(c.id, c.items).map((g) => `${g.label ? `<h3>${esc(g.label)}</h3>` : ''}<ul class="pieces">${g.items.map((it) => piece(it, !g.label)).join('')}</ul>`).join('')}</div>
    </section>`).join('');
}
