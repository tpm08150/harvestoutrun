/* ── Where you end up ─────────────────────────────────────────────────
   Every run finishes at a show. The road carries on past the last gate for
   RUNOUT metres (track.js) so you can see the place coming and roll up to it.

   Each one is built around the end of the road: +z carries on the way you
   were driving, +x is the driver's LEFT, y 0 is the road. Anything facing
   the driver faces -z. Keep the middle clear up to z = 6 or so: that is
   where a truck that won't stop ends up.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { Kit, sign } from './kit.js';
import { build } from './models.js';
import { place, rng } from './track.js';

const TAU = Math.PI * 2;
let W, G, r;                             // the world, the group everything hangs in, its dice

const part = (fn, o = {}) => {
  const k = new Kit(); fn(k); const g = new THREE.Group();
  for (const [m, q] of Object.entries(k.build())) { const e = new THREE.Mesh(q, W.mats[m]), lit = /glow|dim|head|tail/.test(m); e.castShadow = !lit; e.receiveShadow = !lit; g.add(e); }
  g.position.set(o.x || 0, o.y || 0, o.z || 0); g.rotation.y = o.ry || 0; g.scale.setScalar(o.s || 1); G.add(g); return g;
};
/** A lit sign, facing the driver. */
const marquee = (text, sub, x, y, z, w, h, bg, fg, bright = 1.3) => {
  const m = new THREE.MeshBasicMaterial({ map: sign(text, { bg, fg, sub, w: 1024, h: Math.round(1024 * h / w) }) }); m.color.setScalar(bright);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.y = Math.PI; G.add(q); return q;
};
const floor = (w, d, z, color, x = 0, y = -0.32) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 0.92 })); q.rotation.x = -Math.PI / 2; q.position.set(x, y, z); q.receiveShadow = true; G.add(q); return q; };
const vehicle = (kind, x, z, ry, tint) => { const m = build(kind, W.mats, { tint, seed: r() }); m.group.position.set(x, 0, z); m.group.rotation.y = ry; G.add(m.group); };

/** People. Three groups that bob out of step; a few hundred of them cost three draws. */
function crowd(spots, colors, { sit = false, bob = 0.16, phones = 0 } = {}) {
  const k = new Kit();
  if (!sit) k.box('matte', 0.34, 0.8, 0.22, '#333a46', { y: 0.4 });
  const y = sit ? 0.35 : 0.8; k.box('matte', 0.46, 0.62, 0.27, '#ffffff', { y: y + 0.31 }); k.ball('matte', 0.15, '#d9a988', { y: y + 0.8 }, 1);
  const g = k.build().matte, o = new THREE.Object3D(), c = new THREE.Color(), groups = [[], [], []];
  for (const s of spots) if (r() < Math.max(0.45, W.q.density)) groups[(r() * 3) | 0].push(s);
  groups.forEach((list, n) => {
    if (!list.length) return; const m = new THREE.InstancedMesh(g, W.mats.matte, list.length);
    list.forEach(([x, py, z, ry = 0], i) => { o.position.set(x, py, z); o.rotation.y = ry + (r() - 0.5) * 0.5; o.scale.setScalar(0.92 + r() * 0.2); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(colors[(r() * colors.length) | 0])); });
    m.computeBoundingSphere(); G.add(m); if (bob) W.bobs.push([m, n * 2.1, bob]);
  });
  if (phones) part(q => { for (const [x, py, z] of spots) if (r() < phones) q.box('dim', 0.1, 0.17, 0.03, '#dfeaff', { x: x + 0.25, y: py + y + 1.0, z }); });
}
const rows = (x0, x1, z0, z1, dx, dz, y = () => 0, keep = () => true) => { const out = []; for (let z = z0; z <= z1; z += dz) for (let x = x0; x <= x1; x += dx) { const X = x + (r() - 0.5) * dx * 0.6, Z = z + (r() - 0.5) * dz * 0.5; if (keep(X, Z)) out.push([X, y(X, Z), Z]); } return out; };
const BRIGHT = ['#c94f4f', '#3f7fc0', '#e8c24a', '#f0f0ec', '#4fa36a', '#7a5ab0', '#e08a4a', '#2f3a52'];

/* Bits of rig, since that's what we'd actually be bringing. */
const truss = (k, a, b, w = 0.4, color = '#cfd6de') => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); d.normalize(); const u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), v = d.clone().cross(u).normalize(), at = (t, i, j) => A.clone().addScaledVector(d, t).addScaledVector(u, i * w / 2).addScaledVector(v, j * w / 2).toArray(); for (const i of [-1, 1]) for (const j of [-1, 1]) k.bar('metal', at(0, i, j), at(L, i, j), 0.05, color, 5); const n = Math.max(2, Math.round(L / 1.6)); for (let q = 0; q < n; q++) { const f = q % 2 ? 1 : -1; for (const j of [-1, 1]) k.bar('metal', at(q * L / n, -f, j), at((q + 1) * L / n, f, j), 0.028, color, 4); } };
const heads = (k, x0, x1, y, z, n, colors) => { for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * i / (n - 1); k.box('matte', 0.5, 0.45, 0.5, '#15181d', { x, y: y - 0.45, z }); k.ball('matte', 0.32, '#15181d', { x, y: y - 0.95, z }); k.box('glow', 0.4, 0.4, 0.08, colors[i % colors.length], { x, y: y - 1.0, z: z - 0.32 }); } };
const array = (k, x, y, z, n = 8) => { for (let i = 0; i < n; i++) k.box('matte', 1.5, 0.42, 0.9, '#1b1e24', { x, y: y - i * 0.45, z: z + i * i * 0.02, rx: -0.05 * i }); k.bar('metal', [x, y + 0.3, z], [x, y + 2, z], 0.05, '#aab2be'); };
const cases = (k, x, z, n) => { for (let i = 0; i < n; i++) { const X = x + (i % 3) * 1.45, y = 0.6 + Math.floor(i / 3) * 1.15; k.box('matte', 1.3, 1.05, 0.9, '#20262f', { x: X, y, z }); for (const e of [-0.5, 0.5]) k.box('metal', 1.34, 0.07, 0.94, '#aab2be', { x: X, y: y + e, z }); k.box('dim', 0.5, 0.2, 0.93, '#5fbf3a', { x: X, y, z }); } };
/** Beams that sweep the sky (the same ones that hang off the gates). */
const beams = (list, len = 5) => { for (const [x, y, z, j] of list) { const b = new THREE.Mesh(W.beamG, W.beamM[Math.abs(j) % 2]); b.position.set(x, y, z); b.scale.set(1.6, -len, 1.6); b.userData.j = j; G.add(b); W.beams.push(b); } };
const festoon = (k, a, b, n = 14, sag = 1.6) => { let p = null; for (let i = 0; i <= n; i++) { const u = i / n, q = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]; if (p) k.bar('matte', p, q, 0.025, '#22262c', 3); k.ball('glow', 0.13, '#ffd99a', { x: q[0], y: q[1] - 0.12, z: q[2] }, 0); p = q; } };

