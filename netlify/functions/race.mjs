// Harvest Out Run 2 — where live races meet
//
// POST /api/race, always JSON with an `op`:
//   open  {key}                         -> {code}     a new room, four letters
//   join  {code, key}                   -> {slot}     a place in it, 1 to 5
//   box   {code, slot, key, box}        -> {box}      guest: leave mine, take the host's
//   doors {code, key, downs: {slot: box}} -> {ups}    host: the same, for every guest at once
//   free  {code, key, slot}                           host: somebody left
//   close {code, key}
//
// The race itself runs browser to browser (js/live.js). This only introduces
// them: each place has two mailboxes, one the guest writes and one the host
// writes, and nobody writes to a box that isn't theirs. When a network blocks
// direct connections the same two boxes carry the race, a second or so behind.
//
// ⚠️ One writer per blob is what makes this safe: Blobs has no compare-and-set.
// `key` is a random number each browser makes up; only its hash is kept.

import { createHash, randomInt } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const PLACES = 5;                       // guests; the host makes six
const LIVES = 3 * 3600e3;                      // a room nobody closed is gone after this
const ROOMS = 60;                              // open at once
const MAX = 120_000;
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';        // no vowels, so no words
const INDEX = 'live-rooms';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const no = (status, error) => reply({ error }, status);
const hash = (k) => createHash('sha256').update(k).digest('hex').slice(0, 24);
const roomKey = (c) => `live/${c}`, up = (c, n) => `live/${c}/${n}/up`, down = (c, n) => `live/${c}/${n}/down`;
const slots = Array.from({ length: PLACES }, (_, i) => i + 1);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async (request) => {
  if (request.method !== 'POST') return no(405, 'method not allowed');
  let q;
  try { const raw = await request.text(); if (raw.length > MAX) return no(413, 'too big'); q = JSON.parse(raw); } catch { return no(400, 'bad json'); }
  if (!q || !/^[a-f0-9]{32}$/.test(q.key)) return no(400, 'bad key');
  const me = hash(q.key), code = String(q.code || '').toUpperCase(), slot = q.slot;
  if (q.op !== 'open' && !/^[A-Z]{4}$/.test(code)) return no(404, 'no such race');
  if (/^(box|free)$/.test(q.op) && !slots.includes(slot)) return no(400, 'bad place');

  try {
    const store = getStore({ name: 'outrun', consistency: 'strong' });
    const get = (k) => store.get(k, { type: 'json' });
    const clear = (c) => Promise.allSettled([roomKey(c), ...slots.flatMap((n) => [up(c, n), down(c, n)])].map((k) => store.delete(k)));
    const strike = async (c) => { const all = (await get(INDEX)) || {}; delete all[c]; await store.setJSON(INDEX, all); };

    if (q.op === 'open') {
      const all = (await get(INDEX)) || {}, now = Date.now(), old = Object.keys(all).filter((c) => now - all[c] > LIVES);
      for (const c of old) delete all[c];
      if (Object.keys(all).length >= ROOMS) return no(503, 'too many races are open');
      let c; do c = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (all[c]);
      await Promise.all([...old, c].map(clear));
      all[c] = now; await store.setJSON(roomKey(c), { k: me, at: now }); await store.setJSON(INDEX, all);
      return reply({ code: c });
    }

    // A guest's own box is proof enough of the room: closing it takes the boxes too.
    if (q.op === 'box') {
      const mine = await get(up(code, slot)); if (mine?.k !== me) return no(404, 'no such race');
      const [theirs] = await Promise.all([get(down(code, slot)), q.box ? store.setJSON(up(code, slot), { k: me, b: q.box }) : null]);
      return reply({ box: theirs });
    }

    const room = await get(roomKey(code));
    if (!room || Date.now() - room.at > LIVES) return no(404, 'no such race');

    if (q.op === 'join') {
      for (const n of slots) {
        if (await get(up(code, n))) continue;
        await store.setJSON(up(code, n), { k: me, b: null }); await wait(120);
        if ((await get(up(code, n)))?.k === me) return reply({ slot: n });      // two at once: the last to write keeps it
      }
      return no(409, 'that race is full');
    }

    if (room.k !== me) return no(403, 'not your race');
    if (q.op === 'doors') {
      const ups = await Promise.all([...slots.map((n) => get(up(code, n))), ...slots.filter((n) => q.downs?.[n]).map((n) => store.setJSON(down(code, n), q.downs[n]))]);
      return reply({ ups: Object.fromEntries(slots.map((n, i) => [n, ups[i] ? ups[i].b || {} : null])) });
    }
    if (q.op === 'free') { await Promise.all([store.delete(up(code, slot)), store.delete(down(code, slot))]); return reply({ ok: true }); }
    if (q.op === 'close') { await clear(code); await strike(code); return reply({ ok: true }); }
    return no(400, 'bad op');
  } catch { return no(503, 'races are unavailable'); }
};

export const config = { path: '/api/race' };
