/* ── The vehicles, as shapes ──────────────────────────────────────────
   build(kind, tint) hands back a group with the moving bits named: `body`
   (leans and pitches), `fronts` (steer and roll), `rear` (rolls), `tails`
   (swap to the bright material under braking). Geometry is made once per
   kind and shared by every copy on the road.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { Kit, sign } from './kit.js';

const RUBBER = '#0e1013', RIM = '#b9c0cc', GLASS = '#1a2c3a', DARK = '#1b2027', STEEL = '#8b94a3';
const TINT = '#ffffff';                   // stands in for the paint colour, set per copy

function wheel(r, w) {
  const k = new Kit();
  k.cyl('matte', r, r, w, RUBBER, { rz: Math.PI / 2 }, 18);
  k.cyl('metal', r * 0.6, r * 0.6, w + 0.03, RIM, { rz: Math.PI / 2 }, 12);
  k.cyl('matte', r * 0.2, r * 0.2, w + 0.06, DARK, { rz: Math.PI / 2 }, 8);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.box('matte', w + 0.045, r * 0.2, r * 0.14, DARK, { y: Math.cos(a) * r * 0.4, z: Math.sin(a) * r * 0.4, rx: a }); }
  return k;
}
function driver(k, x, y, z, vest = '#ff7a1a') {
  k.box('matte', 0.46, 0.58, 0.28, vest, { x, y: y + 0.3, z });
  k.box('dim', 0.48, 0.07, 0.3, '#e8f27a', { x, y: y + 0.28, z });
  k.ball('matte', 0.15, '#c98f6b', { x, y: y + 0.76, z }, 2);
  k.cyl('paint', 0.17, 0.19, 0.12, '#f4f6f8', { x, y: y + 0.88, z });
  k.cyl('paint', 0.24, 0.24, 0.025, '#f4f6f8', { x, y: y + 0.83, z: z + 0.03 });
  for (const s of [-1, 1]) {
    k.bar('matte', [x + s * 0.24, y + 0.5, z], [x + s * 0.2, y + 0.3, z + 0.42], 0.065, vest);
    k.bar('matte', [x + s * 0.12, y + 0.04, z], [x + s * 0.13, y, z + 0.42], 0.09, '#26303d');
  }
}
const lamps = (k, w, y, z, zt, yt = y, s = 1) => {
  for (const q of [-1, 1]) {
    k.box('head', 0.3 * s, 0.16 * s, 0.06, '#fff2cf', { x: q * (w / 2 - 0.28), y, z });
    k.box('tail', 0.24 * s, 0.2 * s, 0.05, '#ff1e12', { x: q * (w / 2 - 0.2), y: yt, z: zt });
  }
};

/* Each: draw the body into k, and say where the wheels go. */
const SHAPES = {
  car(k) {
    k.slab('tint', [[-2.2, 0.38], [2.15, 0.38], [2.2, 0.72], [1.95, 0.86], [0.95, 0.96], [-2.05, 1.02], [-2.2, 0.85]], 1.86, TINT, { bev: 0.1 });
    k.slab('glass', [[-1.75, 0.95], [1.0, 0.93], [0.25, 1.42], [-1.05, 1.46]], 1.6, GLASS, { bev: 0.06 });
    k.slab('tint', [[-1.12, 1.4], [0.24, 1.38], [0.1, 1.5], [-0.95, 1.52]], 1.56, TINT, { bev: 0.05 });
    k.box('matte', 1.7, 0.2, 0.1, DARK, { y: 0.5, z: 2.2 }); k.box('matte', 1.7, 0.2, 0.1, DARK, { y: 0.5, z: -2.2 });
    lamps(k, 1.86, 0.74, 2.14, -2.2, 0.82);
    return { r: 0.34, w: 0.24, x: 0.84, f: 1.36, b: -1.36 };
  },
  taxi(k) {
    const o = SHAPES.car(k);
    k.box('glow', 0.7, 0.2, 0.26, '#ffd24a', { y: 1.63, z: -0.4 });
    for (let i = -5; i < 6; i++) if (i % 2) k.box('matte', 1.88, 0.1, 0.16, '#111', { y: 0.78, z: i * 0.3 });
    return o;
  },
  van(k) {
    k.slab('tint', [[-2.6, 0.42], [2.5, 0.42], [2.6, 0.62], [2.55, 1.05], [1.75, 1.28], [1.0, 2.2], [0.7, 2.32], [-2.5, 2.36], [-2.6, 2.2]], 1.98, TINT, { bev: 0.12 });
    k.slab('glass', [[1.62, 1.32], [1.82, 1.32], [1.12, 2.12], [0.98, 2.12]], 1.72, GLASS, { bev: 0.02 });
    k.slab('glass', [[0.35, 1.34], [1.5, 1.3], [0.92, 2.02], [0.35, 2.02]], 2.02, GLASS, { bev: 0.02 });
    k.box('glass', 0.72, 0.55, 0.05, GLASS, { x: -0.45, y: 1.75, z: -2.6 }); k.box('glass', 0.72, 0.55, 0.05, GLASS, { x: 0.45, y: 1.75, z: -2.6 });
    k.box('matte', 0.03, 1.7, 0.05, DARK, { y: 1.35, z: -2.62 });
    k.box('matte', 1.9, 0.2, 0.16, DARK, { y: 0.5, z: 2.58 }); k.box('matte', 1.9, 0.2, 0.18, DARK, { y: 0.48, z: -2.62 });
    k.box('dim', 2.01, 0.13, 3.0, '#5fbf3a', { y: 0.98, z: -0.8 });
    for (const x of [-0.6, 0.6]) k.bar('metal', [x, 2.52, -2.2], [x, 2.52, 0.4], 0.035, STEEL);
    for (const z of [-2, -1, 0.1]) k.bar('metal', [-0.8, 2.5, z], [0.8, 2.5, z], 0.03, STEEL);
    for (const x of [-0.3, 0]) k.bar('metal', [x, 2.6, -2.4], [x, 2.6, 0.7], 0.04, '#c9a24b');
    for (const s of [-1, 1]) k.box('matte', 0.24, 0.3, 0.12, DARK, { x: s * 1.12, y: 1.5, z: 1.55 });
    lamps(k, 1.98, 0.86, 2.55, -2.62, 1.05, 1.1);
    return { r: 0.38, w: 0.28, x: 0.88, f: 1.72, b: -1.62, logo: [[1.02, 1.62, -1.15, 2.4, 0.62, 1], [-1.02, 1.62, -1.15, 2.4, 0.62, -1]] };
  },
  boxtruck(k) {
    k.slab('tint', [[1.6, 0.6], [3.6, 0.6], [3.7, 0.9], [3.6, 1.45], [2.95, 1.6], [2.55, 2.55], [1.6, 2.6]], 2.2, TINT, { bev: 0.12 });
    k.slab('glass', [[2.78, 1.66], [2.98, 1.66], [2.66, 2.4], [2.5, 2.4]], 1.95, GLASS, { bev: 0.02 });
    k.slab('glass', [[1.95, 1.62], [2.72, 1.62], [2.42, 2.35], [1.95, 2.35]], 2.24, GLASS, { bev: 0.02 });
    k.box('paint', 2.42, 2.65, 5.2, '#f1f4f7', { y: 2.2, z: -1.05 });
    k.box('metal', 2.46, 0.09, 5.24, STEEL, { y: 3.52, z: -1.05 }); k.box('metal', 2.46, 0.12, 5.24, STEEL, { y: 0.88, z: -1.05 });
    for (const s of [-1, 1]) { k.box('metal', 0.08, 2.66, 0.08, STEEL, { x: s * 1.2, y: 2.2, z: -3.66 }); k.box('matte', 0.2, 0.42, 0.14, DARK, { x: s * 1.28, y: 1.85, z: 2.62 }); }
    for (let i = 0; i < 7; i++) k.box('metal', 2.2, 0.03, 0.05, '#aab2be', { y: 1.15 + i * 0.35, z: -3.67 });
    k.box('metal', 2.2, 0.75, 0.07, '#c3cad4', { y: 1.32, z: -3.72 });
    k.box('dim', 2.44, 0.16, 5.22, '#5fbf3a', { y: 1.12, z: -1.05 });
    k.box('matte', 2.2, 0.26, 0.2, DARK, { y: 0.62, z: 3.68 }); k.box('matte', 1.5, 0.4, 0.1, DARK, { y: 1.12, z: 3.7 });
    k.box('matte', 1.0, 0.25, 6.6, '#15181d', { y: 0.66, z: -0.2 }); k.box('metal', 2.2, 0.14, 0.12, STEEL, { y: 0.5, z: -3.7 });
    for (const x of [-0.8, 0, 0.8]) { k.box('glow', 0.16, 0.07, 0.06, '#ff9a1e', { x, y: 2.68, z: 2.35 }); k.box('tail', 0.16, 0.07, 0.05, '#ff1e12', { x, y: 3.5, z: -3.68 }); }
    lamps(k, 2.2, 0.98, 3.68, -3.72, 0.72, 1.15);
    return { r: 0.48, w: 0.34, x: 0.98, f: 2.65, b: -2.1, dual: true,
      logo: [[1.23, 2.45, -1.05, 4.2, 1.05, 1], [-1.23, 2.45, -1.05, 4.2, 1.05, -1], [0, 2.75, -3.7, 1.9, 0.5, 0]] };
  },
  blackout(k) {
    k.slab('tint', [[1.2, 0.5], [3.1, 0.5], [3.2, 0.8], [2.9, 1.3], [2.3, 1.42], [1.75, 2.3], [1.2, 2.36]], 2.16, TINT, { bev: 0.14 });
    k.slab('glass', [[2.2, 1.48], [2.4, 1.48], [1.9, 2.16], [1.72, 2.16]], 1.9, '#3a0d12', { bev: 0.02 });
    k.slab('tint', [[-3.2, 0.72], [1.1, 0.72], [1.1, 2.62], [0.6, 2.9], [-3.0, 3.0], [-3.2, 2.8]], 2.3, TINT, { bev: 0.12 });
    k.box('glow', 2.33, 0.06, 4.2, '#ff2436', { y: 1.0, z: -1.05 }); k.box('glow', 0.05, 0.05, 4.1, '#ff2436', { x: 1.0, y: 3.02, z: -1.1 }); k.box('glow', 0.05, 0.05, 4.1, '#ff2436', { x: -1.0, y: 3.02, z: -1.1 });
    k.slab('matte', [[2.6, 0.32], [3.35, 0.32], [3.3, 0.46], [2.6, 0.5]], 2.3, DARK, { bev: 0.03 });
    k.box('matte', 2.3, 0.08, 0.5, DARK, { y: 3.3, z: -2.95 }); for (const s of [-1, 1]) k.box('matte', 0.06, 0.34, 0.4, DARK, { x: s * 0.9, y: 3.12, z: -2.95 });
    for (const s of [-1, 1]) { k.box('head', 0.52, 0.08, 0.06, '#ff4a4a', { x: s * 0.72, y: 0.98, z: 3.08 }); k.cyl('metal', 0.09, 0.09, 1.3, STEEL, { x: s * 1.12, y: 0.5, z: -0.5, rx: Math.PI / 2 }); }
    k.box('tail', 2.0, 0.09, 0.05, '#ff1e12', { y: 1.2, z: -3.22 });
    return { r: 0.46, w: 0.36, x: 0.96, f: 2.1, b: -2.1, dual: true, dark: true,
      logo: [[1.17, 1.9, -1.05, 3.4, 0.85, 1], [-1.17, 1.9, -1.05, 3.4, 0.85, -1], [0, 2.1, -3.22, 1.9, 0.48, 0]] };
  },
  bus(k) {
    k.slab('tint', [[-5.4, 0.5], [5.4, 0.5], [5.5, 1.2], [5.35, 2.9], [5.1, 3.05], [-5.4, 3.05]], 2.55, TINT, { bev: 0.14 });
    k.box('glass', 2.58, 0.95, 9.2, GLASS, { y: 2.12, z: -0.3 }); k.box('glass', 2.2, 1.3, 0.1, GLASS, { y: 2.05, z: 5.42 });
    for (let z = -4.6; z < 4.6; z += 1.5) k.box('tint', 2.6, 1.0, 0.12, TINT, { y: 2.12, z });
    k.box('glow', 1.5, 0.24, 0.08, '#ffb347', { y: 2.86, z: 5.42 }); k.box('matte', 2.2, 0.4, 3, DARK, { y: 3.2, z: -2 });
    lamps(k, 2.55, 0.86, 5.46, -5.44, 1.1, 1.2);
    return { r: 0.5, w: 0.34, x: 1.08, f: 3.6, b: -3.2, dual: true };
  },
  tractor(k) {
    k.slab('tint', [[-0.4, 0.95], [2.1, 0.95], [2.15, 1.6], [-0.4, 1.75]], 0.9, TINT, { bev: 0.08 });
    k.box('glass', 1.3, 1.2, 1.3, GLASS, { y: 2.2, z: -0.9 }); k.box('tint', 1.5, 0.12, 1.6, TINT, { y: 2.86, z: -0.9 });
    k.box('matte', 1.2, 0.7, 1.7, DARK, { y: 1.2, z: -1.0 }); k.cyl('metal', 0.06, 0.06, 1.1, DARK, { x: 0.3, y: 2.2, z: 1.2 });
    for (const s of [-1, 1]) k.slab('tint', [[-1.95, 1.75], [-0.1, 1.75], [-0.4, 1.95], [-1.6, 1.95]], 0.55, TINT, { x: s * 0.95, bev: 0.04 });
    k.box('glow', 0.18, 0.18, 0.18, '#ff9a1e', { y: 3.0, z: -1.4 }); lamps(k, 1.0, 1.4, 2.18, -1.9, 1.5);
    return { r: 0.5, w: 0.34, x: 0.72, f: 1.45, b: -1.0, rb: 0.86, xb: 0.98, wb: 0.5 };
  },
  forklift(k) {
    k.slab('tint', [[-1.25, 0.35], [0.95, 0.35], [0.95, 0.75], [0.5, 0.95], [-0.2, 0.95], [-0.35, 1.3], [-1.2, 1.35], [-1.3, 1.1]], 1.25, TINT, { bev: 0.1 });
    k.slab('matte', [[-1.42, 0.4], [-1.15, 0.4], [-1.15, 1.28], [-1.34, 1.2]], 1.2, DARK, { bev: 0.08 });
    for (const s of [-1, 1]) {
      k.bar('matte', [s * 0.55, 0.9, 0.55], [s * 0.5, 2.25, 0.3], 0.05, DARK); k.bar('matte', [s * 0.55, 1.3, -0.95], [s * 0.5, 2.25, -0.75], 0.05, DARK);
      k.box('metal', 0.12, 2.5, 0.16, '#5a6472', { x: s * 0.36, y: 1.5, z: 1.12 });
      k.box('metal', 0.12, 0.06, 1.25, '#3a424d', { x: s * 0.3, y: 0.24, z: 1.85 });
    }
    for (let i = 0; i < 5; i++) k.box('matte', 1.1, 0.05, 0.07, DARK, { y: 2.28, z: -0.75 + i * 0.27 });
    k.box('metal', 0.9, 0.12, 0.14, '#5a6472', { y: 2.72, z: 1.12 }); k.box('metal', 0.95, 0.6, 0.06, '#3a424d', { y: 0.62, z: 1.24 });
    // What it's carrying, so it reads as working for a living.
    k.box('matte', 1.0, 0.1, 1.0, '#9a6b3c', { y: 0.33, z: 1.9 }); k.box('matte', 0.92, 0.62, 0.9, '#20262f', { y: 0.7, z: 1.9 });
    for (const y of [0.42, 0.98]) k.box('metal', 0.95, 0.05, 0.93, STEEL, { y, z: 1.9 }); k.box('dim', 0.5, 0.16, 0.94, '#5fbf3a', { y: 0.7, z: 1.9 });
    k.box('glow', 0.16, 0.16, 0.16, '#ff9a1e', { y: 2.42, z: -0.7 }); driver(k, 0, 1.0, -0.15);
    for (const s of [-1, 1]) { k.box('head', 0.16, 0.16, 0.06, '#fff2cf', { x: s * 0.5, y: 2.12, z: 0.45 }); k.box('tail', 0.18, 0.14, 0.05, '#ff1e12', { x: s * 0.46, y: 1.12, z: -1.36 }); }
    return { r: 0.34, w: 0.28, x: 0.62, f: 0.62, b: -0.85, rb: 0.28 };
  },
  scissor(k) {
    k.slab('tint', [[-1.35, 0.32], [1.35, 0.32], [1.35, 0.85], [-1.35, 0.85]], 1.15, TINT, { bev: 0.06 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = 0.9 + i * 0.32; k.bar('metal', [s * 0.4, y, -1.05], [s * 0.4, y + 0.32, 1.05], 0.05, '#6c7684'); k.bar('metal', [s * 0.4, y + 0.32, -1.05], [s * 0.4, y, 1.05], 0.05, '#6c7684');
    }
    k.box('tint', 1.3, 0.12, 2.7, TINT, { y: 1.93 });
    for (const y of [2.4, 2.9]) { for (const s of [-1, 1]) k.bar('metal', [s * 0.62, y, -1.32], [s * 0.62, y, 1.32], 0.035, '#e8a020'); for (const z of [-1.32, 1.32]) k.bar('metal', [-0.62, y, z], [0.62, y, z], 0.035, '#e8a020'); }
    for (const s of [-1, 1]) for (const z of [-1.32, 0, 1.32]) k.bar('metal', [s * 0.62, 1.95, z], [s * 0.62, 2.9, z], 0.035, '#e8a020');
    k.box('matte', 0.4, 0.28, 0.2, DARK, { y: 2.8, z: 1.2 }); k.box('glow', 0.14, 0.14, 0.14, '#ff9a1e', { x: 0.45, y: 0.95, z: -1.2 }); driver(k, 0, 2.05, 0.55);
    lamps(k, 1.15, 0.6, 1.37, -1.37);
    return { r: 0.32, w: 0.26, x: 0.6, f: 0.95, b: -0.95 };
  },
  cart(k) {
    k.slab('tint', [[-1.15, 0.36], [1.1, 0.36], [1.22, 0.6], [1.0, 0.95], [0.62, 1.0], [0.55, 0.5], [-0.25, 0.5], [-0.3, 0.82], [-1.15, 0.86]], 1.2, TINT, { bev: 0.07 });
    k.box('matte', 1.1, 0.14, 0.5, '#e9e4d6', { y: 0.92, z: -0.5 }); k.box('matte', 1.1, 0.5, 0.12, '#e9e4d6', { y: 1.2, z: -0.78, rx: -0.12 });
    for (const s of [-1, 1]) { k.bar('metal', [s * 0.55, 0.9, 0.8], [s * 0.52, 1.95, 0.5], 0.03, STEEL); k.bar('metal', [s * 0.55, 0.85, -1.05], [s * 0.52, 1.95, -0.9], 0.03, STEEL); }
    k.slab('paint', [[-1.1, 1.95], [0.7, 1.95], [0.62, 2.05], [-1.0, 2.07]], 1.3, '#f1f4f7', { bev: 0.03 });
    k.box('matte', 0.5, 0.4, 0.34, '#20262f', { x: -0.28, y: 1.08, z: -1.02 }); k.box('metal', 0.5, 0.36, 0.34, STEEL, { x: 0.28, y: 1.06, z: -1.02 });
    k.box('glow', 0.14, 0.12, 0.14, '#ff9a1e', { y: 2.14, z: -0.8 }); driver(k, -0.24, 0.95, -0.42); lamps(k, 1.2, 0.72, 1.18, -1.17, 0.66, 0.8);
    return { r: 0.27, w: 0.2, x: 0.54, f: 0.8, b: -0.8 };
  },
};

export const PAINT = { forklift: '#e8a020', scissor: '#2fae7c', van: '#e6ebf0', boxtruck: '#2f6fd0', cart: '#5fbf3a', blackout: '#0d0e12' };
const STREET = ['#b8392f', '#2f5fa8', '#d9dde2', '#3b4048', '#6d7f5a', '#a88b5c', '#7a2f4d', '#4d8f9c'];
const FARM = ['#2f7d32', '#b23c2a'];
const cache = {};
let logoOurs, logoTheirs;

export function build(kind, mats, { tint = null, seed = 0 } = {}) {
  let c = cache[kind];
  if (!c) {
    const k = new Kit(), at = SHAPES[kind](k);
    const f = wheel(at.r, at.w).build(), rk = new Kit(), rb = at.rb || at.r, wb = at.wb || at.w, xb = at.xb || at.x;
    for (const s of [-1, 1]) for (const d of at.dual ? [0, 1] : [0]) {
      const w = wheel(rb, wb);
      for (const [m, list] of Object.entries(w.parts)) for (const [g, mm, co] of list) (rk.parts[m] ||= []).push([g, new THREE.Matrix4().makeTranslation(s * (xb - d * (wb + 0.03)), 0, 0).multiply(mm), co]);
    }
    c = cache[kind] = { body: k.build(), front: f, rear: rk.build(), at };
  }
  const { at } = c, group = new THREE.Group(), body = new THREE.Group(), tails = [];
  const paint = tint || PAINT[kind] || (kind === 'taxi' ? '#f0b41e' : kind === 'bus' ? '#d8dde4' : kind === 'tractor' ? FARM[(seed * 2) | 0] : STREET[(seed * STREET.length) | 0]);
  const coat = (mats.coats ||= {})[paint] ||= Object.assign(mats.paint.clone(), { color: new THREE.Color(paint), metalness: kind === 'blackout' ? 0.6 : 0.3, roughness: kind === 'blackout' ? 0.2 : 0.34 });
  const mesh = (g, m, shadow) => { const q = new THREE.Mesh(g, m); q.castShadow = shadow; q.receiveShadow = shadow; return q; };
  for (const [m, g] of Object.entries(c.body)) {
    const lit = m === 'head' || m === 'tail' || m === 'glow' || m === 'dim';
    const q = mesh(g, m === 'tint' ? coat : mats[m], !lit); if (m === 'tail') tails.push(q); body.add(q);
  }
  if (at.logo) {
    logoOurs ||= new THREE.MeshStandardMaterial({ map: sign('HARVEST', { bg: '#f1f4f7', fg: '#2c7a2f', w: 512, h: 128, sub: 'PRODUCTIONS' }), roughness: 0.5 });
    logoTheirs ||= new THREE.MeshBasicMaterial({ map: sign('BLACKOUT AV', { bg: '#0d0e12', fg: '#ff2436' }) });
    for (const [x, y, z, w, h, side] of at.logo) {
      const q = mesh(new THREE.PlaneGeometry(w, h), at.dark ? logoTheirs : logoOurs, false);
      q.position.set(x + side * 0.012, y, z - (side ? 0 : 0.02)); q.rotation.y = side ? side * Math.PI / 2 : Math.PI; body.add(q);
    }
  }
  const spin = (geos) => { const g = new THREE.Group(); for (const [m, q] of Object.entries(geos)) g.add(mesh(q, mats[m], m === 'matte')); return g; };
  const fronts = [-1, 1].map(s => { const p = new THREE.Group(), w = spin(c.front); p.position.set(s * at.x, at.r, at.f); p.add(w); group.add(p); return { p, w }; });
  const rear = spin(c.rear); rear.position.set(0, at.rb || at.r, at.b); group.add(rear);
  group.add(body);
  return { group, body, fronts, rear, tails, r: at.r, rb: at.rb || at.r, spin: 0, base: at };
}

/** Roll the wheels, turn the front ones, light the brakes. */
export function animate(m, mats, { v = 0, steer = 0, brake = false, dt = 0 }) {
  m.spin += v * dt;
  for (const f of m.fronts) { f.p.rotation.y = -steer * 0.5; f.w.rotation.x = m.spin / m.r; }
  m.rear.rotation.x = m.spin / m.rb;
  for (const t of m.tails) t.material = brake ? mats.brake : mats.tail;
}
