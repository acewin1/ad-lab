const LIVE_ORIGIN = 'https://acewin1.github.io';
const PREVIEW_ORIGIN = 'https://htmlpreview.github.io';
const REPO = 'acewin1/ad-lab';
const TEST_BRANCH = 'cursor/unsynced-banner-passcode-d44a';
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const COLLECTIONS = [
  'ads', 'spend', 'bans', 'journal', 'creatives', 'imports', 'recurring', 'recurringSkips',
  'winners', 'breakdowns', 'playbook', 'briefs', 'creativeAssets', 'unmatchedSavedFiles', 'syncsArchived',
];

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }), origin);
    const url = new URL(request.url);
    if (request.method !== 'POST' || (url.pathname !== '/save' && url.pathname !== '/check-passcode')) {
      return cors(json({ error: 'Not found' }, 404), origin);
    }
    if (origin && origin !== LIVE_ORIGIN && origin !== PREVIEW_ORIGIN) {
      return cors(json({ error: 'This save helper only accepts Ad Lab.' }, 403), origin);
    }
    if (!env.ADLAB_PASSCODE || !env.GITHUB_TOKEN) {
      return cors(json({ error: 'The save helper is not set up yet.' }, 503), origin);
    }

    let body;
    try { body = await request.json(); }
    catch { return cors(json({ error: 'Send the passcode as JSON.' }, 400), origin); }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const locked = await lockStatus(env, ip);
    if (locked) return cors(json({ error: 'Too many wrong passcodes. Try again in 15 minutes.' }, 429), origin);

    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const ok = await passcodeMatches(passcode, env.ADLAB_PASSCODE);
    if (!ok) {
      await recordFailure(env, ip);
      return cors(json({ error: 'Wrong passcode' }, 401), origin);
    }
    await clearFailures(env, ip);

    if (url.pathname === '/check-passcode') return cors(json({ ok: true }), origin);

    const branch = chooseBranch(origin, body, request);
    if (!branch) return cors(json({ error: 'Preview saves can only go to the test branch.' }, 403), origin);

    const changes = Array.isArray(body?.changes) ? body.changes : null;
    if (!changes) return cors(json({ error: 'Send the list of changes.' }, 400), origin);
    const message = cleanMessage(body?.message);

    try {
      const result = await saveChanges(env.GITHUB_TOKEN, branch, changes, message);
      return cors(json({ ok: true, branch, commit: result.commit }), origin);
    } catch (err) {
      const status = err && err.status === 409 ? 409 : 502;
      return cors(json({ error: plainError(err) }, status), origin);
    }
  },
};

function chooseBranch(origin, body, request) {
  const asked = String((body && body.branch) || request.headers.get('X-AdLab-Branch') || '').trim();
  if (origin === PREVIEW_ORIGIN) return asked === TEST_BRANCH || !asked ? TEST_BRANCH : '';
  if (asked && asked !== 'main') return '';
  return 'main';
}

function cleanMessage(message) {
  const text = String(message || 'Ad Lab: saved changes').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  return text.startsWith('Ad Lab:') ? text : 'Ad Lab: saved changes';
}

function cors(response, origin) {
  const headers = new Headers(response.headers);
  if (origin === LIVE_ORIGIN || origin === PREVIEW_ORIGIN) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, X-AdLab-Branch');
    headers.set('Access-Control-Max-Age', '86400');
  }
  return new Response(response.body, { status: response.status, headers });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function passcodeMatches(given, expected) {
  const encoder = new TextEncoder();
  const left = await crypto.subtle.digest('SHA-256', encoder.encode(String(given)));
  const right = await crypto.subtle.digest('SHA-256', encoder.encode(String(expected)));
  return crypto.subtle.timingSafeEqual(left, right);
}

async function lockStatus(env, ip) {
  const raw = await env.LIMITS.get('fail:' + ip);
  if (!raw) return false;
  try {
    const row = JSON.parse(raw);
    return Number(row.lockedUntil) > Date.now();
  } catch {
    return false;
  }
}