/* An orchestra: players in arcs, dressed for it, with the big things at the back. */
function orchestra(z, y, width = 1) {
  const spots = []; for (let q = 0; q < 5; q++) for (let i = 0; i < 9 + q * 3; i++) { const a = Math.PI * (0.12 + 0.76 * i / (8 + q * 3)), R = 3.4 + q * 1.7; spots.push([Math.cos(a) * R * width, y, z - 5 + Math.sin(a) * R, Math.PI]); }
  crowd(spots, ['#15181d', '#1c2027', '#23262e'], { sit: true, bob: 0.03 });
  part(k => { for (const [x, , pz] of spots) { k.box('matte', 0.5, 0.35, 0.02, '#d9d4c4', { x: x * 0.9, y: y + 1.05, z: pz - 0.65, rx: 0.4 }); if (r() < 0.6) k.box('matte', 0.16, 0.7, 0.12, '#8a4b22', { x: x + 0.22, y: y + 0.75, z: pz - 0.25, rz: 0.5 }); }
    for (const x of [-4, -2.6, 2.6, 4]) { k.cyl('metal', 0.62, 0.42, 0.75, '#b5713a', { x: x * width, y: y + 0.75, z: z + 6 }, 16); k.cyl('matte', 0.63, 0.63, 0.05, '#efe8d8', { x: x * width, y: y + 1.15, z: z + 6 }, 16); }
    k.box('matte', 0.9, 0.3, 0.9, '#2a2f37', { y: y + 0.15, z: z - 5.6 }); k.box('matte', 0.4, 0.75, 0.25, '#0f1114', { y: y + 1.35, z: z - 5.6 }); k.box('matte', 0.3, 0.8, 0.2, '#0f1114', { y: y + 0.6, z: z - 5.6 }); k.ball('matte', 0.15, '#d9a988', { y: y + 1.9, z: z - 5.6 }, 1); k.bar('matte', [0.2, y + 1.6, z - 5.6], [0.75, y + 2.1, z - 5.3], 0.05, '#0f1114'); k.bar('dim', [0.75, y + 2.1, z - 5.3], [0.95, y + 2.5, z - 5.2], 0.015, '#ffffff'); });
}

