// The "My clothes" screen: what you own, plus backup and restore.

import { CATEGORIES, WARMTHS, TAGS } from '../catalog.js';
import { state, setInventory, setTrips } from '../state.js';
import { uid, exportData, parseBackup } from '../store.js';
import { $, $$, esc, plural, toast } from './dom.js';

let editingId = null;

export function initInventory() {
  $('#item-category').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('');
  $('#item-warmth').innerHTML = WARMTHS.map((w) => `<option value="${w.id}">${esc(w.label)}</option>`).join('');
  $('#item-tags').innerHTML = TAGS.map((t) => `<label class="chip"><input type="checkbox" name="tag" value="${t.id}"><span>${esc(t.label)}</span></label>`).join('');
  resetForm();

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
      warmth: $('#item-warmth').value,
      tags: $$('input[name="tag"]:checked').map((b) => b.value),
      qty: Math.min(99, Math.max(1, parseInt($('#item-qty').value, 10) || 1)),
    };
    const wasEditing = Boolean(editingId);
    setInventory(wasEditing ? state.inventory.map((it) => (it.id === item.id ? item : it)) : [...state.inventory, item]);
    // Keep the type and warmth when adding, so a run of similar items is quick to enter.
    resetForm(wasEditing ? null : item);
    toast(wasEditing ? `Saved changes to "${name}".` : `Added "${name}" to my clothes.`);
    $('#item-name').focus();
  });
  $('#item-cancel').addEventListener('click', () => resetForm());

  $('#clothes-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-id]');
    if (!btn) return;
    const item = state.inventory.find((it) => it.id === btn.dataset.id);
    if (!item) return;
    if (btn.dataset.do === 'edit') {
      editingId = item.id;
      $('#item-name').value = item.name;
      $('#item-category').value = item.category;
      $('#item-warmth').value = item.warmth;
      for (const b of $$('input[name="tag"]')) b.checked = item.tags.includes(b.value);
      $('#item-qty').value = item.qty;
      $('#item-form-title').textContent = 'Edit clothes';
      $('#item-save').textContent = 'Save changes';
      $('#item-cancel').hidden = false;
      $('#item-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      $('#item-name').focus();
    } else {
      const before = state.inventory;
      if (editingId === item.id) resetForm();
      setInventory(before.filter((it) => it.id !== item.id));
      toast(`Removed "${item.name}".`, () => setInventory(before));
    }
  });

  $('#backup-download').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'packing-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('#backup-restore').addEventListener('click', () => $('#backup-file').click());
  $('#backup-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { inventory, trips } = parseBackup(await file.text());
      const before = { inventory: state.inventory, trips: state.trips };
      setInventory(inventory);
      if (trips) setTrips(trips);
      toast(`Restored ${plural(inventory.length, 'item')} from the backup.`, () => { setInventory(before.inventory); setTrips(before.trips); });
    } catch (err) {
      toast(err.message);
    }
  });
}

function resetForm(keep) {
  editingId = null;
  $('#item-name').value = '';
  $('#item-category').value = keep?.category || 'top';
  $('#item-warmth').value = keep?.warmth || 'light';
  for (const b of $$('input[name="tag"]')) b.checked = keep ? keep.tags.includes(b.value) : b.value === 'casual';
  $('#item-qty').value = 1;
  $('#item-form-title').textContent = 'Add clothes';
  $('#item-save').textContent = 'Add to my clothes';
  $('#item-cancel').hidden = true;
  $('#item-error').hidden = true;
}

const label = (list, id) => list.find((x) => x.id === id)?.label || id;

export function renderInventory() {
  const items = state.inventory;
  const pieces = items.reduce((sum, it) => sum + it.qty, 0);
  $('#clothes-count').textContent = items.length ? `My clothes: ${plural(pieces, 'piece')}` : 'My clothes';
  const root = $('#clothes-list');
  if (!items.length) {
    root.innerHTML = '<p class="empty">Nothing here yet. Add the clothes you travel with, and your packing lists will name them and warn you when you are short.</p>';
    return;
  }
  root.innerHTML = `<div class="groups">${CATEGORIES.filter((c) => items.some((it) => it.category === c.id)).map((c) => `
    <div class="group"><h3>${esc(c.label)}</h3><ul class="rows">${items.filter((it) => it.category === c.id).map((it) => `
      <li>
        <span class="qty">${it.qty}</span>
        <div class="what"><span class="name">${esc(it.name)}</span>
        <span class="why">${esc([label(WARMTHS, it.warmth), ...it.tags.map((t) => label(TAGS, t).toLowerCase())].join(', '))}</span></div>
        <button type="button" class="quiet" data-do="edit" data-id="${esc(it.id)}" aria-label="Edit ${esc(it.name)}">Edit</button>
        <button type="button" class="quiet" data-do="remove" data-id="${esc(it.id)}" aria-label="Remove ${esc(it.name)}">Remove</button>
      </li>`).join('')}</ul></div>`).join('')}
  </div>`;
}
