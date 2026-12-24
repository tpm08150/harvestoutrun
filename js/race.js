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

/** The finishing order: you, and everybody you raced. */
export const standings = (time, field) => [{ name: 'You', time, you: true }, ...field.map(g => ({ name: g.name, time: g.t, rig: g.rig, color: g.color }))].sort((a, b) => a.time - b.time || (a.you ? -1 : 1));
export const names = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
