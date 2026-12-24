/* ── What gets remembered ─────────────────────────────────────────────
   Progress, personal bests and ghosts live in this browser. Lap times go to
   the shared board through /api/times, or stay here if there's no function
   to reach. Nothing in this file may throw: a dead board must never take the
   game with it.
   ───────────────────────────────────────────────────────────────────── */
import { STAGES } from './stages.js';
import { RIGS, CART_STARS } from './rigs.js';
import { unpack } from './race.js';

const API = '/api/times?board=3', SAVE = 'harvest:outrun:save:v2', LOCAL = 'harvest:outrun:board:v3', NAME = 'harvest:outrun:name';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const save = Object.assign({ stars: {}, best: {}, cam: 0 }, read(SAVE, {}));
// Best times from before the boost was fixed can't be beaten fairly. Stars stay.
if (save.times !== 3) { save.times = 3; save.best = {}; }
export const keep = () => write(SAVE, save);
export const starCount = () => Object.values(save.stars).reduce((n, s) => n + s.filter(Boolean).length, 0);
export const cleared = id => !!save.stars[id]?.[0];
export const open = i => i === 0 || cleared(STAGES[i - 1].id);
export const rigOpen = r => !r.unlock || (r.unlock === 'stars' ? starCount() >= CART_STARS : cleared('showtime'));
export const rigHow = r => (r.unlock === 'stars' ? `${CART_STARS} stars in the story` : 'Finish the story');
/** Keep the best of each star, so a second try can't lose one. */
export function award(id, stars) { const old = save.stars[id] || []; save.stars[id] = stars.map((s, i) => !!(s || old[i])); keep(); }

export const bestOf = (stage, rig) => save.best[`${stage}|${rig}`];
export function beat(stage, rig, t) { const k = `${stage}|${rig}`; if (save.best[k] != null && save.best[k] <= t) return false; save.best[k] = t; keep(); return true; }

const gkey = (s, r) => `harvest:outrun:ghost:v3:${s}:${r}`;
export const ghost = (s, r) => read(gkey(s, r), null);
export const keepGhost = (s, r, g) => write(gkey(s, r), g);

export const lastName = () => { try { return (localStorage.getItem(NAME) || '').replace(/"/g, ''); } catch { return ''; } };
export const keepName = n => { try { localStorage.setItem(NAME, n); } catch { /* fine */ } };

/* ── the shared board ── */
export const board = { rows: [], live: false, loading: true, at: 0 };
/* This browser, to the board: a random id that isn't anybody's name. The board
   only ever shows a hash of it, which is how we spot our own times. */
const WHO = 'harvest:outrun:who', who = (() => { let w = read(WHO, null); if (!/^[a-f0-9]{32}$/.test(w)) { w = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); write(WHO, w); } return w; })();
export let me = null;
const known = crypto.subtle?.digest('SHA-256', new TextEncoder().encode(who)).then(h => { me = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16); }).catch(() => {});
const ids = new Set(STAGES.map(s => s.id)), rigs = new Set(RIGS.map(r => r.id));
const clean = a => (Array.isArray(a) ? a : []).filter(e => e && Number.isFinite(e.time) && e.time > 0 && ids.has(e.stage) && rigs.has(e.rig))
  .map(e => ({ name: String(e.name || 'AAA').slice(0, 3), time: e.time, rig: e.rig, stage: e.stage, when: +e.when || 0, id: String(e.id || ''), by: String(e.by || ''), ghost: !!(e.ghost && e.id) })).sort((a, b) => a.time - b.time);
export const top = (stage, rig) => board.rows.filter(e => e.stage === stage && e.rig === rig).slice(0, 10);
/** Everything on a stage, whatever it was driven in. */
export const onStage = stage => board.rows.filter(e => e.stage === stage);
export const qualifies = (stage, rig, t) => { const m = top(stage, rig), old = me && m.find(e => e.by === me); if (old && t >= old.time) return false; return !!old || m.length < 10 || t < m.at(-1).time; };

export async function load() {
  await known; board.at = Date.now();
  try { const r = await fetch(API); if (r.ok && /json/.test(r.headers.get('content-type') || '')) { board.rows = clean(await r.json()); board.live = true; board.loading = false; return; } } catch { /* no function here */ }
  board.rows = clean(read(LOCAL, [])); board.live = false; board.loading = false;
}
/** Resolves to where the time ended up: 'live' or 'local'. */
export async function post(e) {
  if (board.live) try { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...e, who }) }); if (r.ok) { board.rows = clean(await r.json()); return 'live'; } } catch { /* fall through */ }
  const { ghost: _, ...row } = e; e = row;                 // runs are only shared, never kept here twice
  board.rows = clean([...board.rows, e]); write(LOCAL, clean([...read(LOCAL, []), e]).slice(0, 400)); return 'local';
}

/** Somebody's run, or null. Asked for once each. */
const runs = new Map();
export function fetchGhost(row) {
  if (!runs.has(row.id)) runs.set(row.id, fetch(`${API}&ghost=${row.id}`, { signal: AbortSignal.timeout?.(6000) }).then(r => (r.ok ? r.json() : null)).then(unpack).catch(() => null).then(d => { if (!d) runs.delete(row.id); return d; }));
  return runs.get(row.id);
}
