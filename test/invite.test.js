/* What a link to the game says in Messages. */
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import run, { codeIn } from '../netlify/edge-functions/invite.js';
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), og = (h, k) => h.match(new RegExp(`og:${k}" content="([^"]*)"`))?.[1];
const next = () => new Response(page, { headers: { 'content-type': 'text/html; charset=UTF-8', etag: '"x"' } });
test('a room link is an invitation with the code in it, and nothing else on the page changes', async () => {
  const r = await run(new Request('https://x.test/?race=zpzv'), { next }), h = await r.text();
  assert.equal(og(h, 'title'), 'Join my Harvest Out Run race: room ZPZV'); assert.match(og(h, 'description'), /press Join/); assert.equal(r.headers.get('etag'), null);
  const plain = s => s.replace(/(og:(title|description)" content=")[^"]*/g, '$1'); assert.equal(plain(h), plain(page));
});
test('the plain link, or something that isn\'t a code, is left alone', async () => {
  for (const q of ['', '?race=', '?race=ABC', '?race=ABCDE', '?race=%22%3E%3Cb']) { assert.equal(codeIn(`https://x.test/${q}`), ''); assert.equal(await run(new Request(`https://x.test/${q}`), { next }), undefined); }
});
test('a page that didn\'t come back is passed on as it is', async () => { const r = new Response('no', { status: 500 }); assert.equal(await run(new Request('https://x.test/?race=ABCD'), { next: () => r }), r); });
test('the picture is there', () => assert.ok(existsSync(new URL('..' + new URL(og(page, 'image')).pathname, import.meta.url))));
