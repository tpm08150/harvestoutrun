/* The leaderboard function, against a pretend Netlify Blobs store. The real
   package is swapped out on the way in, so nothing needs installing. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const store = new Map(); let down = false;
const up = () => { if (down) throw new Error('store is down'); };
globalThis.fakeBlobs = () => ({
  get: async k => { up(); return store.has(k) ? JSON.parse(store.get(k)) : null; },
  setJSON: async (k, v) => { up(); store.set(k, JSON.stringify(v)); },
});
registerHooks({ resolve: (id, ctx, next) => (id === '@netlify/blobs' ? { url: 'data:text/javascript,export const getStore = globalThis.fakeBlobs', shortCircuit: true } : next(id, ctx)) });
const { default: times } = await import('../netlify/functions/times.mjs');
const get = q => times(new Request('https://x/api/times' + q));
const post = (q, b) => times(new Request('https://x/api/times' + q, { method: 'POST', body: JSON.stringify(b) }));
const list = r => r.json();

test('a time is kept, and read back fastest first', async () => {
  for (const [name, time] of [['BBB', 61.5], ['AAA', 58.25], ['CCC', 70]]) assert.equal((await post('?board=2', { name, time, rig: 'van', stage: 'downtown', when: 1 })).status, 200);
  assert.deepEqual((await list(await get('?board=2'))).map(e => e.name), ['AAA', 'BBB', 'CCC']);
});
test('nonsense is refused', async () => {
  for (const b of [{ stage: 'moon' }, { rig: 'tank' }, { time: 3 }, { time: 'fast' }]) assert.equal((await post('?board=2', { name: 'ZZZ', time: 60, rig: 'van', stage: 'yard', ...b })).status, 400, JSON.stringify(b));
});
test("only ten are kept for a stage and rig, and one stage doesn't push out another", async () => {
  for (let i = 0; i < 15; i++) await post('?board=2', { name: 'YYY', time: 40 + i, rig: 'van', stage: 'yard' });
  const all = await list(await get('?board=2'));
  assert.equal(all.filter(e => e.stage === 'yard').length, 10); assert.equal(all.filter(e => e.stage === 'downtown').length, 3);
});
test('the old game\'s board is separate', async () => { assert.equal((await list(await get(''))).length, 0); });
test('a store that is down says so instead of answering with an empty board', async () => { down = true; assert.equal((await get('?board=2')).status, 503); assert.equal((await post('?board=2', { name: 'AAA', time: 60, rig: 'van', stage: 'yard' })).status, 503); down = false; });