async function recordFailure(env, ip) {
  const key = 'fail:' + ip;
  let row = { count: 0, lockedUntil: 0 };
  try { row = JSON.parse(await env.LIMITS.get(key) || '{}') || row; } catch {}
  row.count = Number(row.count || 0) + 1;
  if (row.count >= MAX_FAILURES) row.lockedUntil = Date.now() + LOCK_MS;
  await env.LIMITS.put(key, JSON.stringify(row), { expirationTtl: 60 * 60 });
}

async function clearFailures(env, ip) {
  await env.LIMITS.delete('fail:' + ip);
}

function plainError(err) {
  const text = err && err.message ? String(err.message) : 'GitHub could not save the file.';
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [hidden]').slice(0, 180);
}

async function saveChanges(token, branch, changes, message) {
  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const file = await readDataFile(token, branch);
      const merged = applyChanges(file.data, changes);
      const commit = await writeDataFile(token, branch, file.sha, merged, message);
      return { commit };
    } catch (err) {
      lastError = err;
      if (err && err.status === 409) continue;
      throw err;
    }
  }
  throw lastError || Object.assign(new Error('GitHub had a newer copy. Try again.'), { status: 409 });
}

async function readDataFile(token, branch) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/data.json?ref=${encodeURIComponent(branch)}`, {
    headers: githubHeaders(token),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(githubMessage(res.status)), { status: res.status });
  const text = decodeBase64(body.content || '');
  return { sha: body.sha, data: JSON.parse(text) };
}

async function writeDataFile(token, branch, sha, data, message) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/data.json`, {
    method: 'PUT',
    headers: { ...githubHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content: encodeBase64(JSON.stringify(data)),
      sha,
      branch,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(githubMessage(res.status)), { status: res.status });
  return body && body.commit && body.commit.sha ? body.commit.sha : '';
}

function githubHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + token,
    'User-Agent': 'ad-lab-save',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function githubMessage(status) {
  if (status === 401 || status === 403) return 'The save helper could not write to GitHub.';
  if (status === 404) return 'Could not find data.json on GitHub.';
  if (status === 409) return 'GitHub had a newer copy. Trying again.';
  return 'GitHub could not save the file.';
}

