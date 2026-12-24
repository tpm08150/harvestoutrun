/* A pretend Netlify Blobs store. The real package is swapped out on the way
   in, so nothing needs installing. Import this before times.mjs. */
import { registerHooks } from 'node:module';
export const store = new Map();
export const state = { down: false };
const up = () => { if (state.down) throw new Error('store is down'); };
globalThis.fakeBlobs = () => ({
  get: async k => { up(); return store.has(k) ? JSON.parse(store.get(k)) : null; },
  setJSON: async (k, v) => { up(); store.set(k, JSON.stringify(v)); },
  delete: async k => { up(); store.delete(k); },
});
registerHooks({ resolve: (id, ctx, next) => (id === '@netlify/blobs' ? { url: 'data:text/javascript,export const getStore = globalThis.fakeBlobs', shortCircuit: true } : next(id, ctx)) });
