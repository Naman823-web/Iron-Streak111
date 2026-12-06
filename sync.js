// Iron Streak cloud sync: stores your data in a PRIVATE GitHub repo that only you can see.
// Uses the GitHub REST API with a fine-grained token limited to that one repo.
const API = 'https://api.github.com';

export const parseKey = s => {
  const m = String(s || '').trim().match(/^IRONSYNC:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+):(\S+)$/);
  return m ? { repo: m[1], token: m[2] } : null;
};
export const makeKey = c => `IRONSYNC:${c.repo}:${c.token}`;
export const cleanRepo = s => {
  const t = String(s || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(t) ? t : null;
};

const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

async function call(c, path, { method = 'GET', body, raw } = {}) {
  return fetch(`${API}/repos/${c.repo}${path}`, {
    method, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + c.token, Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}
async function fail(r, what) {
  let m = ''; try { m = (await r.json()).message || ''; } catch {}
  const e = new Error(r.status === 401 ? 'token is wrong or expired' : r.status === 403 ? 'token has no write permission' + (m ? ' (' + m + ')' : '') : r.status === 404 ? 'repo not found or token can\'t see it' : what + ' failed (' + r.status + ')');
  e.status = r.status; throw e;
}
const cpath = p => p ? '/contents/' + p : '/contents';

export async function check(c) {
  const r = await call(c, ''); if (!r.ok) await fail(r, 'check');
  const j = await r.json(); return { private: !!j.private, name: j.full_name, canPush: !j.permissions || !!j.permissions.push };
}
export async function list(c, dir) {
  const r = await call(c, cpath(dir)); if (r.status === 404) return []; if (!r.ok) await fail(r, 'list');
  const j = await r.json(); return Array.isArray(j) ? j.map(f => ({ name: f.name, sha: f.sha })) : [];
}
export async function readJSON(c, path) {
  const r = await call(c, cpath(path), { raw: true }); if (r.status === 404) return null; if (!r.ok) await fail(r, 'download');
  return JSON.parse(await r.text());
}
export async function readBlob(c, path) {
  const r = await call(c, cpath(path), { raw: true }); if (!r.ok) return null;
  return new Blob([await r.arrayBuffer()], { type: 'image/jpeg' });
}
async function put(c, path, content, sha, message) {
  const r = await call(c, cpath(path), { method: 'PUT', body: { message, content, ...(sha ? { sha } : {}) } });
  if (r.status === 409 || r.status === 422) return false; // someone else changed it first: caller retries
  if (!r.ok) await fail(r, 'upload'); return true;
}
export const writeJSON = (c, path, obj, sha) => put(c, path, b64(new TextEncoder().encode(JSON.stringify(obj))), sha, 'Sync Iron Streak data');
export const writeBlob = async (c, path, blob) => put(c, path, b64(new Uint8Array(await blob.arrayBuffer())), undefined, 'Add gym photo');
export async function remove(c, path, sha) {
  const r = await call(c, cpath(path), { method: 'DELETE', body: { message: 'Remove photo', sha } });
  if (!r.ok && ![404, 409, 422].includes(r.status)) await fail(r, 'delete');
}