function decodeBase64(content) {
  const raw = String(content).replace(/\n/g, '');
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function applyChanges(remote, changes) {
  const data = remote && typeof remote === 'object' ? structuredClone(remote) : {};
  for (const change of changes) {
    if (!change || typeof change !== 'object') continue;
    const collection = String(change.collection || '');
    const op = String(change.op || '');
    if (collection === 'rules' && change.record && typeof change.record === 'object') {
      data.rules = { ...(data.rules || {}), ...change.record };
      continue;
    }
    if (collection === 'driveFolder' && change.record && typeof change.record === 'object') {
      data.driveFolder = { ...(data.driveFolder || {}), ...change.record };
      continue;
    }
    if (collection === 'names' && change.record && typeof change.record === 'object') {
      data.names = mergeNames(data.names, change.record);
      continue;
    }
    if (collection === 'ignored' && Array.isArray(change.record)) {
      data.ignored = [...new Set([...(data.ignored || []), ...change.record])];
      continue;
    }
    if (!COLLECTIONS.includes(collection) || !change.record || typeof change.record !== 'object') continue;
    if (!Array.isArray(data[collection])) data[collection] = [];
    const id = String(change.id || recordKey(collection, change.record) || '');
    if (!id) continue;
    let index = data[collection].findIndex((item) => recordKey(collection, item) === id);
    if (index < 0) index = fingerprintIndex(collection, data[collection], change.record);
    if (index === -2) continue;
    if (op === 'archive') {
      const archived = { ...(index >= 0 ? data[collection][index] : {}), ...change.record, archived: true };
      if (index >= 0) data[collection][index] = archived;
      else data[collection].push(archived);
      continue;
    }
    if (op !== 'add' && op !== 'update') continue;
    const next = { ...change.record };
    delete next.archived;
    if (index >= 0) data[collection][index] = { ...data[collection][index], ...next, id: data[collection][index].id || next.id };
    else data[collection].push(next);
  }
  if (Array.isArray(data.syncs) && data.syncs.length) {
    data.syncsArchived = mergeById('syncsArchived', data.syncsArchived, data.syncs);
  }
  data.syncs = [];
  return data;
}

function mergeNames(local, incoming) {
  const out = {
    accounts: [...((local && local.accounts) || [])],
    bcs: [...((local && local.bcs) || [])],
  };
  for (const key of ['accounts', 'bcs']) {
    for (const name of (incoming && incoming[key]) || []) {
      if (name && !out[key].includes(name)) out[key].push(name);
    }
  }
  return out;
}

function mergeById(collection, local, incoming) {
  const list = Array.isArray(local) ? local.slice() : [];
  const seen = new Set(list.map((item) => recordKey(collection, item)));
  for (const item of incoming || []) {
    const key = recordKey(collection, item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push(item);
  }
  return list;
}

function contentFingerprint(collection, item) {
  if (!item || typeof item !== 'object') return '';
  const n = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const platform = /^(meta|facebook|fb|instagram|ig)$/i.test(String(item.platform || '').trim()) ? 'Meta' : 'TikTok';
  if (collection === 'spend') return ['spend', platform, n(item.date), n(item.card), n(item.what), item.amount == null ? '' : String(+item.amount)].join('|');
  if (collection === 'ads') return ['ads', n(item.creative_id || item.ad), n(item.date), n(item.hook), n(item.campaign), n(item.account)].join('|');
  if (collection === 'journal') return ['journal', n(item.date), platform, n(item.tested), n(item.plan)].join('|');
  if (collection === 'bans') return ['bans', n(item.date), n(item.account || item.acct), n(item.bc), n(item.reason)].join('|');
  if (collection === 'creatives') return ['creatives', n(item.creative_id || item.ad)].join('|');
  if (collection === 'winners') return ['winners', n(item.library_id || item.id)].join('|');
  if (collection === 'breakdowns') return ['breakdowns', n(item.winner_id || item.library_id || item.id)].join('|');
  if (collection === 'recurring') return ['recurring', platform, n(item.what), n(item.card), item.amount == null ? '' : String(+item.amount), n(item.frequency), n(item.start || item.billFrom)].join('|');
  if (collection === 'recurringSkips') return ['skip', n(item.ruleId), n(item.date)].join('|');
  if (collection === 'imports') return ['imports', n(item.name), n(item.type), n(item.rows), n(item.at)].join('|');
  if (collection === 'syncs' || collection === 'syncsArchived') return ['sync', n(item.url)].join('|');
  if (item.id != null && item.id !== '') return collection + '|id|' + String(item.id);
  return '';
}

function fingerprintIndex(collection, list, record) {
  const fp = contentFingerprint(collection, record);
  if (!fp) return -1;
  if (collection === 'imports' && record && record.name === 'Linked sheet') {
    return list.findIndex((item) => item && item.name === 'Linked sheet' && String(item.type) === String(record.type) && String(item.rows) === String(record.rows));
  }
  const matches = [];
  list.forEach((item, i) => { if (contentFingerprint(collection, item) === fp) matches.push(i); });
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return -2;
  return -1;
}

export function recordKey(collection, item) {
  if (item == null) return '';
  if (typeof item !== 'object') return String(item);
  if (item.id != null && item.id !== '') return String(item.id);
  if (collection === 'winners') return String(item.library_id || '');
  if (collection === 'breakdowns') return String(item.winner_id || item.library_id || '');
  if (collection === 'journal') return item.date ? 'j' + item.date : '';
  if (collection === 'creatives') return item.creative_id ? 'c' + item.creative_id : '';
  if (collection === 'imports') return [item.name, item.type, item.at, item.rows].join('|');
  if (collection === 'syncs' || collection === 'syncsArchived') return String(item.url || '');
  if (collection === 'recurringSkips') return String(item.id || '');
  return '';
}
