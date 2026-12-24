/* The leaderboard function, against a pretend Netlify Blobs store. And the
   runs behind the times: saved, fetched, and raced. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store, state } from './blobs.mjs';
import { stageById } from '../js/stages.js';
import { Sim, autopilot } from '../js/sim.js';
import { autoField, pack, pose, standings, unpack } from '../js/race.js';

const { default: times } = await import('../netlify/functions/times.mjs');
const get = q => times(new Request('https://x/api/times' + q));
const post = (q, b) => times(new Request('https://x/api/times' + q, { method: 'POST', body: JSON.stringify(b) }));
const list = r => r.json();

test('a time is kept, and read back fastest first', async () => {
  for (const [name, time] of [['BBB', 61.5], ['AAA', 58.25], ['CCC', 70]]) assert.equal((await post('?board=3', { name, time, rig: 'van', stage: 'downtown', when: 1 })).status, 200);
  assert.deepEqual((await list(await get('?board=3'))).map(e => e.name), ['AAA', 'BBB', 'CCC']);
});
test('nonsense is refused', async () => {
  for (const b of [{ stage: 'moon' }, { rig: 'tank' }, { time: 3 }, { time: 'fast' }]) assert.equal((await post('?board=3', { name: 'ZZZ', time: 60, rig: 'van', stage: 'yard', ...b })).status, 400, JSON.stringify(b));
});
test("only ten are kept for a stage and rig, and one stage doesn't push out another", async () => {
  for (let i = 0; i < 15; i++) await post('?board=3', { name: 'YYY', time: 40 + i, rig: 'van', stage: 'yard' });
  const all = await list(await get('?board=3'));
  assert.equal(all.filter(e => e.stage === 'yard').length, 10); assert.equal(all.filter(e => e.stage === 'downtown').length, 3);
});
test('the old game\'s board is separate', async () => { assert.equal((await list(await get(''))).length, 0); });
test('a page from before the boost fix posts to its own board, not this one', async () => { const n = (await list(await get('?board=3'))).length; assert.equal((await post('?board=2', { name: 'OLD', time: 40, rig: 'van', stage: 'yard' })).status, 200); assert.equal((await list(await get('?board=3'))).length, n); assert.equal((await list(await get('?board=2'))).length, 1); });
test('a store that is down says so instead of answering with an empty board', async () => { state.down = true; assert.equal((await get('?board=3')).status, 503); assert.equal((await post('?board=3', { name: 'AAA', time: 60, rig: 'van', stage: 'yard' })).status, 503); state.down = false; });

/* ── ghosts ── */
const drive = (id, rig, skill) => { const sim = new Sim(stageById(id), { mode: 'trial', rig }), p = []; while (sim.state === 'racing') { sim.step(autopilot(sim, skill)); sim.events.length = 0; if (sim.t * 10 >= p.length / 4) p.push(...[sim.car.x, sim.car.y, sim.car.z, sim.car.yaw].map(v => Math.round(v * 100) + 0)); } return { t: Math.round(sim.t * 1000) / 1000, g: sim.gates.map(g => g.t), p, sim }; };
const who = c => c.repeat(32);
const send = (name, r, w, over = {}) => post('?board=3', { name, time: r.t, rig: 'boxtruck', stage: 'storm', who: w, ghost: pack(r), ...over });
const storm = async () => (await list(await get('?board=3'))).filter(e => e.stage === 'storm');
const [fast, slow] = [0.95, 0.7].map(k => drive('storm', 'boxtruck', k)).sort((a, b) => a.t - b.t);

test('a run comes back exactly as it was driven, and ends at the line', async () => {
  assert.equal((await send('KAT', fast, who('a'))).status, 200);
  const [row] = await storm(); assert.ok(row.ghost); assert.equal(row.who, undefined, 'the browser id stays on the server');
  const r = await get('?board=3&ghost=' + row.id), body = await r.text(), run = unpack(JSON.parse(body));
  assert.deepEqual(run.p, fast.p); assert.ok(body.length < 40000, `${body.length} bytes`); assert.match(r.headers.get('cache-control'), /immutable/);
  const at = {}; assert.equal(pose({ ...run, t: row.time }, 1e3, at), false); assert.ok(Math.hypot(at.x - fast.sim.car.x, at.z - fast.sim.car.z) < 8);
  assert.equal(pose({ ...run, t: row.time }, 5, at), true); assert.ok(Math.abs(at.x - run.p[200] / 100) < 0.01);
});
test('one person holds one place, and only their best run is kept', async () => {
  await send('JCO', slow, who('b')); const before = (await storm()).find(e => e.name === 'JCO').id;
  await send('JCO', fast, who('b')); await send('JCO', slow, who('b'));
  const mine = (await storm()).filter(e => e.name === 'JCO'); assert.equal(mine.length, 1); assert.equal(mine[0].time, fast.t);
  assert.equal((await get('?board=3&ghost=' + before)).status, 404);
  assert.equal([...store.keys()].filter(k => k.startsWith('ghost/')).length, 2, 'nothing left behind');
});
test('a run that is not one is dropped, and the time still counts', async () => {
  const bad = pack(fast), as = { g: bad.g, p: [...bad.p.slice(0, -1), 'x'] };
  for (const [i, ghost] of [undefined, {}, { g: [1], p: [] }, { ...bad, p: bad.p.slice(400) }, as, { g: bad.g.slice().reverse(), p: bad.p }].entries()) { assert.equal((await send('B' + i, fast, who(String(i)), { ghost })).status, 200); assert.equal((await storm()).find(e => e.name === 'B' + i).ghost, false, 'case ' + i); }
  assert.equal((await send('BIG', fast, who('c'), { ghost: { g: [], p: Array(400000).fill(1) } })).status, 413);
  assert.equal((await get('?board=3&ghost=../times-v3')).status, 404);
});
test('you race whoever is just ahead, then just behind, never yourself or anyone twice', () => {
  const row = (id, by, time, rig = 'van', ghost = true) => ({ id, by, time, rig, ghost });
  const rows = [row('1', 'a', 60), row('2', 'b', 65), row('3', 'c', 69), row('4', 'me', 70), row('5', 'd', 71), row('6', 'e', 66, 'van', false), row('7', 'f', 50, 'cart'), row('8', 'c', 69.5, 'cart')];
  const ids = a => a.map(r => r.id).join('');
  assert.equal(ids(autoField(rows, 'van', 70, 'me')), '123'); assert.equal(ids(autoField(rows, 'van', 60.5, 'me')), '123'); assert.equal(ids(autoField(rows, 'van', null, 'me')), '235');
  assert.equal(ids(autoField(rows, 'cart', 70, 'me')), '378'.replace('3', '2').split('').sort((a, b) => rows[a - 1].time - rows[b - 1].time).join('')); assert.equal(autoField([], 'van', null, null).length, 0);
  assert.deepEqual(standings(66, [{ name: 'A', t: 60 }, { name: 'B', t: 66 }]).map(e => e.name), ['A', 'You', 'B']);
});
