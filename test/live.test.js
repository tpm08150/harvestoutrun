import test from 'node:test';
import assert from 'node:assert/strict';
import { store, state } from './blobs.mjs';
const { default: race } = await import('../netlify/functions/race.mjs');
import { Mail, Room, initials, knock, openDoor } from '../js/live.js';
import { extend, pose, poseLive } from '../js/race.js';
import { Sim, autopilot } from '../js/sim.js';
import { stageById } from '../js/stages.js';

/* ── where they meet ── */
const ask = async body => { const r = await race(new Request('http://x/api/race', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...await r.json() }; };
const K = n => String(n).repeat(32);

test('a room opens, takes five guests, passes notes both ways, and closes', async () => {
  const { code } = await ask({ op: 'open', key: K(0) }); assert.match(code, /^[A-Z]{4}$/);
  const at = await Promise.all([1, 2, 3, 4, 5].map(async n => (await ask({ op: 'join', code: code.toLowerCase(), key: K(n) })).slot)); assert.deepEqual([...at].sort(), [1, 2, 3, 4, 5], 'all at once, and each gets their own place');
  assert.equal((await ask({ op: 'join', code, key: K(6) })).status, 409);
  assert.equal((await ask({ op: 'box', code, slot: at[1], key: K(2), box: { id: 'two', offer: 'o' } })).box, null);
  const { ups } = await ask({ op: 'doors', code, key: K(0), downs: { [at[1]]: { answer: 'a' } } }); assert.deepEqual(ups[at[1]], { id: 'two', offer: 'o' }); assert.deepEqual(ups[at[0]], {});
  assert.deepEqual((await ask({ op: 'box', code, slot: at[1], key: K(2) })).box, { answer: 'a' });
  assert.equal((await ask({ op: 'free', code, key: K(0), slot: at[1] })).status, 200); assert.equal((await ask({ op: 'box', code, slot: at[1], key: K(2) })).status, 404);
  assert.equal((await ask({ op: 'join', code, key: K(7) })).slot, at[1]);
  assert.equal((await ask({ op: 'close', code, key: K(0) })).status, 200); assert.deepEqual([...store.keys()].filter(k => k.startsWith('live/')), []);
  assert.equal((await ask({ op: 'join', code, key: K(1) })).status, 404);
});
test('nobody can use a room or a place that is not theirs', async () => {
  const { code } = await ask({ op: 'open', key: K(0) }); await ask({ op: 'join', code, key: K(1) });
  for (const op of ['doors', 'free', 'close']) assert.equal((await ask({ op, code, key: K(1), slot: 1 })).status, 403, op);
  assert.equal((await ask({ op: 'box', code, slot: 1, key: K(2), box: { id: 'x' } })).status, 404);
  assert.ok(![...store.values()].some(v => v.includes(K(0)) || v.includes(K(1))), 'keys are never stored');
  for (const bad of [{ op: 'open' }, { op: 'open', key: 'x' }, { op: 'nope', code, key: K(0) }, { op: 'box', code, slot: 9, key: K(1) }, null]) assert.equal((await ask(bad)).status, 400);
  assert.equal((await ask({ op: 'box', code, slot: 1, key: K(1), box: 'x'.repeat(130000) })).status, 413);
  assert.equal((await race(new Request('http://x/api/race'))).status, 405);
  await ask({ op: 'close', code, key: K(0) });
});
test('a store that is down says so, and old rooms are swept up', async () => {
  const { code } = await ask({ op: 'open', key: K(0) }); state.down = true; assert.equal((await ask({ op: 'open', key: K(1) })).status, 503); state.down = false;
  const r = JSON.parse(store.get('live/' + code)); r.at -= 4 * 3600e3; store.set('live/' + code, JSON.stringify(r)); store.set('live-rooms', JSON.stringify({ [code]: r.at }));
  assert.equal((await ask({ op: 'join', code, key: K(1) })).status, 404); await ask({ op: 'open', key: K(2) }); assert.ok(!store.has('live/' + code));
});

/* ── what they say ── */
let clock = 1000;
const pair = () => { const a = new Mail(), b = new Mail(); return { a, b, go: () => { const x = structuredClone(a.box()), y = structuredClone(b.box()); if (!b.dead) b.take(x); if (!a.dead) a.take(y); } }; };
function party(n, extra = {}) {
  const log = [], mk = (i, o) => new Room({ name: 'P' + i, rig: 'van', stage: 'yard', clock: () => clock + (i ? 5000 * i : 0), hear: (t, d) => log.push([i, t, d]), ...o }), host = mk(0, { host: true }), pipes = [], guests = [];
  const flush = () => { for (let k = 0; k < 6; k++) { clock += 10; pipes.forEach(p => p.go()); } };
  for (let i = 1; i <= n; i++) { const p = pair(); pipes.push(p); host.add(p.a); const g = mk(i, { host: false, ...extra }); g.enter(p.b); guests.push(g); } flush();
  return { host, guests, log, flush, pipes, of: (i, t) => log.filter(e => e[0] === i && e[1] === t).map(e => e[2]), end: () => { guests.forEach(g => g.leave()); host.leave(); } };
}
test('mail arrives once, in order, even when a box is read twice or missed', () => {
  const a = new Mail(), b = new Mail(), got = []; b.hear = m => got.push(m); a.send(1); a.send(2); const old = structuredClone(a.box()); b.take(old); b.take(old); a.send(3); a.take(b.box()); assert.equal(a.out.length, 1); a.send(4); b.take(a.box()); b.take(old); assert.deepEqual(got, [1, 2, 3, 4]);
});
test('three people race: same start, everyone hears everyone, one finishing order', () => {
  const p = party(2), { host, guests: [g1, g2] } = p; assert.deepEqual(g2.drivers.map(d => d.name), ['P0', 'P1', 'P2']);
  host.setStage('ozark'); g1.setRig('boxtruck'); p.flush(); assert.equal(g2.stage, 'ozark'); assert.equal(g2.all.get(1).rig, 'boxtruck');
  g1.setStage?.('storm'); p.flush(); assert.equal(host.stage, 'ozark', 'only the host picks the stage');
  assert.ok(host.start()); p.flush(); assert.deepEqual(p.of(2, 'load')[0].field.map(d => d.rig), ['van', 'boxtruck', 'van']);
  host.loaded(); g1.loaded(); p.flush(); assert.equal(p.of(0, 'go').length, 0, 'waits for everyone'); g2.loaded(); p.flush();
  const at = [0, 1, 2].map(i => p.of(i, 'go')[0].at - (i ? 5000 * i : 0)); assert.ok(Math.max(...at) - Math.min(...at) <= 10, 'the same moment on different clocks: ' + at);
  g1.sample(0, [1, 2, 3, 4]); host.sample(0, [5, 6, 7, 8]); g1.gate(0, 12.5); p.flush();
  assert.deepEqual(p.of(2, 'p').map(m => m.id).sort(), [0, 1]); assert.deepEqual(p.of(0, 'p'), [{ id: 1, i: 0, d: [1, 2, 3, 4] }]); assert.equal(p.of(1, 'p').length, 1, 'not told about yourself'); assert.deepEqual(p.of(2, 'gate')[0], { id: 1, i: 0, t: 12.5 });
  g2.home(60.1); p.flush(); assert.equal(host.phase, 'race'); host.home(61); g1.home(59.9); p.flush(); assert.equal(host.phase, 'lobby'); assert.deepEqual(g1.drivers.map(d => d.t), [61, 59.9, 60.1]);
  assert.ok(host.start(), 'and again'); p.flush(); assert.equal(p.of(1, 'load').length, 2); p.end();
});
test('leaving, vanishing and arriving late never leave anybody waiting', () => {
  const p = party(3), { host, guests: [g1, g2, g3] } = p; host.start(); p.flush(); host.loaded(); g1.loaded(); g2.loaded(); p.flush(); g3.leave(); p.flush(); assert.equal(p.of(0, 'go').length, 1, 'the last one loading left, so it starts');
  assert.deepEqual(p.of(1, 'left').map(d => d.id), [3]);
  const late = pair(); p.pipes.push(late); host.add(late.a); const g4 = new Room({ host: false, name: 'new', rig: 'nonsense', stage: 'yard', clock: () => clock, hear: (t, d) => p.log.push([4, t, d]) }); g4.enter(late.b); p.flush(); assert.equal(p.of(4, 'load').length, 0, 'waits for the next one'); assert.equal(g4.all.get(3).rig, 'van');
  g4.sample(0, [1, 1, 1, 1]); p.flush(); assert.equal(p.of(0, 'p').length, 0);
  host.home(50); g1.home(51); p.flush(); assert.equal(host.phase, 'race'); clock += 20000; for (const [id, l] of host.links) if (id !== 2) l.last = clock; host.check(); p.flush(); assert.equal(host.phase, 'lobby', 'the silent one is dropped');
  assert.ok(host.start()); p.flush(); assert.equal(p.of(4, 'load').length, 1); host.leave(); p.flush(); assert.equal(p.of(4, 'closed')[0].why, 'closed'); p.end(); g4.leave();
});
test('nonsense from another browser is ignored', () => {
  const p = party(1), { host, guests: [g] } = p; host.start(); p.flush(); host.loaded(); g.loaded(); p.flush(); const h = host.heat, n = p.log.length;
  for (const m of [null, 5, {}, { k: 'p', h, i: 0, d: ['x', 1, 1, 1] }, { k: 'p', h, i: -1, d: [1, 1, 1, 1] }, { k: 'p', h, i: 0, d: [1] }, { k: 'p', h: 99, i: 0, d: [1, 1, 1, 1] }, { k: 'home', h, t: 'soon' }, { k: 'home', h, t: -4 }, { k: 'gate', h, i: 1e9, t: 4 }, { k: 'room', all: 'x' }]) { g.link.send(m); host.links.get(1).send(m); }
  p.flush(); assert.equal(p.log.length, n); assert.equal(initials('<b>"'), 'B'); assert.equal(initials(''), 'AAA');
  const old = pair(); p.pipes.push(old); host.add(old.a); old.b.hear = m => p.log.push([9, m.k]); old.b.send({ k: 'hi', v: 0, name: 'OLD' }); p.flush(); assert.ok(p.log.some(e => e[0] === 9 && e[1] === 'old')); assert.equal(host.all.size, 2); p.end();
});
test('a rival heard about late is drawn close to where they really are, and never jumps', () => {
  const s = new Sim(stageById('downtown'), { mode: 'trial', rig: 'van' }), full = [], c0 = { ...s.car };
  while (s.t < 30) { s.step(autopilot(s, 0.9)); s.events.length = 0; if (s.t * 10 >= full.length / 4) full.push(...[s.car.x, s.car.y, s.car.z, s.car.yaw].map(v => Math.round(v * 100))); }
  const g = { p: [], t: Infinity, start: { x: c0.x, y: c0.y, z: c0.z, yaw: c0.yaw } }, a = {}, b = {}; let had = 0, worst = 0, jump = 0, px = null;
  for (let f = 0; f < 28 * 60; f++) { const t = f / 60, n = Math.max(0, Math.floor((t - 0.12 - (f % 37 > 30 ? 0.15 : 0)) * 10)); if (n > had) { extend(g, had, full.slice(had * 4, n * 4)); had = n; }
    poseLive(g, t, a); pose({ p: full, t: 99 }, t, b); worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); if (px) jump = Math.max(jump, Math.hypot(a.x - px.x, a.z - px.z) - Math.hypot(b.x - px.bx, b.z - px.bz)); px = { x: a.x, z: a.z, bx: b.x, bz: b.z }; }
  assert.ok(worst < 4, 'off by ' + worst.toFixed(2)); assert.ok(jump < 0.6, 'jumped ' + jump.toFixed(2));
});
test('on the fallback, one stuck request holds nobody up', async () => {
  const was = globalThis.fetch, wait = ms => new Promise(r => setTimeout(r, ms)); let stick = null, stuck = 0;
  globalThis.fetch = async (u, o) => { if (stick === JSON.parse(o.body).op) { stick = null; stuck++; await wait(4000); } return race(new Request('http://x' + u, { method: 'POST', body: o.body })); };
  let host = null; const heard = [], back = [], door = await openDoor(l => { host = l; l.hear = m => heard.push([m, performance.now()]); }, () => {}), guest = await knock(door.code, { relay: true }); guest.hear = m => back.push([m, performance.now()]);
  for (let i = 0; i < 40 && !host; i++) await wait(100); assert.ok(host, 'got in');
  const sent = []; for (let n = 0; n < 50; n++) { if (n === 10) stick = 'box'; if (n === 25) stick = 'doors'; sent.push(performance.now()); guest.send(n); host.send(n); await wait(100); } await wait(1500); globalThis.fetch = async () => new Response('{"error":"over"}', { status: 404 }); guest.close(); door.close();
  await wait(700); globalThis.fetch = was; assert.equal(stuck, 2);
  for (const [who, got] of [['host', heard], ['guest', back]]) { assert.deepEqual(got.map(e => e[0]), sent.map((_, i) => i), who + ': all of it, once, in order'); const late = Math.max(...got.map(([n, t]) => t - sent[n])); assert.ok(late < 2300, `${who} heard something ${late.toFixed(0)} ms late`); }
});
