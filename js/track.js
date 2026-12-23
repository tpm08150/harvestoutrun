/* ── The road, as numbers ─────────────────────────────────────────────
   Pure maths, no drawing: the physics, the scenery and the tests all read
   the same track. A stage is a list of sections [length m, turn deg (+ is
   right), rise m, options]; this samples it every DS metres into arrays.

   Positions along it are (s, d): metres from the start, metres right of the
   centre line. World space is y-up, heading 0 looks along +z, and "right"
   is (-cos h, sin h), so a right turn makes the heading smaller.
   ───────────────────────────────────────────────────────────────────── */
export const DS = 2;
const EASE = 0.3;                       // share of a corner spent winding on, and off
const smooth = u => u * u * (3 - 2 * u);
const smoother = u => u * u * u * (u * (u * 6 - 15) + 10);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, p) => a + (b - a) * p;

/** Same seed, same numbers: every racer gets the same traffic and scenery. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const RUNOUT = 110;               // straight, flat road from the end of a stage to its venue
export const SHOULDER = 7;              // metres of verge before the barrier

export function buildTrack(stage) {
  const xs = [0], ys = [0], zs = [0], hs = [0], ks = [], tun = [], gap = [];
  let h = 0, y = 0;
  const marks = [];
  for (const [len, turnDeg, rise, o = {}] of [...stage.sections, [RUNOUT, 0, 0]]) {
    const steps = Math.max(2, Math.round(len / DS));
    const turn = turnDeg * Math.PI / 180;
    const kMax = turn / (len * (1 - EASE));
    const y0 = y, s0 = ks.length * DS;
    for (let i = 0; i < steps; i++) {
      const u = (i + 0.5) / steps;
      const k = kMax * (u < EASE ? smooth(u / EASE) : u > 1 - EASE ? smooth((1 - u) / EASE) : 1);
      h -= k * DS;
      y = y0 + rise * smoother((i + 1) / steps);
      const n = xs.length - 1;
      xs.push(xs[n] + Math.sin(h) * DS);
      zs.push(zs[n] + Math.cos(h) * DS);
      ys.push(y); hs.push(h); ks.push(k);
      tun.push(o.tunnel ? 1 : 0); gap.push(0);
    }
    marks.push({ s: s0, len: steps * DS, turn: turnDeg, o });
  }
  ks.push(0); tun.push(tun.at(-1)); gap.push(0);

  const n = xs.length, L = (n - 1) * DS, road = L - RUNOUT;
  const t = {
    n, len: L, road, finish: road - 40,       // the race is over at `finish`; scenery and traffic stop at `road`
    half: stage.half, lim: stage.half + SHOULDER, marks,
    x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs),
    h: Float32Array.from(hs), k: Float32Array.from(ks),
    bank: new Float32Array(n), tunnel: Uint8Array.from(tun), gap: Uint8Array.from(gap),
    ramps: [],
  };
  for (let i = 0; i < n; i++) t.bank[i] = clamp(t.k[i] * 9, -0.09, 0.09);

  // Ramps. A `gap` ramp is the full width of the road with a hole after it.
  for (const r of stage.ramps || []) {
    t.ramps.push({ s: r.s, len: r.len || 16, h: r.h || 2, d: r.d || 0, w: r.w || t.lim * 2, gap: r.gap || 0 });
    if (r.gap) {
      const a = Math.ceil((r.s + (r.len || 16)) / DS), b = Math.floor((r.s + (r.len || 16) + r.gap) / DS);
      for (let i = a; i <= b; i++) t.gap[i] = 1;
    }
  }
  return t;
}

/** Index and fraction of the sample at s. */
function at(t, s) {
  const f = clamp(s / DS, 0, t.n - 1.001);
  const i = f | 0;
  return [i, f - i];
}
export const sample = (t, arr, s) => { const [i, p] = at(t, s); return arr[i] + (arr[i + 1] - arr[i]) * p; };

/** Height of whatever you would be driving on at (s, d). */
export function surfaceY(t, s, d) {
  const [i, p] = at(t, s);
  if (t.gap[i]) return t.y[i] - 60;
  let y = t.y[i] + (t.y[i + 1] - t.y[i]) * p;
  y -= (t.bank[i] + (t.bank[i + 1] - t.bank[i]) * p) * d;
  const out = Math.abs(d) - t.half;
  if (out > 0) y -= Math.min(out * 0.05, 0.35);
  for (const r of t.ramps) {
    if (s < r.s || s > r.s + r.len || Math.abs(d - r.d) > r.w / 2) continue;
    const u = (s - r.s) / r.len;
    const side = r.gap ? 1 : clamp((r.w / 2 - Math.abs(d - r.d)) / 0.9, 0, 1);
    y += r.h * u * (0.45 + 0.55 * u) * side;   // gentle toe, then a proper lip
  }
  return y;
}

/** World position of (s, d), written into out {x,y,z,h}. */
export function place(t, s, d, out = {}) {
  const [i, p] = at(t, s);
  const h = t.h[i] + (t.h[i + 1] - t.h[i]) * p;
  out.x = t.x[i] + (t.x[i + 1] - t.x[i]) * p - Math.cos(h) * d;
  out.z = t.z[i] + (t.z[i + 1] - t.z[i]) * p + Math.sin(h) * d;
  out.y = surfaceY(t, s, d);
  out.h = h;
  return out;
}

/** (x, z) back to (s, d). `hint` is the sample it was near last time. */
export function locate(t, x, z, hint, out = {}) {
  // Each sample owns a plane across the road. Between two of them, s is how far
  // the point is from one plane to the next, so it runs on smoothly however far
  // out you are. ⚠️ Testing against one plane plus DS leaves a wedge on the
  // outside of every bend that belongs to neither sample, and the answer flips
  // back and forth in it.
  let i = clamp(hint | 0, 0, t.n - 2);
  const plane = j => (x - t.x[j]) * Math.sin(t.h[j]) + (z - t.z[j]) * Math.cos(t.h[j]);
  let a0 = plane(i), a1 = plane(i + 1);
  for (let c = 0; c < 400; c++) {
    if (a1 >= 0 && i < t.n - 2) { i++; a0 = a1; a1 = plane(i + 1); }
    else if (a0 < 0 && i > 0) { i--; a1 = a0; a0 = plane(i); }
    else break;
  }
  const p = clamp(a0 / Math.max(1e-6, a0 - a1), 0, 1);
  const h = t.h[i] + (t.h[i + 1] - t.h[i]) * p;
  const cx = t.x[i] + (t.x[i + 1] - t.x[i]) * p, cz = t.z[i] + (t.z[i + 1] - t.z[i]) * p;
  out.i = i; out.s = (i + p) * DS; out.h = h;
  out.d = -(x - cx) * Math.cos(h) + (z - cz) * Math.sin(h);
  return out;
}

/** Nearest approach between two parts of the road that aren't neighbours. */
export function selfClearance(t, apart = 260) {
  let best = Infinity, where = null;
  const k = Math.round(apart / DS);
  for (let i = 0; i < t.n; i += 4) for (let j = i + k; j < t.n; j += 4) {
    const q = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]);
    if (q < best) { best = q; where = [i * DS, j * DS]; }
  }
  return { best, where };
}
