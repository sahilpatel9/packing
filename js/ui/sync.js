// Runs syncing and its part of Import and backup. When to sync: on opening the app, on coming back
// to it, when the connection returns, and shortly after anything is changed.

import { syncOnce } from '../sync.js';
import { NEW_KEY, findOwner, sharedCopy } from '../github.js';
import * as store from '../store.js';
import { reload, onReload } from '../state.js';
import { $, toast } from './dom.js';

const SETTLE = 2500; // wait for a run of changes to finish before sending them
const ASK_AGAIN = 3000; // while something here is half done
const TYPING = 4000;
const RETRY = 60_000;

let timer;
let unsent = false; // something changed here that has not been sent
let applying = false;
let typedAt = 0;
let problem = null; // with syncing
let formProblem = null; // with the key just pasted
let working = false;

const device = {
  data: store.loadRaw,
  records: store.loadSynced,
  keep: (records) => { if (!store.saveSynced(records)) throw new Error(FULL); },
  apply({ inventory, trips, prefs }) {
    applying = true;
    try {
      if (!(store.saveInventory(inventory) && store.saveTrips(trips) && store.savePrefs(prefs))) throw new Error(FULL);
    } finally {
      applying = false;
      reload();
    }
  },
};
const FULL = 'There is no room left to save on this device, so syncing has stopped.';

// Bringing in changes redraws the screens, and Undo puts back the whole list as it was before, so
// neither may happen while a form is open, something is being typed, or Undo is on offer. Import and
// backup is where Sync now is, and has nothing in it to disturb.
const busy = () => Boolean($('dialog[open]:not(#files-dialog)') || $('#toast:not([hidden]) button')) || Date.now() - typedAt < TYPING;

// Two tabs share one store, so only one of them may sync at a time.
const alone = (fn) => (navigator.locks ? navigator.locks.request('outfitter-sync', fn) : fn());

function later(wait) {
  clearTimeout(timer);
  timer = setTimeout(run, wait);
}

let running = null;
let again = false;
function run() {
  clearTimeout(timer);
  if (!store.loadSync()?.joined) return Promise.resolve();
  if (running) {
    again = unsent; // coming back to the app asks twice, which is not worth a second go
    return running;
  }
  running = alone(once).finally(() => {
    running = null;
    if (again) {
      again = false;
      later(SETTLE);
    }
  });
  return running;
}

// Settles when this device has the latest, or could not get it. Never fails.
export const syncNow = () => run();

async function once() {
  const sync = store.loadSync();
  if (!sync?.joined) return; // stopped in another tab while this waited its turn
  working = true;
  unsent = false;
  render();
  try {
    const { waiting } = await syncOnce({ device, remote: sharedCopy(sync.key, sync.owner), now: Date.now, busy });
    finished(sync);
    if (waiting) later(ASK_AGAIN);
  } catch (err) {
    unsent = true;
    // Being offline does not make a refused key good again.
    if (err.kind !== 'offline' || problem?.kind !== 'key') problem = err;
    if (err.kind === 'offline') later(RETRY);
  } finally {
    working = false;
    render();
  }
}

// Syncing may have been stopped, or given a new key, while this was under way.
function finished(sync) {
  problem = null;
  if (store.loadSync()?.key === sync.key) store.saveSync({ ...sync, at: Date.now() });
}

async function connect(key) {
  const before = store.loadSync();
  const owner = await findOwner(key);
  await alone(async () => {
    // A new key for the same shared copy carries on where the old one stopped.
    const joining = !(before?.joined && before.owner === owner);
    if (joining) store.forgetSync(); // if this fails, nothing is left half joined
    $('#toast').hidden = true; // an Undo from before joining would remove what is about to arrive
    await syncOnce({ device, remote: sharedCopy(key, owner), now: Date.now, joining });
    if (!store.saveSync({ key, owner, joined: true, at: Date.now() })) throw new Error(FULL);
  });
  problem = null;
}

const when = (at) => {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(at);
  if (new Date(at).toDateString() === new Date().toDateString()) return `at ${time}`;
  return `on ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(at)} at ${time}`;
};

function render() {
  const sync = store.loadSync();
  const needsKey = problem?.kind === 'key';
  $('#sync-on').hidden = !sync?.joined;
  $('#sync-off').hidden = Boolean(sync?.joined) && !needsKey;
  $('#sync-status').textContent = working ? 'Syncing…' : sync?.at ? `Last synced ${when(sync.at)}.` : '';
  const shown = formProblem || problem;
  $('#sync-error').hidden = !shown;
  $('#sync-error').textContent = shown?.message || '';
  // A lost connection mends itself. Anything else would go unnoticed without a word in the header.
  const stuck = Boolean(sync?.joined && problem && problem.kind !== 'offline');
  if (stuck !== Boolean($('#sync-alert').firstChild)) $('#sync-alert').innerHTML = stuck ? '<button type="button">Syncing has stopped</button>' : '';
}

export function initSync() {
  $('#sync-new-key').href = NEW_KEY;

  $('#sync-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#sync-key');
    const key = input.value.trim();
    if (!key) {
      formProblem = new Error('Paste the key from GitHub first.');
      render();
      return input.focus();
    }
    const button = $('#sync-connect');
    button.disabled = true;
    button.textContent = 'Connecting…';
    try {
      await connect(key);
      formProblem = null;
      input.value = '';
      toast('Connected. This device now stays in sync.');
      run(); // for anything changed while it was connecting
    } catch (err) {
      formProblem = err;
      input.focus();
    } finally {
      button.disabled = false;
      button.textContent = 'Connect';
      render();
    }
  });

  $('#sync-now').addEventListener('click', run);
  $('#sync-stop').addEventListener('click', () => {
    clearTimeout(timer);
    store.forgetSync();
    problem = null;
    formProblem = null;
    render();
    toast('Stopped. Your clothes and trips are still here.');
  });
  $('#sync-alert').addEventListener('click', () => {
    const dialog = $('#files-dialog');
    if (!dialog.open) dialog.showModal();
    $('#sync-title').scrollIntoView({ block: 'start' });
  });

  // Undo puts back the whole list as it was, which would remove what another tab has just brought in.
  onReload(() => { if ($('#toast button')) $('#toast').hidden = true; });

  store.onSave(() => {
    if (applying || !store.loadSync()?.joined) return;
    unsent = true;
    later(SETTLE);
  });
  document.addEventListener('input', () => { typedAt = Date.now(); }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' || unsent) run();
  });
  window.addEventListener('focus', () => run());
  window.addEventListener('online', () => run());
  render();
  run();
}
