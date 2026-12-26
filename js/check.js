// Check my email. The app cannot open an inbox, so it leaves a request in the private repository that
// syncing uses. A Claude task in the cloud starts when the request arrives, reads the receipts and
// leaves its answer in a second file, which the app waits for. Neither file is part of the shared copy
// of your clothes, and nothing is added until you have checked it.
//
// Nothing here touches the browser. `remote` is handed in: see github.js.

import { receiptRequest } from './receipts.js';

export const REQUEST_FILE = 'check-request.json';
export const ANSWER_FILE = 'check-answer.json';
const TRIES = 6;

// The request stands on its own, so the task needs to know nothing about the app.
export async function askForCheck(remote, { id, from, at }) {
  const text = `${JSON.stringify({ id, at, request: receiptRequest(from) }, null, 1)}\n`;
  for (let i = 0; i < TRIES; i++) {
    const { version } = await remote.read();
    if (await remote.write(text, version)) return;
  }
  throw new Error('The request could not be saved. Try again in a minute.');
}

// Gives null until there is an answer to this very request, then the clothes as text for the review,
// or the reason there are none to show. Both are blank when nothing new was bought.
export function answerTo(id, text) {
  let answer;
  try { answer = JSON.parse(text); } catch { return null; }
  if (!answer || answer.id !== id) return null;
  if (Array.isArray(answer.clothes)) return { clothes: answer.clothes.length ? JSON.stringify(answer.clothes) : '', problem: '' };
  const reason = typeof answer.problem === 'string' ? answer.problem.trim().slice(0, 200) : '';
  return { clothes: '', problem: reason || 'Claude could not finish the check.' };
}