export const VENUES = {
  /* 1. Home. */
  yard() {
    floor(190, 120, 20, '#66686a');
    part(k => { k.box('matte', 96, 15, 44, '#a9b0b8', { y: 7.5, z: 36 }); for (let x = -47; x <= 47; x += 1.6) k.box('matte', 0.28, 14.6, 0.2, '#8f979f', { x, y: 7.4, z: 13.95 }); k.box('matte', 97, 1.3, 45, '#2f6b2a', { y: 15.4, z: 36 });
      for (const x of [-30, -15, 0, 15, 30]) { k.box('matte', 9.4, 8, 0.4, '#30363e', { x, y: 4, z: 13.8 }); k.box('dim', 8, 6.6, 0.3, '#e9c98c', { x, y: 3.5, z: 13.6 }); k.box('matte', 8, 0.35, 0.5, '#c9ced4', { x, y: 6.7, z: 13.4 }); for (const e of [-4.4, 4.4]) k.box('matte', 0.5, 2.4, 0.5, '#e8c637', { x: x + e, y: 1.2, z: 12.8 }); k.box('glow', 2.4, 0.2, 0.5, '#fff0cf', { x, y: 9.4, z: 13.4 }); for (let q = 0; q < 3; q++) k.box('matte', 1.4, 1 + r() * 2.6, 0.2, ['#20262f', '#3b4552', '#5a3f2c'][q], { x: x - 2.4 + q * 2.4, y: 1.2, z: 13.42 }); }
      for (const [x, z, n] of [[-24, 6, 6], [21, 7, 9], [-9.6, 9, 3], [7, 10, 6]]) cases(k, x, z, n); });
    marquee('HARVEST PRODUCTIONS', 'KANSAS CITY', 0, 12, 13.3, 38, 4.4, '#12301a', '#c8ff8a');
    vehicle('boxtruck', -36, 4, 0.25); vehicle('boxtruck', -44, 3, 0.25); vehicle('van', 34, 4, -0.4); vehicle('van', 40, 3, -0.4); vehicle('forklift', 13, 5, 2.4);
    crowd([[-5, 0, 9, Math.PI], [5, 0, 9, Math.PI], [3.6, 0, 10, Math.PI], [-20, 0, 7, 2.6], [17, 0, 8, 3.4], [28, 0, 9, 3]], ['#2a8c68', '#c07800', '#1b1e24'], { bob: 0.08 });
  },

  /* 2. Bartle Hall, under the four pylons. */
  downtown() {
    floor(260, 200, 70, '#9a9893');
    part(k => { k.box('matte', 150, 20, 60, '#c6c0b4', { y: 10, z: 50 }); k.box('glass', 146, 11, 0.6, '#7fa6c4', { y: 7.5, z: 19.8 }); for (let x = -73; x <= 73; x += 6.08) k.box('matte', 0.7, 13, 1.4, '#e6e1d6', { x, y: 6.5, z: 19.4 }); k.box('matte', 154, 2.2, 9, '#efeae0', { y: 14.4, z: 17 }); k.box('matte', 154, 2, 62, '#ddd7ca', { y: 21, z: 50 }); for (const x of [-4.6, 0, 4.6]) k.box('dim', 4, 4.4, 0.5, '#ffe9b8', { x, y: 2.2, z: 19.2 });
      // The pylons, and what sits on top of them.
      [-54, -18, 18, 54].forEach((x, i) => { const z = 92; k.box('matte', 11, 58, 11, '#d6cfc0', { x, y: 29, z }); k.box('matte', 8.6, 22, 8.6, '#e0d9ca', { x, y: 69, z }); k.box('matte', 6, 12, 6, '#e8e2d4', { x, y: 86, z }); for (const e of [-1, 1]) { k.box('matte', 1, 78, 1.4, '#efe9dc', { x: x + e * 3, y: 40, z: z - 5.6 }); } k.cyl('metal', 0.5, 0.9, 12, '#c4cbd3', { x, y: 97, z }, 8);
        if (i % 2) { for (let q = 0; q < 3; q++) k.cyl('metal', 5.5 - q * 1.6, 5.5 - q * 1.6, 0.7, '#dfe5ec', { x, y: 96 + q * 3.4, z }, 20); } else { for (let q = 0; q < 8; q++) { const a = q / 8 * TAU; k.bar('metal', [x, 98, z], [x + Math.cos(a) * 6, 102.5, z + Math.sin(a) * 6], 0.28, '#dfe5ec'); } k.ball('metal', 2.2, '#dfe5ec', { x, y: 101, z }, 1); } });
      for (const y of [44, 52]) for (const x of [-36, 0, 36]) k.bar('metal', [x - 13, y + 6, 92], [x + 13, y + 6, 92], 0.16, '#8f979f');
      // Someone inflated the ball. It took two of us and a leaf blower.
      k.ball('paint', 5, '#f6f6f2', { x: 27, y: 5, z: 8 }, 3); const g = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(); for (let i = 0; i < g.count; i++) { const v = [g.getX(i), g.getY(i), g.getZ(i)], id = v.map(q => q.toFixed(1)).join(); if (seen.has(id)) continue; seen.add(id); k.ball('matte', 1.6, '#15181d', { x: 27 + v[0] * 3.62, y: 5 + v[1] * 3.62, z: 8 + v[2] * 3.62 }, 1); }
      for (let i = 0; i < 7; i++) for (const e of [-1, 1]) { const x = e * (17 + i * 8); k.cyl('metal', 0.08, 0.1, 10, '#c9d0da', { x, y: 5, z: 13 }, 6); k.box('matte', 2.2, 3.4, 0.06, ['#17324f', '#2f8f4a', '#c94f4f'][i % 3], { x: x + 1.15, y: 8, z: 13 }); } });
    marquee('UNITED SOCCER COACHES', 'CONVENTION / KANSAS CITY CONVENTION CENTER', 0, 17.5, 12.3, 46, 6.2, '#17324f', '#ffffff');
    crowd(rows(-46, 46, 3, 15, 2.1, 2.4, () => 0, (x, z) => Math.abs(x) > 8 && Math.hypot(x - 27, z - 8) > 6.5), BRIGHT);
    vehicle('bus', -40, -3, Math.PI / 2); vehicle('boxtruck', 44, 0, -Math.PI / 2);
  },

  /* 3. An orchestra in a field. */
  prairie() {
    part(k => { const Z = 46; k.box('matte', 40, 1.6, 26, '#8a6a45', { y: 0.8, z: Z }); k.box('matte', 40.2, 0.2, 26.2, '#b48c5c', { y: 1.65, z: Z }); for (let i = 0; i < 4; i++) k.box('matte', 7, 0.4, 1, '#9c7a50', { x: -15, y: 0.2 + i * 0.4, z: Z - 17 + i });
      // The shell: ribs and a white skin.
      const n = 16, f = (u, R, z) => [Math.cos(u) * R * 1.25, 1.6 + Math.sin(u) * R * 0.86, z]; for (let q = 0; q < 5; q++) { const z = Z - 12 + q * 6, R = 17.6 - q * 1.3; for (let i = 0; i < n; i++) k.bar('metal', f(Math.PI * i / n, R, z), f(Math.PI * (i + 1) / n, R, z), 0.24, '#dfe5ec', 6); }
      for (let q = 0; q < 4; q++) for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, z0 = Z - 12 + q * 6, R0 = 17.4 - q * 1.3, R1 = R0 - 1.3, A = f(a, R0, z0), B = f(b, R0, z0), C = f(b, R1, z0 + 6), D = f(a, R1, z0 + 6), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([A, C, B, A, D, C, A, B, C, A, C, D].flat(), 3)); g.computeVertexNormals(); k.add('matte', g, '#fbf6ea'); }
      k.box('matte', 30, 10.5, 0.4, '#efe4cd', { y: 6.8, z: Z + 12.2 }); for (let i = 0; i < 9; i++) k.box('glow', 0.5, 0.22, 0.4, '#ffdf9e', { x: -12 + i * 3, y: 12.6, z: Z - 4 });
      for (const e of [-1, 1]) { truss(k, [e * 26, 0, Z - 13], [e * 26, 16, Z - 13], 0.8); array(k, e * 26, 14, Z - 14.6, 10); k.box('matte', 3, 0.3, 3, '#3a424d', { x: e * 26, y: 0.15, z: Z - 13 });
        for (let q = 0; q < 3; q++) { const x = e * (48 + q * 4), z = 4 + q * 19; for (const a of [-5, 5]) for (const b of [-5, 5]) k.cyl('matte', 0.12, 0.12, 3.4, '#e6e2d8', { x: x + a, y: 1.7, z: z + b }, 5); k.add('matte', new THREE.ConeGeometry(8.2, 4.4, 4), '#fdfaf2', { x, y: 5.5, z, ry: Math.PI / 4 }); k.ball('dim', 0.3, '#ffe2a8', { x, y: 3.1, z }, 1); festoon(k, [x - e * 5, 3.6, z - 5], [x - e * 5, 3.6, z + 5], 8, 0.8); } }
      for (let i = 0; i < 26; i++) { const x = (i % 2 ? 1 : -1) * (17 + r() * 21), z = 1 + r() * 24; k.box('matte', 2.2, 0.06, 1.8, ['#a33a2a', '#3f6ea0', '#e8d8a8', '#4f7a4a'][i % 4], { x, y: 0.02, z, ry: r() }); } });
    marquee('SYMPHONY', 'IN THE FLINT HILLS', 0, 18.6, 33.6, 22, 3.8, '#5a4a22', '#ffe9bd');
    orchestra(48, 1.7, 1.25);
    crowd(rows(-40, 40, 1, 27, 2.3, 2.9, () => -0.15, (x, z) => Math.abs(x) > 6 || z > 14), ['#f0ead8', '#c97a5a', '#6f8fae', '#d9b75a', '#8a9f72', '#efe8d8'], { sit: true, bob: 0.03 });
    vehicle('boxtruck', -36, 60, 1.2);
  },

  /* 4. Shakespeare in the Park, weather permitting. */
  storm() {
    part(k => { const Z = 38; k.box('matte', 46, 1.8, 24, '#4f3a28', { y: 0.9, z: Z }); k.box('matte', 46.2, 0.2, 24.2, '#7d5c3c', { y: 1.85, z: Z }); k.box('matte', 14, 1.8, 8, '#4f3a28', { y: 0.9, z: Z - 15 }); k.box('matte', 14.1, 0.2, 8.1, '#7d5c3c', { y: 1.85, z: Z - 15 });
      const stone = '#978f82', dark = '#6f685d', wall = (x, w, h, z = Z + 8) => { k.box('matte', w, h, 2.4, stone, { x, y: 1.8 + h / 2, z }); for (let i = 0; i < w / 1.8; i++) k.box('matte', 0.95, 1.1, 2.6, stone, { x: x - w / 2 + 0.7 + i * 1.8, y: 2.3 + h, z }); };
      wall(0, 40, 9); k.box('matte', 6, 6.4, 2.8, '#1d1713', { y: 5, z: Z + 7.9 }); k.cyl('matte', 3, 3, 2.9, '#1d1713', { y: 8.2, z: Z + 7.9, rx: Math.PI / 2 }, 20); k.box('matte', 11, 0.5, 4, '#6b4c30', { y: 9.2, z: Z + 5.2 }); for (let i = 0; i < 8; i++) k.box('matte', 0.16, 1.3, 0.16, '#6b4c30', { x: -5.2 + i * 1.49, y: 10, z: Z + 3.4 }); k.box('matte', 11, 0.16, 0.2, '#6b4c30', { y: 10.7, z: Z + 3.4 });
      for (const e of [-1, 1]) { const x = e * 19; k.cyl('matte', 4.2, 4.6, 17, stone, { x, y: 10.3, z: Z + 7 }, 14); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; k.box('matte', 1.5, 1.5, 0.9, stone, { x: x + Math.cos(a) * 4.2, y: 19.4, z: Z + 7 + Math.sin(a) * 4.2, ry: -a + Math.PI / 2 }); } k.add('matte', new THREE.ConeGeometry(4.4, 7, 14), '#7a2f2a', { x, y: 22.6, z: Z + 7 }); k.bar('metal', [x, 26, Z + 7], [x, 30, Z + 7], 0.07, '#c9d0da'); k.box('matte', 3, 1.4, 0.06, '#e8c24a', { x: x + 1.5, y: 29.2, z: Z + 7 }); for (const y of [7, 13]) k.box('dim', 0.9, 2.1, 0.3, '#ffc46a', { x, y, z: Z + 2.5 }); k.box('matte', 2.6, 7, 0.12, e < 0 ? '#7a2f2a' : '#2f3f7a', { x: e * 10.5, y: 7, z: Z + 6.6 }); k.box('matte', 1.1, 1.1, 0.16, '#e8c24a', { x: e * 10.5, y: 7.8, z: Z + 6.55, rz: Math.PI / 4 });
        truss(k, [e * 27, 0, Z - 16], [e * 27, 13, Z - 16], 0.7); truss(k, [e * 22, 12.6, Z - 16], [e * 32, 12.6, Z - 16], 0.5); heads(k, e * 23, e * 31, 12.4, Z - 16, 5, ['#ffcf8a', '#9fc4ff']); festoon(k, [e * 44, 7, -4], [e * 28, 9, 22], 20, 2); festoon(k, [e * 44, 7, 24], [e * 28, 9, 22], 14, 1.6);
        for (let q = 0; q < 9; q++) { const X = e * (40 + r() * 34), z = -6 + q * 9 + r() * 4, s = 1.6 + r() * 1.2; k.cyl('matte', 0.3 * s, 0.5 * s, 4 * s, '#4a382b', { x: X, y: 2 * s, z }, 7); for (const [a, b, c, w] of [[0, 5.6, 0, 2.7], [1.7, 4.7, 0.6, 1.9], [-1.5, 4.9, -0.8, 2], [0.2, 7.2, -0.4, 1.7]]) k.ball('leaf', w * s, a > 0 ? '#3f5f35' : '#48693b', { x: X + a * s, y: b * s, z: z + c * s }, 1); } }
      k.box('matte', 1.2, 1.2, 1.2, '#7d5c3c', { x: -4, y: 2.5, z: Z - 15 }); });
    marquee('SHAKESPEARE IN THE PARK', 'TONIGHT: THE TEMPEST. YES, WE KNOW.', 0, 15.6, 44, 26, 4.2, '#2a1a14', '#ffd98a');
    crowd([[0, 1.95, 22.5, Math.PI], [-2, 1.95, 32, 2.6], [3.4, 1.95, 31, 3.6], [6, 1.95, 34, 3.2], [-7, 1.95, 33, 3], [0, 9.5, 42.6, Math.PI]], ['#7a2f2a', '#2f3f7a', '#c9a23a', '#5a2f5a'], { bob: 0.12 });
    crowd(rows(-24, 24, 2, 17, 2, 2.4, () => -0.15, (x, z) => Math.abs(x) > 6 || z > 12), ['#e8c24a', '#3f7fc0', '#c94f4f', '#5a8f5a', '#8a93a3', '#e8e4d8'], { sit: true, bob: 0.03 });
    part(k => { for (let i = 0; i < 26; i++) { const x = (i % 2 ? 1 : -1) * (8 + r() * 15), z = 3 + r() * 13; k.add('matte', new THREE.ConeGeometry(1.1, 0.5, 9), ['#c94f4f', '#2f3a52', '#e8c24a', '#3f7fc0'][i % 4], { x, y: 1.75, z }); k.bar('metal', [x, 0.7, z], [x, 1.7, z], 0.03, '#999'); } });
  },

  /* 5. A long way from Kansas City. */
  ozark() {
    // The mountains stand behind the edge of the land, so they carry their own light.
    const pos = [], col = [], peak = (cx, cz, R, H, seed) => { const q = rng(seed), N = 16, M = 7, P = []; for (let j = 0; j <= M; j++) { const ring = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, u = j / M, ridge = 1 + 0.32 * Math.sin(a * 3 + seed) + (q() - 0.5) * 0.4, w = R * (1 - u) * ridge; ring.push([cx + Math.cos(a) * w, H * Math.pow(u, 1.25) + (j && j < M ? (q() - 0.5) * H * 0.07 : 0) - 14, cz + Math.sin(a) * w * 0.7]); } P.push(ring); } const c = new THREE.Color(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const A = P[j][i], B = P[j][(i + 1) % N], C = P[j + 1][(i + 1) % N], D = P[j + 1][i]; for (const t of [[A, C, B], [A, D, C]]) { a.set(t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]); b.set(t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]); n.crossVectors(a, b).normalize(); const y = (t[0][1] + t[1][1] + t[2][1]) / 3 / H, l = Math.max(0, n.x * 0.75 + n.y * 0.35 - n.z * 0.3); c.set(y > 0.52 + 0.12 * Math.sin(i * 2.3) ? '#f3dfe0' : y > 0.2 ? '#6d5f78' : '#4a4a62').multiplyScalar(0.42 + l * 0.75); c.lerp(new THREE.Color('#c2787c'), 0.28 * (1 - y)); for (const v of t) { pos.push(...v); col.push(c.r, c.g, c.b); } } } };
    peak(-20, 330, 120, 190, 3); peak(70, 350, 110, 150, 8); peak(-120, 360, 130, 142, 5); peak(160, 380, 130, 122, 12); peak(-225, 390, 140, 112, 17); peak(255, 410, 150, 100, 21); peak(25, 320, 70, 112, 26);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })); m.frustumCulled = false; G.add(m);
    part(k => { const Z = 34; // a timber hall with its front open
      k.box('matte', 62, 0.6, 34, '#6e5a44', { y: 0.1, z: Z + 6 }); for (const e of [-1, 1]) { k.box('matte', 16, 9, 26, '#6b4a30', { x: e * 24, y: 4.5, z: Z + 8 }); for (let y = 1; y < 9; y += 1) k.box('matte', 16.1, 0.12, 0.2, '#4f3522', { x: e * 24, y, z: Z - 5.1 }); for (const x of [-4.5, 0, 4.5]) k.box('dim', 3, 4.6, 0.3, '#ffcf86', { x: e * 24 + x, y: 4.6, z: Z - 5.1 }); k.slab('matte', [[0, 0], [28, 0], [14, 5]], 18, '#3f4a45', { x: e * 24, y: 9, z: Z - 6, bev: 0 }); }
      k.box('matte', 32, 15, 0.6, '#a4713f', { y: 7.5, z: Z + 20 }); for (let x = -14; x <= 14; x += 4) k.box('matte', 0.5, 15, 0.9, '#83562c', { x, y: 7.5, z: Z + 19.6 }); for (const e of [-1, 1]) for (let q = 0; q < 4; q++) k.bar('matte', [e * 17, 0, Z - 6 + q * 8], [0, 24, Z - 6 + q * 8], 0.55, '#8a5b30', 6);
      for (const e of [-1, 1]) { const g2 = new THREE.BoxGeometry(32, 0.5, 34); k.add('matte', g2, '#39443f', { x: e * 9.6, y: 16.2, z: Z + 7, rz: -e * 0.93 }); } k.box('matte', 26, 1.2, 18, '#9a6b3c', { y: 0.9, z: Z + 9 }); for (let i = 0; i < 7; i++) k.box('glow', 0.6, 0.25, 0.5, '#ffdf9e', { x: -9 + i * 3, y: 11.2, z: Z + 2 }); k.bar('matte', [-10, 11.5, Z + 2], [10, 11.5, Z + 2], 0.12, '#2a2f37');
      for (const e of [-1, 1]) { for (let q = 0; q < 10; q++) { const x = e * (38 + r() * 40), z = -2 + q * 7, s = 1 + r() * 1.2; k.cyl('matte', 0.25 * s, 0.4 * s, 2 * s, '#4a372b', { x, y: s, z }, 6); [[2.4, 3.4, 2.6], [2.0, 3.0, 4.4], [1.5, 2.6, 6.1], [0.95, 2.4, 7.7]].forEach(([w, h, y], i) => k.add('leaf', new THREE.ConeGeometry(w * s, h * s, 7), ['#2b4a35', '#315540', '#38604a', '#457258'][i], { x, y: y * s, z, ry: i * 0.6 })); } festoon(k, [e * 34, 7, 2], [e * 16, 9, Z - 7], 18, 1.8); k.cyl('matte', 0.12, 0.16, 7, '#4a372b', { x: e * 34, y: 3.5, z: 2 }, 6); } });
    marquee('GRAND TETON MUSIC FESTIVAL', 'WEEK ONE', 0, 13.4, 26.6, 19, 3, '#2a1f18', '#ffe0a8');
    orchestra(43, 1.5, 0.9);
    crowd(rows(-28, 28, 6, 24, 2.2, 2.4, () => -0.1, (x, z) => Math.abs(x) > 6 || z > 15), ['#d9c9a8', '#7a3f3a', '#3f5a72', '#8a9a72', '#c99a5a', '#efe8d8'], { sit: true, bob: 0.03 });
  },

  /* 6. 816 Day at KC Live. */
  neon() {
    floor(150, 130, 44, '#23223a');
    const pink = '#ff2f9e', blue = '#25d9ff', gold = '#ffb52f';
    part(k => { const Z = 62; for (const e of [-1, 1]) { for (let q = 0; q < 3; q++) { const z = 6 + q * 24, h = 15 + (q % 2) * 4, x = e * 48; k.box('matte', 26, h, 22.6, ['#4a2f3c', '#3a3350', '#4a3a34'][q], { x, y: h / 2, z }); for (let f = 0; f < 3; f++) for (let n = 0; n < 4; n++) k.box('dim', 0.2, 2.5, 3.2, r() < 0.7 ? ['#ffcf8a', '#ffe3b4', '#ff9fd0'][(r() * 3) | 0] : '#2a2440', { x: e * 34.9, y: 3 + f * 4.6, z: z - 8 + n * 5.4 }); for (const y of [5.4, h - 0.2]) k.box('glow', 0.25, 0.22, 22, [pink, blue, gold][(q + (y > 6 ? 1 : 0)) % 3], { x: e * 34.6, y, z }); k.box('matte', 4, 0.4, 20, '#1b1a2c', { x: e * 33.4, y: 5, z }); }
          crowdBalcony.push(...[...Array(16)].map((_, i) => [e * 33, 5.2, -2 + i * 3.6, e * -1.57])); }
      // The glass roof over the street.
      for (let q = 0; q < 7; q++) { const z = 14 + q * 8; let p = null; for (let i = 0; i <= 14; i++) { const u = i / 14, s = [-35 + 70 * u, 19 + Math.sin(u * Math.PI) * 7, z]; if (p) k.bar('metal', p, s, 0.22, '#b9c4d6', 5); p = s; } } for (let i = 1; i < 14; i += 2) { const u = i / 14, x = -35 + 70 * u, y = 19 + Math.sin(u * Math.PI) * 7; k.bar(i % 4 === 1 ? 'glow' : 'metal', [x, y, 14], [x, y, 62], 0.1, i % 4 === 1 ? [pink, blue, gold][(i >> 2) % 3] : '#b9c4d6', 4); }
      k.box('matte', 34, 2, 16, '#14141f', { y: 1, z: Z + 2 }); k.box('glow', 34, 0.16, 0.2, blue, { y: 1.9, z: Z - 6.1 }); for (const e of [-1, 1]) { truss(k, [e * 18, 0, Z - 5], [e * 18, 17, Z - 5], 0.8); array(k, e * 21, 15.5, Z - 6, 9); k.box('matte', 5, 9, 0.4, '#0c0c14', { x: e * 14, y: 7, z: Z + 6 }); } truss(k, [-18, 16.6, Z - 5], [18, 16.6, Z - 5], 0.8); heads(k, -16, 16, 16.2, Z - 5, 12, [pink, blue, gold, '#8bff5a']); k.box('matte', 27, 13, 0.6, '#0c0c14', { y: 9.4, z: Z + 8 });
      k.box('matte', 1.7, 1, 0.9, '#22222e', { x: 5, y: 2.6, z: Z }); for (const [x, y, w] of [[-1, 2.9, 0.75], [0.8, 2.7, 0.5], [-2.4, 2.7, 0.5]]) k.cyl('paint', w, w, 0.7, '#b0243c', { x, y, z: Z + 3, rx: x === -1 ? Math.PI / 2 : 0 }, 16); });
    marquee('816 DAY', 'KANSAS CITY, MAKE SOME NOISE', 0, 9.6, 69.6, 25, 11.4, '#32105a', '#ffe24a', 1.5);
    marquee('KC LIVE!', '', 0, 22, 13.6, 17, 4.4, '#0d0d1c', '#ff5fb0', 1.9);
    crowd([[0, 2, 58, Math.PI], [-6, 2, 60, Math.PI], [6, 2, 59.5, Math.PI], [-1, 2, 66, Math.PI]], ['#f0f0ec', '#ff5fb0', '#25d9ff'], { bob: 0.3 });
    crowd(rows(-27, 27, 6, 53, 1.7, 1.9, () => 0, (x, z) => Math.abs(x) > 7 || z > 15), BRIGHT, { bob: 0.32, phones: 0.13 }); crowd(crowdBalcony.splice(0), BRIGHT, { bob: 0.2 });
    beams([[-17, 17, 56, -3], [-9, 17, 56, 2], [0, 17, 56, 1], [9, 17, 56, -2], [17, 17, 56, 3]], 5);
  },

  /* 7. Out of the tunnel and onto the arena floor. */
  tunnels() {
    const Z0 = -112; floor(104, 210, Z0 + 104, '#5b5f68');
    part(k => { // walls, roof, and the bowl
      k.box('matte', 110, 30, 1, '#3a3d46', { y: 14, z: 86 }); for (const e of [-1, 1]) { k.box('matte', 1, 30, 200, '#3a3d46', { x: e * 52, y: 14, z: Z0 + 100 }); k.box('matte', 38, 23.8, 1, '#3f424b', { x: e * 33.6, y: 11, z: Z0 }); } k.box('matte', 110, 23, 1, '#3f424b', { y: 17.8, z: Z0 }); k.box('matte', 110, 1, 200, '#17181d', { y: 29, z: Z0 + 100 });
      for (let s = 0; s < 11; s++) for (const e of [-1, 1]) k.box('matte', 2.6, 1 + s * 1.15, 176, s % 2 ? '#5b606b' : '#6a707c', { x: e * (18.6 + s * 2.6), y: (1 + s * 1.15) / 2 - 0.3, z: -12 }); for (let s = 0; s < 8; s++) k.box('matte', 36, 1 + s * 1.15, 2.6, s % 2 ? '#5b606b' : '#6a707c', { y: (1 + s * 1.15) / 2 - 0.3, z: 60 + s * 2.6 });
      // Two courts' worth of orange and teal, and a net somebody just tensioned.
      const C = 28; k.box('matte', 26, 0.12, 40, '#1f6f78', { y: -0.12, z: C }); k.box('matte', 9, 0.13, 18, '#d98a4a', { y: -0.1, z: C }); for (const [w, d, x, z] of [[9.2, 0.16, 0, -9], [9.2, 0.16, 0, 9], [9.2, 0.16, 0, 0], [9.2, 0.16, 0, -3], [9.2, 0.16, 0, 3], [0.16, 18, -4.5, 0], [0.16, 18, 4.5, 0]]) k.box('dim', w, 0.14, d, '#ffffff', { x, y: -0.09, z: C + z });
      for (const e of [-1, 1]) { k.cyl('matte', 0.17, 0.17, 2.6, '#e8c637', { x: e * 5.2, y: 1.2, z: C }, 10); } for (let x = -5; x <= 5; x += 0.5) k.bar('matte', [x, 1.35, C], [x, 2.35, C], 0.018, '#e8e8e8', 3); for (let y = 1.35; y <= 2.36; y += 0.25) k.bar('matte', [-5.2, y, C], [5.2, y, C], y > 2.3 || y < 1.4 ? 0.05 : 0.018, '#f6f6f6', 3);
      k.ball('paint', 0.22, '#f4e24a', { x: 1.3, y: 3.6, z: C - 1 }, 2); k.box('metal', 1, 1.6, 1, '#8b94a3', { x: 6.6, y: 0.8, z: C }); k.box('matte', 7, 0.8, 0.8, '#17324f', { x: -8.5, y: 0.4, z: C, ry: Math.PI / 2 });
      // Ours: the rig.
      for (const z of [C - 14, C + 14]) { truss(k, [-17, 19, z], [17, 19, z], 0.9); heads(k, -15, 15, 18.6, z, 9, ['#cfe4ff', '#8bff5a', '#cfe4ff']); } for (const x of [-17, 17]) { truss(k, [x, 19, C - 14], [x, 19, C + 14], 0.9); array(k, x, 17.4, C - 14, 8); for (const z of [C - 14, C + 14]) k.bar('metal', [x, 19.4, z], [x, 28.4, z], 0.05, '#c9ced4', 4); }
      for (let i = 0; i < 6; i++) for (const e of [-1, 1]) { k.box('glow', 5, 0.25, 1.5, '#eaf2ff', { x: e * 10, y: 27.8, z: -92 + i * 32 }); } for (let i = 0; i < 9; i++) k.box('matte', 4.6, 6.5, 0.08, ['#17324f', '#8a1f2a', '#1d5c2a', '#5a3a7a'][i % 4], { x: -36 + i * 9, y: 20.5, z: 85 }); });
    marquee('NATIONAL CHAMPIONSHIPS', 'DII VOLLEYBALL / MUNICIPAL AUDITORIUM', 0, 14.6, 44, 26, 6.4, '#0f2038', '#ffffff', 1.5);
    const S = []; for (let s = 0; s < 11; s++) for (const e of [-1, 1]) for (let z = -96; z < 72; z += 2.1) if (r() < 0.72) S.push([e * (18.6 + s * 2.6), 0.7 + s * 1.15, z + r(), e * -1.57]); for (let s = 0; s < 8; s++) for (let x = -17; x < 17; x += 1.3) if (r() < 0.8) S.push([x, 0.7 + s * 1.15, 60 + s * 2.6, Math.PI]);
    crowd(S, BRIGHT, { sit: true, bob: 0.2 });
    crowd([[-2.5, -0.1, 22], [2.4, -0.1, 23.5], [0, -0.1, 25.6], [-3, -0.1, 26], [3.2, -0.1, 20.6], [0.4, -0.1, 20]], ['#e8602a'], { bob: 0.25 }); crowd([[-2.5, -0.1, 34, 3.14], [2.4, -0.1, 32.5, 3.14], [0, -0.1, 30, 3.14], [-3, -0.1, 30.4, 3.14], [3, -0.1, 35.8, 3.14], [0.2, -0.1, 36, 3.14]], ['#2a6fd0'], { bob: 0.25 });
    const l = new THREE.PointLight('#eaf2ff', 2600, 130, 1.7); l.position.set(0, 23, 20); G.add(l); const l2 = new THREE.PointLight('#fff0d8', 1500, 110, 1.7); l2.position.set(0, 23, -50); G.add(l2);
  },

  /* 8. The Nelson-Atkins, with the shuttlecocks out. */
  plaza() {
    floor(260, 190, 70, '#1f3a26'); floor(34, 40, 16, '#77747c', 0, -0.26);
    part(k => { const Z = 62, st = '#b9ad98', lt = '#d3c8b2'; k.box('matte', 120, 21, 34, st, { y: 11, z: Z + 17 }); k.box('matte', 123, 1.8, 36, lt, { y: 22, z: Z + 17 }); k.box('matte', 122, 1, 35, lt, { y: 17.4, z: Z + 17 }); k.box('matte', 50, 25, 10, st, { y: 12.5, z: Z + 2 }); k.box('matte', 52, 2.4, 12, lt, { y: 25.6, z: Z + 2 }); k.box('matte', 44, 3, 10, st, { y: 28, z: Z + 3 });
      for (let i = 0; i < 9; i++) k.box('matte', 52 - i * 1.6, 0.42, 1.5, lt, { y: 0.2 + i * 0.4, z: Z - 18 + i * 1.4 }); k.box('matte', 40, 3.8, 6, lt, { y: 1.9, z: Z - 3 });
      for (let i = 0; i < 6; i++) { const x = -15.5 + i * 6.2; k.cyl('matte', 1.05, 1.25, 16.5, '#e6dcc6', { x, y: 12, z: Z - 4 }, 16); k.box('matte', 3.1, 0.8, 2.9, lt, { x, y: 4.1, z: Z - 4 }); k.box('matte', 3.3, 1, 2.9, lt, { x, y: 20.6, z: Z - 4 }); for (const e of [-1, 1]) k.cyl('matte', 0.6, 0.6, 3, lt, { x: x + e * 1.3, y: 20, z: Z - 4, rx: Math.PI / 2 }, 10); k.box('glow', 0.9, 0.2, 0.9, '#ffd08a', { x, y: 4.7, z: Z - 6 }); } k.box('matte', 40, 3, 5, lt, { y: 22.6, z: Z - 3.6 });
      for (const x of [-9.3, -3.1, 3.1, 9.3]) k.box('dim', 3, 9.5, 0.3, '#ffcf86', { x, y: 9, z: Z - 3.2 + 0.1 }); for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const x = e * (31 + i * 8); k.box('matte', 4.2, 10, 0.4, '#8f846f', { x, y: 9.4, z: Z - 0.15 }); k.box('glow', 2, 0.2, 0.5, '#ffb862', { x, y: 0.6, z: Z - 1.6 }); k.box('dim', 4.6, 0.3, 0.3, '#ffcf86', { x, y: 3.6, z: Z - 0.4 }); }
      // The glass building down the side of the lawn.
      for (let i = 0; i < 4; i++) k.box('dim', 13, 8 + (i % 2) * 3, 14, '#5f7488', { x: -72, y: 4, z: 2 + i * 21, ry: 0.12 * (i % 2 ? 1 : -1) });
      // Shuttlecocks, 18 feet tall in life and a bit more here, because they earned it.
      const bird = (x, z, tilt, ry) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, ry, 0, 'YXZ')), at = (a, R, y) => new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R).applyQuaternion(q).add(new THREE.Vector3(x, 1.4, z)).toArray(); const e = new THREE.Euler().setFromQuaternion(q), o = p => ({ x: p[0], y: p[1], z: p[2], rx: e.x, ry: e.y, rz: e.z }); k.ball('paint', 1.35, '#f7f3ea', o(at(0, 0, 0)), 2); k.cyl('paint', 1.38, 1.38, 0.7, '#e8703a', o(at(0, 0, 0.75)), 18);
        for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, A = at(a - 0.24, 1.15, 1.2), B = at(a + 0.24, 1.15, 1.2), C = at(a + 0.31, 3.5, 7), D = at(a - 0.31, 3.5, 7), T = at(a, 3.75, 7.9), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, C, A, C, D, D, C, T, A, C, B, A, D, C, D, T, C].flat(), 3)); g.computeVertexNormals(); k.add('paint', g, '#fbf8f0'); k.bar('matte', at(a, 1.1, 1), at(a, 3.7, 7.7), 0.09, '#d9d2c2', 4); } k.box('glow', 0.5, 0.2, 0.5, '#fff0cf', { x: x + 2.6, y: 0, z: z - 3 }); };
      bird(27, 6, 0.95, 0.5); bird(-29, 13, 2.75, 0.2); bird(44, 28, 0.35, 2.2);
      for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const x = e * (17 + (i % 2) * 1.5), z = -3 + i * 8; k.cyl('matte', 0.16, 0.24, 2.4, '#3a2f28', { x, y: 1.2, z }, 6); k.ball('leaf', 1.8, '#1f3326', { x, y: 3.6, z }, 1); for (let n = 0; n < 26; n++) { const a = n * 2.4, y = 1 - n / 13, w = Math.sqrt(Math.max(0, 1 - y * y)); k.box('glow', 0.09, 0.09, 0.09, '#ffd98a', { x: x + Math.cos(a) * w * 1.86, y: 3.6 + y * 1.84, z: z + Math.sin(a) * w * 1.86 }); } } });
    part(k => { for (const e of [-1, 1]) { truss(k, [e * 21, 0, 40], [e * 21, 14, 40], 0.8); array(k, e * 21, 12.6, 39, 7); } truss(k, [-21, 14, 40], [21, 14, 40], 0.8); heads(k, -19, 19, 13.7, 40, 11, ['#ffcf8a', '#8bb8ff', '#ff8ac0']); });
    marquee('CRESCENDO', 'TONIGHT AT THE NELSON-ATKINS', 0, 16.6, 39.4, 26, 4.8, '#1a0f24', '#ffd98a', 1.5);
    crowd(rows(-15, 15, 14, 36, 1.7, 2, () => -0.1, x => Math.abs(x) > 3.2), ['#15181d', '#1c2027', '#7a2f4d', '#2f3f7a', '#c9a23a', '#efe8d8', '#5a2f5a'], { bob: 0.12, phones: 0.08 });
    beams([[-21, 14, 40, 3], [-10, 14, 40, 2], [10, 14, 40, -2], [21, 14, 40, -3]], 5);
    vehicle('car', -13, -6, 0.3, '#15181d'); vehicle('car', 13, -9, -0.3, '#7a1f2a');
  },
};
const crowdBalcony = [];

export function buildVenue(world) {
  W = world; r = rng(world.stage.seed * 17 + 3); G = new THREE.Group(); W.bobs = [];
  const t = world.track, p = place(t, t.len - 0.1, 0, {}); G.position.set(p.x, p.y, p.z); G.rotation.y = p.h; world.scene.add(G);
  VENUES[world.stage.theme]();
}
