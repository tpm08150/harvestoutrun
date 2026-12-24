// Harvest Out Run 2 — shared lap times
//
// GET  /api/times?board=3  -> every kept time as JSON
// POST /api/times?board=3  -> body {name, time, rig, stage}; returns the board
//
// GET  /api/times?board=3&ghost=ID -> the run behind a time, to race against
//
// A POST can carry the run itself ({ghost: {g, p}}, see js/race.js), kept in a
// blob of its own so the board stays small, and `who`: a random id the browser
// made up. One person holds one place per stage and rig, their best, so ten
// places are ten people to race. `who` is never sent back out, only a hash of
// it (`by`), or anybody could post as somebody else.
//
// Without ?board both answer the first game's one-lap board, exactly as they
// did before, so its times are still there to look at and a page left open
// from before the rebuild can't write a lap of the old yard on the new board.
//
// Storage is Netlify Blobs, one JSON blob per board. Lower is better, and ten
// are kept per stage per rig: a scissor lift will never beat a box truck, and
// one combined board would only ever be a box truck board.
//
// Everything is validated here. The time is just a number in a POST body, so
// anyone can curl a fake one; the bounds stop a bad request corrupting the
// board, but they are not anti-cheat.

import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const PER = 10;
const MAX_TIME = 900;
const MAX_BODY = 600_000;                 // a 15 minute run is well under this
const ID = /^[a-f0-9]{16}$/;
const OLD = { key: 'times-v1', min: 8, rigs: ['forklift', 'scissor', 'van', 'boxtruck'], stages: null };
const NEW = {
  key: 'times-v3', min: 25,             // no stage can be driven faster than this
  rigs: ['forklift', 'scissor', 'van', 'boxtruck', 'cart', 'blackout'],
  stages: ['yard', 'downtown', 'prairie', 'storm', 'ozark', 'interstate', 'tunnels', 'showtime'],
};

// The first few hours of the rebuild, when holding boost never ran out. Kept so
// a page still open from then can't put one of those times on the new board.
const FIRST = { ...NEW, key: 'times-v2' };
const BOARDS = { 2: FIRST, 3: NEW };

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const reply = (body, status = 200, more) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...more } });
const ghostKey = (id) => `ghost/${id}`;

/** The run, if it is one: whole numbers, and as long as the time says it is. */
export const cleanGhost = (d, time) => {
  if (!d || !Array.isArray(d.g) || !Array.isArray(d.p) || d.g.length < 1 || d.g.length > 30) return null;
  if (!d.g.every((v, i) => typeof v === 'number' && isFinite(v) && v > (i ? d.g[i - 1] : 0)) || Math.abs(d.g.at(-1) - time) > 0.05) return null;
  if (d.p.length % 4 || Math.abs(d.p.length / 4 - time * 10) > 5) return null;
  return d.p.every((v) => Number.isInteger(v) && Math.abs(v) < 1e6) ? { g: d.g, p: d.p } : null;
};

export const clean = (arr, b) => {
  const rows = (Array.isArray(arr) ? arr : [])
    .filter((e) => e && typeof e.time === 'number' && isFinite(e.time))
    .filter((e) => !b.stages || (b.stages.includes(e.stage) && b.rigs.includes(e.rig)))
    .map((e) => ({
      // Three initials, cabinet style. Enforced here as well as in the page,
      // because the page is not the only thing that can POST.
      name: String(e.name ?? 'AAA').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'AAA',
      time: Math.round(Math.max(b.min, Math.min(MAX_TIME, e.time)) * 1000) / 1000,
      rig: b.rigs.includes(e.rig) ? e.rig : 'van',
      ...(b.stages ? { stage: e.stage } : {}),
      when: Number(e.when) || Date.now(),
      ...(b.stages && ID.test(e.id) ? { id: e.id, ghost: !!e.ghost } : {}),
      ...(b.stages && ID.test(e.by) ? { by: e.by } : {}),
    }))
    .sort((x, y) => x.time - y.time || x.when - y.when);
  const seen = {}, held = new Set();
  return rows.filter((r) => { const k = `${r.stage || ''}|${r.rig}`; if (r.by) { if (held.has(k + r.by)) return false; held.add(k + r.by); } seen[k] = (seen[k] || 0) + 1; return seen[k] <= PER; });
};

export default async (request) => {
  if (request.method === 'OPTIONS') return new Response('', { status: 204, headers: HEADERS });
  if (request.method !== 'GET' && request.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
  const q = new URL(request.url).searchParams, b = BOARDS[q.get('board')] || OLD, want = q.get('ghost');

  // Strong reads: a board is read straight after it is written, every time.
  // And a store that can't be reached is a 503, never an empty 200, or the
  // page calls itself live and then loses every time it's given.
  let store, current;
  try {
    store = getStore({ name: 'outrun', consistency: 'strong' });
    if (want != null && request.method === 'GET') {
      const run = ID.test(want) ? await store.get(ghostKey(want), { type: 'json' }) : null;
      // A run never changes once it is saved, so it only needs fetching once.
      return run ? reply(run, 200, { 'Cache-Control': 'public, max-age=31536000, immutable' }) : reply({ error: 'no such run' }, 404);
    }
    current = (await store.get(b.key, { type: 'json' })) || [];
  } catch {
    return reply({ error: 'board unavailable' }, 503);
  }
  if (request.method === 'GET') return reply(clean(current, b));

  let entry;
  try { const raw = await request.text(); if (raw.length > MAX_BODY) return reply({ error: 'too big' }, 413); entry = JSON.parse(raw); } catch { return reply({ error: 'bad json' }, 400); }
  const time = Number(entry?.time);
  if (!isFinite(time) || time < b.min || time > MAX_TIME) return reply({ error: 'bad time' }, 400);
  const id = randomBytes(8).toString('hex'), run = b.stages ? cleanGhost(entry.ghost, time) : null;
  const by = /^[a-f0-9]{32}$/.test(entry.who) ? createHash('sha256').update(entry.who).digest('hex').slice(0, 16) : undefined;
  const row = clean([{ name: entry.name, time, rig: entry.rig, stage: entry.stage, when: Date.now(), id, by, ghost: !!run }], b)[0];
  if (!row) return reply({ error: 'unknown stage or rig' }, 400);

  // Read, change, write: two people finishing in the same second could clobber
  // each other. Fine at this scale, and Blobs has no compare-and-set.
  const next = clean([...current, row], b), kept = new Set(next.map((r) => r.id));
  try {
    // The run goes in before the board that points at it. If only the run can't
    // be saved, the time still counts.
    if (run && kept.has(id)) try { await store.setJSON(ghostKey(id), run); } catch { next.find((r) => r.id === id).ghost = false; }
    await store.setJSON(b.key, next);
  } catch { return reply({ error: 'not saved' }, 503); }
  // Runs nobody can reach any more.
  await Promise.allSettled(current.filter((r) => r.ghost && !kept.has(r.id)).map((r) => store.delete(ghostKey(r.id))));
  return reply(next);
};

export const config = { path: '/api/times' };
