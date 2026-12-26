// Clothes from email receipts: ask Claude for them, check what was bought, then add it to My clothes.
// The review opens from a link, from Claude's answer to Check my email, or from either one pasted under
// Import and backup. An installed app needs the last two: links open in the browser, which keeps a
// clothes list of its own.

import { readBought, receiptRequest, checkFrom, reviewReceipts, addReceipts } from '../receipts.js';
import { state, setFromReceipts } from '../state.js';
import { uid, saveChecking, forgetChecking, isChecking } from '../store.js';
import { todayISO } from '../weather.js';
import { colourOf, swatch, details } from './inventory.js';
import { $, $$, esc, plural, fmtDate, toast } from './dom.js';

let rows = [];
let source = '';

export const isReceiptLink = (hash) => hash.startsWith('#add=');

function note({ item, status, match }) {
  if (status === 'another') return `You have ${match.qty}. This makes ${Math.min(99, match.qty + item.qty)}.`;
  if (status === 'similar') return `You have "${match.name}". Tick this if it is a different piece.`;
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

// Only Claude's Mac and Windows apps are known to open with the message written in. A phone may open
// Claude with an empty box, so there the message is copied as well.
const onPhone = /iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
const request = () => receiptRequest(checkFrom(state.prefs.receipts || [], todayISO()));
const claudeLink = () => `${onPhone ? 'https://claude.ai/new' : 'claude://claude.ai/new'}?q=${encodeURIComponent(request())}`;

async function copyRequest() {
  try {
    await navigator.clipboard.writeText(request());
    return true;
  } catch {
    return false;
  }
}

// Shows the panel, ready for the answer. Nothing is copied here: the answer may be what was copied last.
function openEmailCheck() {
  $('#email-error').hidden = true;
  $('#email-answer').value = '';
  $('#email-by-hand').hidden = true;
  $('#email-dialog').showModal();
  $('#email-title').focus();
}

// Brings the panel back if the app was closed while you were in Claude.
export function resumeEmailCheck() {
  if (isChecking(Date.now()) && !$('dialog[open]')) openEmailCheck();
}

function initEmailCheck() {
  const dialog = $('#email-dialog');
  const field = $('#email-answer');
  const say = (problem) => {
    $('#email-error').hidden = !problem;
    $('#email-error').textContent = problem;
  };
  const review = (answer) => {
    const problem = openReceipts(answer);
    say(problem);
    if (!problem) dialog.close();
  };
  // Some browsers do not let a button read what was copied. Pasting into a box always works.
  const showField = () => {
    $('#email-by-hand').hidden = false;
    field.focus();
  };

  const link = $('#check-email');
  link.href = claudeLink();
  if (onPhone) link.target = '_blank';
  $('#email-send').textContent = onPhone ? 'Send the message in Claude. If the box is empty, paste first: the message is already copied.' : 'Send the message that is waiting in Claude.';
  // The link itself opens Claude. This leaves the next step ready for when you come back.
  link.addEventListener('click', () => {
    link.href = claudeLink();
    if (onPhone) copyRequest();
    saveChecking(Date.now());
    openEmailCheck();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) forgetChecking(); });

  $('#email-paste').addEventListener('click', async () => {
    // Some phone keyboards put in what was copied as if it were typed, which is not a paste.
    if (field.value.trim()) return review(field.value);
    let answer;
    try {
      answer = await navigator.clipboard.readText();
    } catch {
      return showField();
    }
    if (dialog.open) review(answer);
  });
  field.addEventListener('paste', (e) => {
    e.preventDefault();
    review(e.clipboardData.getData('text'));
  });
  $('#email-copy').addEventListener('click', async () => {
    toast(await copyRequest() ? 'Copied. Paste it into a new chat in Claude.' : 'Copying is blocked in this browser.');
  });
  $('#email-close').addEventListener('click', () => dialog.close());
}

export function initReceipts() {
  initEmailCheck();
  const dialog = $('#receipts-dialog');
  // The close event can come late, by when the same link may have been opened again, so the
  // buttons clear the address themselves. The event is for the Escape key.
  const close = () => { dialog.close(); clearAddress(); };
  dialog.addEventListener('close', () => { if (!dialog.open) clearAddress(); });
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
