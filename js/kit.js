/* ── Parts bin ────────────────────────────────────────────────────────
   Every model in the game is built here out of boxes, tubes and extruded
   outlines, with the colour baked into the vertices. No image files and no
   model files: the page stays small, and one material can draw a whole
   street. Models face +z, y is up, metres.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';

const col = new THREE.Color();
/** Collects shapes into one geometry per material name. */
export class Kit {
  constructor() { this.parts = {}; this.m = new THREE.Matrix4(); }
  add(mat, geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    (this.parts[mat] ||= []).push([g, m, color]);
    return this;
  }
  box(mat, w, h, d, color, o) { return this.add(mat, new THREE.BoxGeometry(w, h, d), color, o); }
  cyl(mat, r1, r2, h, color, o, seg = 10) { return this.add(mat, new THREE.CylinderGeometry(r1, r2, h, seg), color, o); }
  ball(mat, r, color, o, d = 1) { return this.add(mat, new THREE.IcosahedronGeometry(r, d), color, o); }
  /** A side view (z, y points) pushed out to `width`, edges rounded by `bev`. */
  slab(mat, pts, width, color, { bev = 0.06, ...o } = {}) {
    const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: width - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2 });
    g.translate(0, 0, -(width - bev * 2) / 2);
    g.rotateY(-Math.PI / 2);                 // the outline's x becomes the car's z
    return this.add(mat, g, color, o);
  }
  /** Straight run between two points, for truss and rails. */
  bar(mat, a, b, r, color, seg = 5) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), L = d.length();
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return this.add(mat, g, color, { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 });
  }
  /** {material name: BufferGeometry} */
  build() {
    const out = {};
    for (const [name, list] of Object.entries(this.parts)) {
      let n = 0; for (const [g] of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), co = new Float32Array(n * 3);
      const v = new THREE.Vector3(), nm = new THREE.Matrix3(); let i = 0;
      for (const [g, m, c] of list) {
        col.set(c); nm.getNormalMatrix(m);
        const p = g.attributes.position, q = g.attributes.normal;
        for (let k = 0; k < p.count; k++, i += 3) {
          v.fromBufferAttribute(p, k).applyMatrix4(m); pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z;
          v.fromBufferAttribute(q, k).applyMatrix3(nm).normalize(); nor[i] = v.x; nor[i + 1] = v.y; nor[i + 2] = v.z;
          co[i] = col.r; co[i + 1] = col.g; co[i + 2] = col.b;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(co, 3));
      g.computeBoundingSphere();
      out[name] = g;
    }
    return out;
  }
}

/** Shared materials. `glow` ones are brighter than white, which is what blooms. */
export function materials() {
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const glow = k => { const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.color.setScalar(k); return m; };
  return {
    paint: std({ roughness: 0.32, metalness: 0.25 }),
    matte: std({ roughness: 0.9, metalness: 0 }),
    metal: std({ roughness: 0.38, metalness: 0.85 }),
    glass: std({ roughness: 0.06, metalness: 0.9 }),
    leaf: std({ roughness: 1, metalness: 0, flatShading: true }),
    glow: glow(2.6), head: glow(4), tail: glow(1.1), brake: glow(4.5), dim: glow(1.25),
  };
}

export function canvasTex(w, h, draw, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
/** Speckle, for anything that would otherwise be a flat fill. */
export function grain(g, w, h, n, colors, r, lo = 0.5, hi = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(r() * colors.length) | 0];
    const s = lo + r() * (hi - lo); g.fillRect(r() * w, r() * h, s, s);
  }
}
export function sign(text, { bg = '#101418', fg = '#e8e337', w = 512, h = 128, font = 'Bungee', sub = '' } = {}) {
  return canvasTex(w, h, g => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = h * (sub ? 0.46 : 0.6); g.font = `${px}px ${font}, Impact, sans-serif`;
    const m = g.measureText(text).width; if (m > w * 0.9) { px *= w * 0.9 / m; g.font = `${px}px ${font}, Impact, sans-serif`; }
    g.fillText(text, w / 2, sub ? h * 0.38 : h * 0.54);
    if (sub) { g.font = `600 ${h * 0.17}px 'IBM Plex Mono', monospace`; g.fillText(sub, w / 2, h * 0.78, w * 0.92); }
  });
}
