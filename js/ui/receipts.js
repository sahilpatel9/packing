// Clothes from email receipts: have Claude look for them, check what was bought, then add it to My
// clothes. The review opens from a link, from the answer to Check my email, or from a link pasted under
// Import and backup. An installed app needs the last: links open in the browser, which keeps a clothes
// list of its own.

import { readBought, checkFrom, reviewReceipts, addReceipts } from '../receipts.js';
import { askForCheck, answerTo, REQUEST_FILE, ANSWER_FILE } from '../check.js';
import { sharedFile } from '../github.js';
import { state, setFromReceipts } from '../state.js';
import { uid, saveChecking, loadChecking, forgetChecking, loadSync } from '../store.js';
import { todayISO } from '../weather.js';
import { colourOf, swatch, details } from './inventory.js';
import { syncNow } from './sync.js';
import { $, $$, esc, plural, fmtDate, toast } from './dom.js';

let rows = [];
let source = '';

export const isReceiptLink = (hash) => hash.startsWith('#add=');

function note({ item, status, match }) {
  if (status === 'another') return `You have ${match.qty}. This makes ${Math.min(99, match.qty + item.qty)}.`;
  if (status === 'similar') return `You have "${match.name}". Tick this if it is a different piece.`;
  if (status === 'repeat') return `You added "${match.name}" from this order. Tick this if it is a different piece.`;
  return status === 'added' ? 'Already added from this receipt.' : '';
}

const row = (r, i) => `<li class="bought"><label>
  <input type="checkbox" value="${i}"${r.status === 'new' || r.status === 'another' ? ' checked' : ''}>
  ${swatch(colourOf(r.item))}
  <span class="what"><span class="name">${esc(r.item.name)}</span><span class="why">${details(r.item, true)}</span>${note(r) ? `<span class="own">${esc(note(r))}</span>` : ''}</span>
  ${r.item.qty > 1 ? `<span class="many">×${r.item.qty}</span>` : ''}</label></li>`;

// One group for each receipt, newest first.
function receipts() {
  const groups = new Map();
  rows.forEach((r, i) => {
    const key = `${r.item.date}|${r.item.shop}`;
    if (!groups.has(key)) groups.set(key, { shop: r.item.shop, date: r.item.date, html: [] });
    groups.get(key).html.push(row(r, i));
  });
  return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date)).map((g) => {
    const title = [g.shop || 'Shop not given', g.date && fmtDate(g.date, { day: 'numeric', month: 'long' })].filter(Boolean).join(', ');
    return `<section><h3>${esc(title)}</h3><ul>${g.html.join('')}</ul></section>`;
  }).join('');
}

const chosen = () => $$('#receipts-list input:checked').map((b) => rows[b.value].item);

function renderButton() {
  const pieces = chosen().reduce((sum, it) => sum + it.qty, 0);
  $('#receipts-add').disabled = !pieces;
  $('#receipts-add').textContent = pieces ? `Add ${plural(pieces, 'piece')}` : 'Nothing ticked';
}

// Opens the review for a link or a list from Claude. Returns why it could not, or ''.
export function openReceipts(given) {
  let read;
  try {
    read = readBought(given);
  } catch (err) {
    return err.message;
  }
  if (!read.items.length) return 'There are no clothes in that.';
  source = given;
  rows = reviewReceipts(read.items, state.inventory, state.prefs.receipts);
  $('#receipts-elsewhere').hidden = Boolean(state.inventory.length) || !isReceiptLink(location.hash);
  $('#receipts-list').innerHTML = receipts();
  const left = $('#receipts-skipped');
  left.hidden = !read.skipped.length;
  left.textContent = `Left out, because the type of clothing is not clear: ${read.skipped.join(', ')}. You can add these by hand.`;
  renderButton();
  const dialog = $('#receipts-dialog');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('#receipts-title').focus({ preventScroll: true });
  return '';
}

// The link stays in the address until the review is closed, so a reload in the middle keeps it.
function clearAddress() {
  if (isReceiptLink(location.hash)) history.replaceState(null, '', '#clothes');
}

// ---- Check my email

const LOOK_AGAIN = 5000;
const PATIENCE = 15 * 60_000; // Claude usually needs about a minute
const TYPING = 4000;
let typedAt = 0;
let looking; // the timer for the next look
let asking = false;
let reviewing = false; // the review on screen came from this check

function showCheck(text = '', { working = false, setUp = false } = {}) {
  const link = $('#check-email');
  link.setAttribute('aria-disabled', String(working));
  link.textContent = working ? 'Checking my email…' : 'Check my email';
  $('#email-status').textContent = text;
  $('#email-set-up').hidden = !setUp;
}
const showWorking = () => showCheck('Claude is reading your receipts. This usually takes about a minute, and you can carry on or close the app.', { working: true });

function endCheck(text) {
  clearTimeout(looking);
  forgetChecking();
  showCheck(text);
}

