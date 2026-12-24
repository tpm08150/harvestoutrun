/* ── Racing other people's runs ───────────────────────────────────────
   A ghost is a run somebody already drove, played back beside yours. Because
   a time trial has the same road and traffic for everybody, that is a fair
   race even though they drove it last Tuesday. No drawing and no network in
   here, so the tests can run it.

   A run is { t, g, p }: the time, the time at each gate, and where the rig was
   ten times a second as x, y, z, yaw in hundredths, all in one flat list.
   ───────────────────────────────────────────────────────────────────── */
export const FIELD = 3;                  // how many are picked for you
export const MOST = 5;                   // how many you can pick yourself
export const COLORS = ['#ffb84d', '#ff7ac0', '#8bff5a', '#c3a6ff', '#ff7a68'];
export const MINE = '#7fd8ff';

/** Each number becomes the change since the last one: about half the size to send. */
export const pack = ({ g, p }) => ({ g: g.map(v => Math.round(v * 1000) / 1000), p: p.map((v, i) => v - (i > 3 ? p[i - 4] : 0)) });
export function unpack(d) {
  if (!d || !Array.isArray(d.g) || !Array.isArray(d.p) || d.p.length < 8 || d.p.length % 4 || ![...d.g, ...d.p].every(Number.isFinite)) return null;
  const p = d.p.slice(); for (let i = 4; i < p.length; i++) p[i] += p[i - 4];
  return { g: d.g, p };
}

/** Who to race if nobody was picked: whoever is just ahead of you, then just
    behind, each person once. Other rigs fill in when yours is a quiet board. */
export function autoField(rows, rig, best, me) {
  const seen = new Set(), near = r => (best == null ? -r.time : r.time < best ? best - r.time : 1e4 + r.time - best), out = [];
  const add = list => { for (const r of list.sort((a, b) => near(a) - near(b))) { const who = r.by || r.id; if (out.length < FIELD && !seen.has(who)) { seen.add(who); out.push(r); } } };
  const can = rows.filter(r => r.ghost && !(me && r.by === me));
  add(can.filter(r => r.rig === rig)); add(can.filter(r => r.rig !== rig));
  return out.sort((a, b) => a.time - b.time);
}

/** Where a ghost is at time t. False once its run is over; it waits at the line. */
export function pose(g, t, out) {
  const p = g.p, end = p.length / 4 - 1, u = Math.min(Math.max(0, t * 10), end), i = Math.min(Math.floor(u), end - 1) * 4, k = u - i / 4, v = j => (p[i + j] + (p[i + 4 + j] - p[i + j]) * k) / 100;
  let d = (p[i + 7] - p[i + 3]) / 100; d = Math.atan2(Math.sin(d), Math.cos(d));
  out.x = v(0); out.y = v(1); out.z = v(2); out.yaw = p[i + 3] / 100 + d * k; return t < g.t;
}

/* Somebody racing you right now: the same recording, still being written. What
   arrives is always a little old, so past its end we carry on the way they were
   going, and when the truth turns up slide over to it instead of jumping. */
const AHEAD = 2, AFAR = 20;              // tenths of a second to guess in a straight line, then along the road
const raw = (g, n, t, o) => {
  if (n < 2) return Object.assign(o, g.start);
  const p = g.p, over = t * 10 - (n - 1);
  if (over <= 0) { pose(g, t, o); return o; }
  const i = (n - 2) * 4, k = Math.min(over, g.road ? AHEAD : 7), v = j => (p[i + 4 + j] + (p[i + 4 + j] - p[i + j]) * k) / 100; let d = (p[i + 7] - p[i + 3]) / 100; d = Math.atan2(Math.sin(d), Math.cos(d));
  o.x = v(0); o.y = v(1); o.z = v(2); o.yaw = p[i + 7] / 100 + d * k;
  if (g.road && over > AHEAD) g.road(o, Math.hypot(p[i + 4] - p[i], p[i + 6] - p[i + 2]) / 100 * Math.min(over - AHEAD, AFAR)); return o;
};
const A = {}, B = {};
export function poseLive(g, t, out) {
  const n = g.p.length / 4, e = g.off ||= { x: 0, y: 0, z: 0, yaw: 0, n, t }; raw(g, n, t, B);
  if (n !== e.n) { raw(g, e.n, t, A); for (const q of ['x', 'y', 'z']) e[q] += A[q] - B[q]; e.yaw += Math.atan2(Math.sin(A.yaw - B.yaw), Math.cos(A.yaw - B.yaw)); e.n = n; if (Math.hypot(e.x, e.z) > 25) e.x = e.y = e.z = e.yaw = 0; }
  const k = Math.exp(-7 * Math.max(0, t - e.t)); e.t = Math.max(e.t, t); for (const q of ['x', 'y', 'z', 'yaw']) { e[q] *= k; out[q] = B[q] + e[q]; }
  return t < g.t;
}
/** Take in a piece of somebody's run. Pieces arrive in order. */
export const extend = (g, i, d) => { if (i * 4 <= g.p.length) for (let j = 0; j < d.length; j++) g.p[i * 4 + j] = d[j]; };

/** The finishing order: you, and everybody you raced. */
export const standings = (time, field) => [{ name: 'You', time, you: true }, ...field.map(g => ({ name: g.name, time: g.t, rig: g.rig, color: g.color }))].sort((a, b) => a.time - b.time || (a.you ? -1 : 1));
export const names = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
