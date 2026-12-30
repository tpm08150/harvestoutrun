/* The link somebody sends to get people in is the game's page with ?race=CODE
   on the end. Messages and Slack read the page without running it, so the
   invitation has to be in it before it leaves Netlify. Only the two lines they
   show are changed; if this ever fails, the page goes out as it is. */
export const codeIn = url => { const c = new URL(url).searchParams.get('race') || ''; return /^[a-z]{4}$/i.test(c) ? c.toUpperCase() : ''; };
export function invite(html, code) {
  const put = (h, k, text) => h.replace(new RegExp(`(<meta property="og:${k}" content=")[^"]*`), (_, a) => a + text);
  return put(put(html, 'title', `Join my Harvest Out Run race: room ${code}`), 'description', 'Open the link, type your name and press Join. Up to six of us can race.');
}
export default async (req, context) => {
  const code = codeIn(req.url); if (!code) return;
  const r = await context.next(); if (r.status !== 200 || !(r.headers.get('content-type') || '').includes('text/html')) return r;
  const h = new Headers(r.headers); for (const k of ['content-length', 'content-encoding', 'etag']) h.delete(k); return new Response(invite(await r.text(), code), { status: 200, headers: h });
};
export const config = { path: '/', method: 'GET', onError: 'bypass' };
