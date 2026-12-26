// Reads and saves the shared copy in a private GitHub repository. The key is one you make on GitHub
// that opens only that repository. It is sent to GitHub and nowhere else.

const API = 'https://api.github.com';
export const REPOSITORY = 'outfitter-data';
const PATIENCE = 30_000; // a phone put away in the middle can leave a request that never ends

// The page for making a key, with everything filled in that a link can fill in.
export const NEW_KEY = 'https://github.com/settings/personal-access-tokens/new?name=Outfitter&expires_in=366&contents=write';

// `kind` is 'key' when only a new key will help, and 'offline' when waiting will.
export class SyncProblem extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

const toBase64 = (text) => {
  let bytes = '';
  for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
  return btoa(bytes);
};
const fromBase64 = (code) => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function ask(key, path, { method = 'GET', body, allow = [] } = {}) {
  let res;
  let answer;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      cache: 'no-store', // GitHub lets answers be reused for a minute, which would hide the other device's changes
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (res.ok) answer = await res.json(); // the connection can still be lost part way through
  } catch {
    throw new SyncProblem('offline', 'No connection to GitHub. It will try again by itself.');
  }
  if (res.ok || allow.includes(res.status)) return { ok: res.ok, status: res.status, answer };
  if (res.status === 401) throw new SyncProblem('key', 'GitHub does not accept this key. It may have expired, or be missing its end.');
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new SyncProblem('offline', 'GitHub has asked for a pause. It will try again later.');
  if (res.status === 403) throw new SyncProblem('key', `This key can read ${REPOSITORY} but not save to it. Make one with Contents set to "Read and write".`);
  if (res.status === 404) throw new SyncProblem('key', `This key does not open ${REPOSITORY}. Choose that repository when you make the key.`);
  throw new SyncProblem('offline', `GitHub is not answering properly (${res.status}). It will try again later.`);
}

// Whose repository the key opens. Refuses one that anyone can see.
export async function findOwner(key) {
  const { login } = (await ask(key, '/user')).answer;
  const repository = (await ask(key, `/repos/${login}/${REPOSITORY}`)).answer;
  if (!repository.private) throw new SyncProblem('key', `${REPOSITORY} is public, so anyone could read your clothes and trips. Make it private on GitHub first.`);
  return login;
}

export const sharedCopy = (key, owner) => sharedFile(key, owner, 'data.json', 'Update from Outfitter');

export function sharedFile(key, owner, name, message = '') {
  const file = `/repos/${owner}/${REPOSITORY}/contents/${name}`;
  return {
    async read() {
      const res = await ask(key, file, { allow: [404] });
      if (res.status === 404) {
        await ask(key, `/repos/${owner}/${REPOSITORY}`); // no file yet, unless it is the repository that cannot be opened
        return { text: null, version: null };
      }
      const { content, encoding, sha } = res.answer;
      if (encoding === 'base64') return { text: fromBase64(content), version: sha };
      // Past 1 MB the contents are left out, and have to be asked for separately.
      const blob = (await ask(key, `/repos/${owner}/${REPOSITORY}/git/blobs/${sha}`)).answer;
      return { text: fromBase64(blob.content), version: sha };
    },
    async write(text, version) {
      const body = { message, content: toBase64(text), ...(version && { sha: version }) };
      // 409 and 422 both mean the file has changed since it was read.
      const res = await ask(key, file, { method: 'PUT', body, allow: [409, 422] });
      return res.ok;
    },
  };
}
