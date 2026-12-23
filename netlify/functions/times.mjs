// Harvest Out Run — shared lap times
//
// GET  /api/times?board=2  -> every kept time as JSON
// POST /api/times?board=2  -> body {name, time, rig, stage}; returns the board
//
// Without ?board=2 both answer the first game's one-lap board, exactly as they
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

import { getStore } from '@netlify/blobs';

const PER = 10;
const MAX_TIME = 900;
const OLD = { key: 'times-v1', min: 8, rigs: ['forklift', 'scissor', 'van', 'boxtruck'], stages: null };
const NEW = {
  key: 'times-v2', min: 25,             // no stage can be driven faster than this
  rigs: ['forklift', 'scissor', 'van', 'boxtruck', 'cart', 'blackout'],
  stages: ['yard', 'downtown', 'prairie', 'storm', 'ozark', 'interstate', 'tunnels', 'showtime'],
};

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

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
    }))
    .sort((x, y) => x.time - y.time || x.when - y.when);
  const seen = {};
  return rows.filter((r) => { const k = `${r.stage || ''}|${r.rig}`; seen[k] = (seen[k] || 0) + 1; return seen[k] <= PER; });
};

export default async (request) => {
  if (request.method === 'OPTIONS') return new Response('', { status: 204, headers: HEADERS });
  if (request.method !== 'GET' && request.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
  const b = new URL(request.url).searchParams.get('board') === '2' ? NEW : OLD;

  // Strong reads: a board is read straight after it is written, every time.
  // And a store that can't be reached is a 503, never an empty 200, or the
  // page calls itself live and then loses every time it's given.
  let store, current;
  try {
    store = getStore({ name: 'outrun', consistency: 'strong' });
    current = (await store.get(b.key, { type: 'json' })) || [];
  } catch {
    return reply({ error: 'board unavailable' }, 503);
  }
  if (request.method === 'GET') return reply(clean(current, b));

  let entry;
  try { entry = await request.json(); } catch { return reply({ error: 'bad json' }, 400); }
  const time = Number(entry?.time);
  if (!isFinite(time) || time < b.min || time > MAX_TIME) return reply({ error: 'bad time' }, 400);
  const row = clean([{ name: entry.name, time, rig: entry.rig, stage: entry.stage, when: Date.now() }], b)[0];
  if (!row) return reply({ error: 'unknown stage or rig' }, 400);

  // Read, change, write: two people finishing in the same second could clobber
  // each other. Fine at this scale, and Blobs has no compare-and-set.
  const next = clean([...current, row], b);
  try { await store.setJSON(b.key, next); } catch { return reply({ error: 'not saved' }, 503); }
  return reply(next);
};

export const config = { path: '/api/times' };