async function startCheck() {
  if (asking || loadChecking()) return;
  const sync = loadSync();
  if (!sync?.joined) return showCheck('Connect this device to your private space on GitHub first. That is how the app reaches Claude.', { setUp: true });
  asking = true;
  showWorking();
  const check = { id: uid(), at: Date.now() };
  try {
    const remote = sharedFile(sync.key, sync.owner, REQUEST_FILE, 'Check my email');
    await askForCheck(remote, { ...check, from: checkFrom(state.prefs.receipts || [], todayISO()) });
    if (!saveChecking(check)) throw new Error('There is no room left to save on this device, so the check cannot be followed.');
    lookLater();
  } catch (err) {
    showCheck(err.kind === 'offline' ? 'GitHub could not be reached, so the check did not start. Try again when you are online.' : err.message);
  } finally {
    asking = false;
  }
}

function lookLater() {
  clearTimeout(looking);
  looking = setTimeout(look, LOOK_AGAIN);
}

const occupied = () => Boolean($('dialog[open]')) || document.hidden || Date.now() - typedAt < TYPING;
// Finished, or started afresh, while this look was waiting for an answer.
const replaced = (check) => {
  if (reviewing || asking) return true;
  if (loadChecking()?.id === check.id) return false;
  look();
  return true;
};

async function look() {
  clearTimeout(looking);
  const check = loadChecking();
  const sync = loadSync();
  if (reviewing || asking) return;
  if (!check) {
    if ($('#check-email').getAttribute('aria-disabled') === 'true') showCheck(); // finished in another tab
    return;
  }
  if (!sync?.joined) return endCheck('The check stopped, because syncing was turned off on this device.');
  let answer = null;
  try {
    answer = answerTo(check.id, (await sharedFile(sync.key, sync.owner, ANSWER_FILE).read()).text);
  } catch (err) {
    // The answer may be there already, so a lost connection never counts as Claude not answering.
    if (err.kind !== 'offline') return endCheck(err.message);
    return lookLater();
  }
  if (replaced(check)) return;
  if (!answer) {
    if (Date.now() - check.at > PATIENCE) return endCheck('Claude has not answered. Try again in a while.');
    return lookLater();
  }
  if (answer.problem) return endCheck(answer.problem);
  if (!answer.clothes) return endCheck('No new clothes in your email.');
  // Never on top of something you are in the middle of, and only in the tab on screen: a second review
  // of the same answer would not know what the first one added.
  if (occupied()) return lookLater();
  // What another device has added comes in first, or the review would offer it again as new.
  await syncNow();
  if (replaced(check)) return;
  if (occupied()) return lookLater();
  const problem = openReceipts(answer.clothes);
  if (problem) return endCheck(problem);
  reviewing = true;
  showCheck();
}

// The answer is kept until the review is closed, so a reload in the middle brings it back.
function endReview() {
  clearAddress();
  if (!reviewing) return;
  reviewing = false;
  endCheck('');
}

// Carries on with a check that was under way when the app was closed.
export function resumeEmailCheck() {
  if (!loadChecking()) return;
  showWorking();
  look();
}

function initEmailCheck() {
  $('#check-email').addEventListener('click', startCheck);
  $('#email-set-up').addEventListener('click', () => {
    $('#files-dialog').showModal();
    $('#sync-title').scrollIntoView({ block: 'start' });
  });
  document.addEventListener('input', () => { typedAt = Date.now(); }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
}

export function initReceipts() {
  initEmailCheck();
  const dialog = $('#receipts-dialog');
  // The close event can come late, by when the same link may have been opened again, so the
  // buttons clear the address themselves. The event is for the Escape key.
  const close = () => { dialog.close(); endReview(); };
  dialog.addEventListener('close', () => { if (!dialog.open) endReview(); });
  $('#receipts-list').addEventListener('change', renderButton);
  $('#receipts-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const items = chosen();
    if (!items.length) return;
    const before = { inventory: state.inventory, receipts: state.prefs.receipts || [] };
    const { inventory, added } = addReceipts(items, before.inventory, before.receipts, uid);
    close();
    setFromReceipts(inventory, added);
    toast(`Added ${plural(items.reduce((sum, it) => sum + it.qty, 0), 'piece')} to my clothes.`, () => setFromReceipts(before.inventory, before.receipts));
  });
  $('#receipts-cancel').addEventListener('click', close);
  $('#receipts-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(source);
      toast('Copied. In the app, paste it under Import and backup.');
    } catch {
      toast('Copying is blocked in this browser. Copy the address of this page instead.');
    }
  });

  $('#paste-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#paste-link');
    const problem = openReceipts(input.value);
    $('#paste-error').hidden = !problem;
    $('#paste-error').textContent = problem;
    if (problem) return input.focus();
    input.value = '';
    $('#files-dialog').close();
  });
}
