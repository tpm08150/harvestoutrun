/* ── A stage you can see ──────────────────────────────────────────────
   Turns a track into a place: sky, land, road, barriers, and whatever stands
   beside it. Everything is generated from the stage's seed, so a stage looks
   the same for everybody. Repeated things are instanced in chunks along the
   road, so only the chunks in view are drawn.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { Kit, canvasTex, grain, sign } from './kit.js';
import { buildVenue } from './venues.js';
import { DS, clamp, lerp, rng, place, sample, surfaceY } from './track.js';

const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

/* sun: [compass degrees, height degrees, colour, strength]. fog: [colour, near, far]. */
export const THEMES = {
  yard: { sky: ['#2a4a7c', '#e79a6b', '#ffd3a0'], sun: [35, 11, '#ffc48a', 3.4], hemi: ['#9db4d8', '#5a4a3c', 1.25], fog: ['#e9b48c', 90, 720],
    land: ['#6b6a62', '#7d776a'], hills: 5, verge: '#77726a', road: '#5e6167', rail: 'jersey', clouds: 0.55, exp: 1.0 },
  downtown: { sky: ['#2f74c8', '#8fc3ec', '#dcecf5'], sun: [140, 42, '#fff1d6', 3.6], hemi: ['#bcd8f2', '#6b6860', 1.45], fog: ['#c3dae8', 140, 900],
    land: ['#85868a', '#7a7c80'], hills: 0, verge: '#a3a19b', road: '#54585f', rail: 'jersey', clouds: 0.45, exp: 1.0 },
  prairie: { sky: ['#2b6cc4', '#94c5ea', '#f3e2b8'], sun: [80, 34, '#ffe6b0', 3.8], hemi: ['#b9d6f0', '#8a7a3c', 1.3], fog: ['#e6dcb8', 180, 1100],
    land: ['#a99545', '#7f8a3a'], hills: 34, verge: '#a08c55', road: '#66645e', rail: 'fence', clouds: 0.6, exp: 1.0, grass: true },
  storm: { sky: ['#1a2422', '#3c4d42', '#8a9468'], sun: [200, 30, '#b9c9a0', 1.3], hemi: ['#8fa394', '#3c4030', 1.75], fog: ['#66735c', 40, 480],
    land: ['#5d6532', '#4a5630'], hills: 26, verge: '#5a5136', road: '#565d60', rail: 'fence', clouds: 1, exp: 1.05, wet: true, rain: true, grass: true, lampsOn: true },
  ozark: { sky: ['#2b2f66', '#c26a6b', '#ffb56b'], sun: [300, 9, '#ff9f5e', 3.1], hemi: ['#8f86c4', '#4a3f38', 1.5], fog: ['#b87a72', 60, 620],
    land: ['#4c5a35', '#6b5a3c'], hills: 95, verge: '#6b5d4a', road: '#5e5f64', rail: 'rail', clouds: 0.5, exp: 1.02, cliff: true, lampsOn: true },
  neon: { sky: ['#070718', '#2a1050', '#ff4d8d'], sun: [0, 6, '#8f7bff', 0.9], hemi: ['#5a5ac8', '#2a1840', 1.35], fog: ['#3a1650', 90, 820],
    land: ['#15142a', '#1b1836'], hills: 22, verge: '#24223c', road: '#3d3d55', rail: 'neon', clouds: 0.2, exp: 1.1, night: true, stars: 1, retro: true, wet: true, lamps: '#ff5fb0', lampsOn: true },
  tunnels: { sky: ['#0a0c10', '#0a0c10', '#12151a'], sun: [0, 80, '#ffe9c4', 0.01], hemi: ['#ffe6c0', '#4a4640', 1.15], fog: ['#1a1b1c', 60, 330],
    land: ['#222', '#222'], hills: 0, verge: '#6b6a66', road: '#5b5c5c', rail: 'none', clouds: 0, exp: 1.05, night: true, indoors: true, lampsOn: true },
  plaza: { sky: ['#060b1e', '#13245a', '#3c4f96'], sun: [160, 35, '#9fb6ff', 0.75], hemi: ['#7f95e0', '#3a3040', 1.5], fog: ['#1c2a58', 110, 820],
    land: ['#2a2c36', '#30313c'], hills: 0, verge: '#55545c', road: '#4a4d58', rail: 'jersey', clouds: 0.25, exp: 1.12, night: true, stars: 0.8, wet: true, lamps: '#ffc878', lampsOn: true },
};

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }`;

function makeSky(th, sunDir) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(th.sky[0]) }, mid: { value: new THREE.Color(th.sky[1]) }, low: { value: new THREE.Color(th.sky[2]) },
      sun: { value: sunDir }, sunC: { value: new THREE.Color(th.sun[2]) }, cloud: { value: th.clouds }, star: { value: th.stars || 0 }, retro: { value: th.retro ? 1 : 0 },
      night: { value: th.night ? 1 : 0 }, time: { value: 0 }, flash: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 top,mid,low,sun,sunC; uniform float cloud,star,retro,night,time,flash; ${NOISE}
    void main(){ vec3 v=normalize(d); float h=max(v.y,0.);
      vec3 c=mix(low,mid,smoothstep(0.,.16,h)); c=mix(c,top,smoothstep(.1,.62,h));
      float s=dot(v,sun);
      if(retro>.5){ // the big striped sun, because of course
        vec3 r=normalize(cross(vec3(0,1,0),sun)); vec3 u=cross(sun,r); vec2 q=vec2(dot(v,r),dot(v,u))/.25; float rr=length(q);
        float cut=step(.0,sin(q.y*30.-1.2)+q.y*2.6+.55); float disc=smoothstep(1.,.985,rr)*step(0.,s)*max(cut,step(.25,q.y));
        vec3 sc=mix(vec3(1.6,.12,.55),vec3(1.9,1.25,.25),clamp(q.y*.5+.5,0.,1.)); c=mix(c,sc,disc*step(0.,v.y)); c+=vec3(.55,.08,.35)*exp(-rr*1.7)*step(0.,s)*.7;
      } else if(night<.5){ c+=sunC*(pow(max(s,0.),900.)*9.+pow(max(s,0.),60.)*.55+pow(max(s,0.),7.)*.24); }
      else { c+=vec3(1.1,1.15,1.3)*smoothstep(.99955,.9997,s)*2.+vec3(.3,.36,.6)*pow(max(s,0.),60.)*.4; }
      if(star>0.){ vec2 g=vec2(atan(v.x,v.z)*60.,v.y*90.); float q=hash(floor(g)); vec2 f=fract(g)-.5; c+=star*step(.975,q)*smoothstep(.22,.0,length(f))*(.5+.5*sin(time*2.+q*90.))*smoothstep(.05,.3,h)*1.3; }
      if(cloud>0.&&v.y>.01){ vec2 p=v.xz/(v.y+.12)*1.15+time*.006; float n=fbm(p*1.4); float a=smoothstep(1.-cloud*.62,1.02-cloud*.18,n)*smoothstep(.01,.2,v.y);
        float lit=clamp(n-fbm(p*1.4+sun.xz*.16),-.2,.25)*2.2; vec3 cc=mix(mid*.75+.12,sunC*(night>.5?.25:1.05),clamp(.5+lit,0.,1.)); if(cloud>.95) cc=mix(top*1.2,low*.85,clamp(.35+lit*1.6,0.,1.)); c=mix(c,cc,a*.88); }
      c+=flash*vec3(.7,.75,.9); gl_FragColor=vec4(c,1.); }`,
  });
  const q = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), m);
  q.frustumCulled = false; q.renderOrder = -10;
  return q;
}

/* Value noise on the CPU, for the shape of the land. */
function noise2(seed) {
  const h = (x, y) => { let n = (x * 374761393 + y * 668265263 + seed * 1442695040) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const one = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v); };
  return (x, y) => one(x, y) * 0.62 + one(x * 2.1 + 9, y * 2.1) * 0.27 + one(x * 4.3, y * 4.3 + 5) * 0.11;
}

export class World {
  constructor(stage, track, mats, renderer, quality) {
    this.stage = stage; this.track = track; this.mats = mats; this.th = THEMES[stage.theme]; this.q = quality;
    this.scene = new THREE.Scene(); this.r = rng(stage.seed * 131 + 7); this.time = 0; this.spinners = []; this.beams = []; this.banners = [];
    const th = this.th, a = th.sun[0] * Math.PI / 180, e = th.sun[1] * Math.PI / 180;
    // Compass is measured from the way the stage starts out.
    this.sunDir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize();
    this.sky = makeSky(th, this.sunDir); this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);
    this.hemi = new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(th.sun[2], th.sun[3]); this.scene.add(this.sun, this.sun.target);
    if (quality.shadows && !th.indoors) {
      this.sun.castShadow = true; const c = this.sun.shadow; c.mapSize.set(quality.shadows, quality.shadows);
      const R = 62; Object.assign(c.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 320 }); c.bias = -0.0006; c.normalBias = 0.05; c.intensity = th.night ? 0.6 : 0.92;
    }
    // Reflections: the sky itself, blurred. This is what makes paint and wet tarmac read.
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), sk = this.sky.clone(); es.add(sk);
    if (th.indoors) { es.background = new THREE.Color('#2b2a28'); es.remove(sk); for (let i = -2; i < 3; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7, 5.5) })); l.position.set(i * 5, 9, 0); es.add(l); } }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(800, 24), new THREE.MeshBasicMaterial({ color: th.land[0] })); floor.rotation.x = -Math.PI / 2; floor.position.y = -6; es.add(floor);
    this.env = pm.fromScene(es, 0, 0.5, 1000); this.scene.environment = this.env.texture; this.scene.environmentIntensity = th.night ? 0.8 : 0.55; pm.dispose();

    this.chunks = new Map(); this.kits = {};
    this.land(); this.road(); this.barriers(); this.gates(); this.dress(); this.flush();
  }

  /* ── land ── */
  land() {
    const { track: t, stage, th } = this, G = 13, reach = th.cliff ? 300 : 340, near = t.lim + 16;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < t.n; i++) { x0 = Math.min(x0, t.x[i]); x1 = Math.max(x1, t.x[i]); z0 = Math.min(z0, t.z[i]); z1 = Math.max(z1, t.z[i]); }
    x0 -= reach; z0 -= reach; const nx = Math.ceil((x1 + reach - x0) / G) + 1, nz = Math.ceil((z1 + reach - z0) / G) + 1;
    const dist = new Float32Array(nx * nz).fill(1e9), sw = new Float32Array(nx * nz), sy = new Float32Array(nx * nz), side = new Float32Array(nx * nz), gap = new Uint8Array(nx * nz);
    const R = Math.ceil(reach / G);
    for (let i = 0; i < t.n; i += 5) {
      const ci = Math.round((t.x[i] - x0) / G), cj = Math.round((t.z[i] - z0) / G), rx = -Math.cos(t.h[i]), rz = Math.sin(t.h[i]);
      for (let j = Math.max(0, cj - R); j <= Math.min(nz - 1, cj + R); j++) for (let k = Math.max(0, ci - R); k <= Math.min(nx - 1, ci + R); k++) {
        const dx = x0 + k * G - t.x[i], dz = z0 + j * G - t.z[i], q = dx * dx + dz * dz; if (q > reach * reach) continue;
        const n = j * nx + k, w = 1 / (q * q + 400); sw[n] += w; sy[n] += w * t.y[i];
        if (q < dist[n]) { dist[n] = q; side[n] = Math.sign(dx * rx + dz * rz); gap[n] = q < 70 * 70 && this.nearGap(i) ? 1 : 0; }
      }
    }
    // Level ground for whatever is at the end of the road.
    const yE = t.y[t.n - 1], hE = t.h[t.n - 1], vx = t.x[t.n - 1] + Math.sin(hE) * 45, vz = t.z[t.n - 1] + Math.cos(hE) * 45;
    const ns = noise2(stage.seed), pos = [], co = [], idx = [], map = new Int32Array(nx * nz).fill(-1);
    const c1 = new THREE.Color(th.land[0]), c2 = new THREE.Color(th.land[1]), rock = new THREE.Color('#7d6a5c'), c = new THREE.Color();
    this.grid = { x0, z0, nx, nz, G, dist };
    for (let n = 0; n < nx * nz; n++) {
      if (dist[n] > reach * reach) continue;
      const k = n % nx, j = (n / nx) | 0, x = x0 + k * G, z = z0 + j * G, d = Math.sqrt(dist[n]); dist[n] = d;
      const a = ns(x / 120 + 50, z / 120 + 50), b = ns(x / 34, z / 34);
      let y = sy[n] / sw[n];
      if (d < near) y -= 2.8; else y += th.hills * sstep(near, 190, d) * (a * 1.5 - 0.35) + (b - 0.5) * 2.2 * sstep(near, 60, d) * (th.hills ? 1 : 0) - 1.2 * (1 - sstep(near, 50, d));
      if (th.cliff) y += side[n] > 0 ? 60 * sstep(near - 4, 85, d) * (0.6 + a * 0.8) : -46 * sstep(near + 6, 110, d) * (0.5 + a);
      if (!th.indoors) y = lerp(yE - 0.4, y, sstep(100, 175, Math.hypot(x - vx, z - vz)));
      if (gap[n]) y -= 15 * (d < 60 ? 1 : 0.5);
      map[n] = pos.length / 3; pos.push(x, y, z);
      c.copy(c1).lerp(c2, clamp(b * 1.8 - 0.4, 0, 1)); if (th.cliff && side[n] > 0) c.lerp(rock, sstep(near, 34, d) * (1 - sstep(60, 110, d)) * 0.85); c.multiplyScalar(0.82 + a * 0.36); co.push(c.r, c.g, c.b);
    }
    for (let n = 0; n < dist.length; n++) if (map[n] < 0) dist[n] = 1e9;
    for (let j = 0; j < nz - 1; j++) for (let k = 0; k < nx - 1; k++) {
      const a = map[j * nx + k], b = map[j * nx + k + 1], d = map[(j + 1) * nx + k], e = map[(j + 1) * nx + k + 1];
      if (a < 0 || b < 0 || d < 0 || e < 0) continue; idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.landY = (x, z) => { const k = clamp(Math.round((x - x0) / G), 0, nx - 1), j = clamp(Math.round((z - z0) / G), 0, nz - 1), m = map[j * nx + k]; return m < 0 ? 0 : pos[m * 3 + 1]; };
    if (!th.indoors) {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: !!th.cliff });
      if (th.retro) { // the glowing grid, drawn in world space so it scrolls properly
        m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=position;');
          s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;').replace('#include <emissivemap_fragment>', 'vec2 gq=abs(fract(wP.xz/13.)-.5); vec2 gw=fwidth(wP.xz/13.); float gl=1.-min(min((.5-gq.x)/gw.x,(.5-gq.y)/gw.y)/1.4,1.); totalEmissiveRadiance+=vec3(.75,.12,1.2)*max(gl,0.)*.9;'); };
      }
      const q = new THREE.Mesh(g, m); q.receiveShadow = true; this.scene.add(q);
    }
    if (t.gap.some(v => v)) {
      const i = t.gap.indexOf(1) + 7, w = new THREE.Mesh(new THREE.PlaneGeometry(700, 90), new THREE.MeshStandardMaterial({ color: '#4a5240', roughness: 0.12, metalness: 0.5 }));
      w.rotation.set(-Math.PI / 2, 0, t.h[i]); w.rotation.order = 'YXZ'; w.rotation.set(-Math.PI / 2, t.h[i], 0); w.position.set(t.x[i], t.y[i] - 11, t.z[i]); this.scene.add(w);
    }
  }
  nearGap(i) { for (let k = -20; k <= 20; k += 4) if (this.track.gap[clamp(i + k, 0, this.track.n - 1)]) return true; return false; }
  clear(x, z) { const g = this.grid, k = Math.round((x - g.x0) / g.G), j = Math.round((z - g.z0) / g.G); return k < 0 || j < 0 || k >= g.nx || j >= g.nz ? 1e9 : g.dist[j * g.nx + k]; }

  /* ── road ── */
  ribbon(da, db, mat, { lift = 0, dropB = 0, dropA = 0, uv = 12, from = 0, to = this.track.n - 1, skipGap = true, uA = 0, uB = 1, follow = true } = {}) {
    const t = this.track, pos = [], uvs = [], idx = [], p = {};
    for (let i = from; i <= to; i++) {
      const s = Math.min(i * DS, t.len - 0.02);
      for (const [d, dr, u] of [[da, dropA, uA], [db, dropB, uB]]) {
        const h = t.h[i]; p.x = t.x[i] - Math.cos(h) * d; p.z = t.z[i] + Math.sin(h) * d;
        p.y = t.y[i] - t.bank[i] * (follow ? d : 0) - (follow ? Math.min(Math.max(0, Math.abs(d) - t.half) * 0.05, 0.35) : 0);
        pos.push(p.x, p.y + lift - dr, p.z); uvs.push(u, s / uv);
      }
      if (i < to && !(skipGap && (t.gap[i] || t.gap[i + 1]))) { const a = (i - from) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
    const q = new THREE.Mesh(g, mat); q.receiveShadow = true; this.scene.add(q); return q;
  }
  road() {
    const { track: t, th, stage, r } = this, H = t.half, lanes = Math.max(2, Math.round(H / 2.7)), onc = stage.traffic.oncoming;
    const wet = th.wet, px = 1024;
    const tex = canvasTex(px, 1024, (g, w, h) => {
      g.fillStyle = th.road; g.fillRect(0, 0, w, h);
      grain(g, w, h, 26000, ['rgba(255,255,255,.055)', 'rgba(0,0,0,.09)', 'rgba(0,0,0,.05)', 'rgba(255,255,255,.03)'], r, 1, 3.4);
      const m = w / (H * 2);                                      // pixels per metre across
      // Two worn, darker tracks per lane.
      for (let i = 0; i < lanes; i++) for (const o of [-0.8, 0.8]) { const x = (i + 0.5) * w / lanes + o * m, gr = g.createLinearGradient(x - m * 0.5, 0, x + m * 0.5, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.13)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - m * 0.5, 0, m, h); }
      for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x += (r() - 0.5) * 70, y += r() * 40); g.stroke(); }
      const line = th.retro ? '#7fe9ff' : th.indoors ? '#e8c637' : '#e9ebe6';
      if (stage.theme !== 'yard') { g.fillStyle = line; for (const x of [0.75 * m, w - 0.95 * m]) g.fillRect(x, 0, 0.2 * m, h); }
      for (let i = 1; i < lanes; i++) {
        const x = i * w / lanes;
        if (onc && i === Math.floor(lanes / 2)) { g.fillStyle = '#e8b637'; g.fillRect(x - 0.24 * m, 0, 0.14 * m, h); g.fillRect(x + 0.1 * m, 0, 0.14 * m, h); }
        else if (!th.indoors) { g.fillStyle = line; for (let k = 0; k < 2; k++) g.fillRect(x - 0.08 * m, k * h / 2 + h * 0.06, 0.16 * m, h * 0.2); }
      }
      // Kerb stripes.
      for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? (th.retro ? '#ff2f8e' : th.indoors ? '#1b1d20' : '#c23a30') : (th.indoors ? '#e8c637' : '#e9ebe6'); g.fillRect(0, k * h / 8, 0.5 * m, h / 8 + 1); g.fillRect(w - 0.5 * m, k * h / 8, 0.5 * m, h / 8 + 1); }
    }, { repeat: true, aniso: 16 });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: wet ? 0.22 : th.indoors ? 0.42 : 0.86, metalness: wet ? 0.12 : th.indoors ? 0.1 : 0, side: THREE.DoubleSide });
    if (wet) { mat.roughnessMap = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, q = 12 + r() * 44, gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, 'rgba(60,60,60,.9)'); gr.addColorStop(1, 'rgba(60,60,60,0)'); g.fillStyle = gr; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.setTransform(1, 0, 0, 1, ox, oy); g.fillRect(x - q, y - q, q * 2, q * 2); } } g.setTransform(1, 0, 0, 1, 0, 0); }, { repeat: true, srgb: false }); mat.roughness = 0.62; }
    this.roadMat = mat;
    this.ribbon(-H, H, mat, { uv: 24 });
    const vt = canvasTex(256, 256, (g, w, h) => { g.fillStyle = th.verge; g.fillRect(0, 0, w, h); grain(g, w, h, 5000, ['rgba(255,255,255,.09)', 'rgba(0,0,0,.14)', 'rgba(0,0,0,.07)'], r, 1, 4); }, { repeat: true });
    vt.repeat.set(2, 1);
    const vm = new THREE.MeshStandardMaterial({ map: vt, roughness: 1, side: THREE.DoubleSide });
    this.ribbon(-t.lim, -H, vm, { uv: 7 }); this.ribbon(H, t.lim, vm, { uv: 7 });
    if (!th.indoors) {
      const sm = new THREE.MeshStandardMaterial({ color: new THREE.Color(th.land[0]).lerp(new THREE.Color(th.verge), 0.35), roughness: 1, side: THREE.DoubleSide });
      this.ribbon(-t.lim - 15, -t.lim, sm, { dropA: 3.4 }); this.ribbon(t.lim, t.lim + 15, sm, { dropB: 3.4 });
    }
    // Ramps: a steel deck with chevrons.
    const chev = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#d9a520'; g.fillRect(0, 0, w, h); g.fillStyle = '#15181d'; for (let k = -1; k < 5; k++) { g.beginPath(); g.moveTo(0, k * 64 + 40); g.lineTo(w / 2, k * 64); g.lineTo(w, k * 64 + 40); g.lineTo(w, k * 64 + 72); g.lineTo(w / 2, k * 64 + 32); g.lineTo(0, k * 64 + 72); g.fill(); } });
    chev.flipY = true;
    const rm = new THREE.MeshStandardMaterial({ map: chev, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide, emissive: '#d9a520', emissiveIntensity: th.night || th.rain ? 0.35 : 0.06, emissiveMap: chev });
    for (const q of t.ramps) {
      const w = q.gap ? H * 2 : q.w, pos = [], uv = [], ix = [], N = 12, p = {};
      for (let i = 0; i <= N; i++) { const s = q.s + q.len * Math.min(i / N, 0.995); for (const e of [-1, 1]) { const d = q.d + e * w / 2; place(t, s, d, p); const u = i / N, y = surfaceY(t, s, q.d) + (sample(t, t.bank, s) * (q.d - d)); pos.push(p.x, y + 0.03, p.z, p.x, y - q.h * u * (0.45 + 0.55 * u) - 0.4, p.z); uv.push(e > 0 ? 1 : 0, u, 0.5, 0); } }
      for (let i = 0; i < N; i++) { const a = i * 4; ix.push(a, a + 2, a + 4, a + 2, a + 6, a + 4, a, a + 4, a + 1, a + 4, a + 5, a + 1, a + 2, a + 3, a + 6, a + 6, a + 3, a + 7); }
      const e = N * 4; ix.push(e, e + 1, e + 2, e + 1, e + 3, e + 2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
      const m = new THREE.Mesh(g, rm); m.castShadow = m.receiveShadow = true; this.scene.add(m);
    }
    // Tunnels.
    let a = -1;
    for (let i = 0; i <= t.n; i++) { const on = i < t.n && t.tunnel[i]; if (on && a < 0) a = i; if (!on && a >= 0) { this.tunnel(a, Math.min(i, t.n - 1)); a = -1; } }
  }

  tunnel(from, to) {
    const { track: t, th, r } = this, W = t.lim + 0.3, inside = th.indoors, hgt = inside ? 6.2 : 7.5;
    const prof = inside ? [[-W, -0.6], [-W, hgt], [W, hgt], [W, -0.6]] : [[-W, -0.6], [-W, 4], [-W * 0.8, 6.4], [-W * 0.42, 7.8], [0, 8.3], [W * 0.42, 7.8], [W * 0.8, 6.4], [W, 4], [W, -0.6]];
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = inside ? '#8d8b86' : '#6e655c'; g.fillRect(0, 0, w, h); grain(g, w, h, 9000, ['rgba(255,255,255,.06)', 'rgba(0,0,0,.1)'], r, 1, 4);
      if (inside) { for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 128) { g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.strokeRect(x + (y / 64 % 2) * 64, y, 128, 64); } }
      else for (let x = 0; x < w; x += 170) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, 0, 8, h); }
    }, { repeat: true });
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
    for (let j = 0; j < prof.length - 1; j++) {
      const pos = [], uv = [], ix = [], [d0, y0] = prof[j], [d1, y1] = prof[j + 1], L = Math.hypot(d1 - d0, y1 - y0);
      for (let i = from; i <= to; i++) for (const [d, y, u] of [[d0, y0, 0], [d1, y1, L / 8]]) { const h = t.h[i]; pos.push(t.x[i] - Math.cos(h) * d, t.y[i] + y, t.z[i] + Math.sin(h) * d); uv.push(i * DS / 8, u); }
      for (let i = 0; i < to - from; i++) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); this.scene.add(new THREE.Mesh(g, m));
    }
    const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(...(inside ? [3.4, 3.0, 2.3] : [3.6, 2.2, 0.8])) });
    const mk = (d, y, w, red) => { const pos = [], ix = []; let n = 0; for (let i = from; i + 2 <= to; i += inside ? 6 : 8) { for (const k of [i, i + 2]) for (const e of [-w, w]) { const h = t.h[k]; pos.push(t.x[k] - Math.cos(h) * (d + e), t.y[k] + y, t.z[k] + Math.sin(h) * (d + e)); } ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); n += 4; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); this.scene.add(new THREE.Mesh(g, red || Object.assign(strip, { side: THREE.DoubleSide }))); };
    if (inside) {
      mk(-3.4, hgt - 0.06, 0.22); mk(3.4, hgt - 0.06, 0.22);
      const pipes = [['#b0483a', W - 0.5, 5.5, 0.17], ['#5f7f9c', W - 1, 5.7, 0.12], ['#b9b48a', -W + 0.5, 5.5, 0.2], ['#777', -W + 1.1, 5.75, 0.1]];
      for (const [c, d, y, rad] of pipes) this.ribbonAt(d, y, rad, c, from, to);
      for (const s of [-1, 1]) this.ribbonAt(s * (W - 0.12), 1.1, 0.12, '#c9a227', from, to);
    } else { mk(-W * 0.55, 7.2, 0.3); mk(W * 0.55, 7.2, 0.3); }
  }
  ribbonAt(d, y, rad, color, from, to) {
    const t = this.track, pos = [], ix = [], N = 6; let n = 0;
    for (let i = from; i <= to; i += 2, n++) for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, h = t.h[i], q = d + Math.cos(a) * rad; pos.push(t.x[i] - Math.cos(h) * q, t.y[i] + y + Math.sin(a) * rad, t.z[i] + Math.sin(h) * q); }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < N; k++) { const a = i * N + k, b = i * N + (k + 1) % N; ix.push(a, a + N, b, b, a + N, b + N); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); this.scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })));
  }

  /* ── instancing ── */
  def(name, fn) { if (!this.kits[name]) { const k = new Kit(); fn(k); this.kits[name] = k.build(); } }
  put(name, x, y, z, yaw = 0, scale = 1, s = 0, tint = null, pitch = 0) {
    const key = name + '|' + Math.floor(s / 320); let c = this.chunks.get(key); if (!c) this.chunks.set(key, c = { name, list: [] });
    c.list.push([x, y, z, yaw, scale, tint, pitch]);
  }
  along(name, s, d, { yaw = 0, scale = 1, dy = 0, land = false, tint = null, min = 0 } = {}) {
    const p = place(this.track, clamp(s, 0, this.track.len - 0.1), d, {});
    if (min && this.clear(p.x, p.z) < min) return null;
    const y = land ? this.landY(p.x, p.z) : p.y; this.put(name, p.x, y + dy, p.z, p.h + yaw, scale, s, tint); return p;
  }
  flush() {
    const o = new THREE.Object3D(), c = new THREE.Color(); o.rotation.order = 'YXZ';
    for (const { name, list } of this.chunks.values()) for (const [m, g] of Object.entries(this.kits[name])) {
      const im = new THREE.InstancedMesh(g, this.mats[m], list.length), lit = m === 'glow' || m === 'dim' || m === 'head' || m === 'tail';
      list.forEach(([x, y, z, yaw, sc, tint, pitch], i) => { o.position.set(x, y, z); o.rotation.set(pitch, yaw, 0); typeof sc === 'number' ? o.scale.setScalar(sc) : o.scale.set(...sc); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (tint) im.setColorAt(i, c.set(tint)); });
      im.castShadow = !lit && !/^(blade|pool)/.test(name); im.receiveShadow = !lit; im.computeBoundingSphere(); this.scene.add(im);
    }
    this.chunks.clear();
  }

  /* ── barriers, lamps ── */
  barriers() {
    const { track: t, th } = this, kind = th.rail; if (kind === 'none') return;
    this.def('jersey', k => { k.slab('matte', [[-0.3, 0], [0.3, 0], [0.12, 0.35], [0.09, 0.95], [-0.09, 0.95], [-0.12, 0.35]], 3.94, '#c2bfb6', { ry: Math.PI / 2, bev: 0 }); k.box('dim', 0.12, 0.12, 0.12, '#ff9a3c', { y: 0.98 }); });
    this.def('rail', k => { k.box('metal', 0.07, 0.34, 4.02, '#aab2be', { y: 0.72 }); k.box('metal', 0.1, 0.06, 4.02, '#c9d0da', { y: 0.72 }); k.box('matte', 0.14, 0.95, 0.14, '#6b5440', { x: 0.1, y: 0.4, z: -1.9 }); k.box('dim', 0.05, 0.1, 0.1, '#ffcf6a', { x: 0, y: 0.93, z: -1.9 }); });
    this.def('fence', k => { for (const z of [-2, 0]) k.box('matte', 0.13, 1.25, 0.13, '#7b6850', { y: 0.55, z }); for (const y of [0.45, 0.8, 1.08]) k.box('matte', 0.05, 0.1, 4.02, '#97836a', { y }); });
    this.def('neon', k => { k.box('matte', 0.25, 0.7, 4.02, '#191a2b', { y: 0.35 }); k.box('glow', 0.1, 0.09, 4.02, '#25d9ff', { y: 0.76 }); });
    this.def('neon2', k => { k.box('matte', 0.25, 0.7, 4.02, '#191a2b', { y: 0.35 }); k.box('glow', 0.1, 0.09, 4.02, '#ff2f9e', { y: 0.76 }); });
    this.def('chev', k => { k.box('matte', 0.1, 1.9, 0.1, '#777', { y: 0.95 }); k.box('dim', 1.5, 0.8, 0.06, '#f0c22a', { y: 1.75 }); for (const e of [-0.4, 0.1, 0.6]) { k.box('matte', 0.13, 0.5, 0.09, '#111', { x: e, y: 1.9, rz: 0.75 }); k.box('matte', 0.13, 0.5, 0.09, '#111', { x: e, y: 1.6, rz: -0.75 }); } });
    const p = {};
    for (let s = 2; s < t.len - 2; s += 4) {
      const i = Math.floor(s / DS); if (t.gap[i] || t.gap[i + 1] || t.gap[Math.max(0, i - 1)] || (t.tunnel[i] && !th.indoors)) continue;
      const slope = -(t.y[Math.min(t.n - 1, i + 1)] - t.y[i]) / DS;
      for (const e of [-1, 1]) { place(t, s, e * (t.lim + 0.25), p); this.put(kind === 'neon' && e > 0 ? 'neon2' : kind, p.x, p.y - 0.05, p.z, p.h + (e < 0 ? Math.PI : 0), [1, 1, 1 + Math.abs(t.k[i]) * t.lim * (Math.sign(t.k[i]) === e ? 0 : 1.1)], s, null, e < 0 ? -slope * 0.98 : slope * 0.98); }
      // Arrow boards on the outside of anything tight.
      if (Math.abs(t.k[i]) > 0.0062 && Math.floor(s / 4) % 4 === 0) { const e = -Math.sign(t.k[i]); this.along('chev', s, e * (t.lim + 0.9), { yaw: t.k[i] > 0 ? Math.PI : Math.PI, scale: [t.k[i] > 0 ? 1 : -1, 1, 1] }); }
    }
    if (th.lamps || th.lampsOn && th.rain) {
      const c = th.lamps || '#ffd9a0';
      this.def('lamp', k => { k.cyl('matte', 0.08, 0.13, 8.5, '#3b414b', { y: 4.25 }); k.bar('matte', [0, 8.4, 0], [2.6, 8.8, 0], 0.07, '#3b414b'); k.box('glow', 0.9, 0.1, 0.3, c, { x: 2.5, y: 8.72 }); });
      const pool = canvasTex(128, 128, g => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.18)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
      const pm = new THREE.MeshBasicMaterial({ map: pool, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, opacity: 0.55 }), pts = [];
      for (let s = 30; s < t.len - 20; s += 42) { if (t.gap[Math.floor(s / 2)]) continue; const e = Math.floor(s / 42) % 2 ? 1 : -1; this.along('lamp', s, e * (t.lim + 0.8), { yaw: e > 0 ? 0 : Math.PI }); pts.push([s, e * (t.lim - 4)]); }
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(19, 19), pm, pts.length), o = new THREE.Object3D(); o.rotation.order = 'YXZ';
      pts.forEach(([s, d], i) => { place(t, s, d, p); o.position.set(p.x, p.y + 0.09, p.z); o.rotation.set(-Math.PI / 2, p.h, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.frustumCulled = false; im.renderOrder = 2; this.scene.add(im);
    }
  }

  /* ── truss gates: the checkpoints, hung the way we'd hang them ── */
  gates() {
    const t = this.track, W = t.lim * 2 + 2, th = this.th, H = th.indoors ? 5.4 : 8.2;
    this.def('gate', k => {
      const truss = (a, b, axis) => { const L = axis === 'x' ? b[0] - a[0] : b[1] - a[1], n = Math.round(L / 1.0), w = 0.28, at = (u, i, j) => axis === 'x' ? [a[0] + u, a[1] + i * w, a[2] + j * w] : [a[0] + i * w, a[1] + u, a[2] + j * w];
        for (const i of [-1, 1]) for (const j of [-1, 1]) k.bar('metal', at(0, i, j), at(L, i, j), 0.045, '#d5dbe3', 6);
        for (let q = 0; q < n; q++) { const u = q * L / n, v = (q + 1) * L / n, f = q % 2 ? 1 : -1; for (const j of [-1, 1]) { k.bar('metal', at(u, -f, j), at(v, f, j), 0.022, '#b9c0cc', 4); k.bar('metal', at(u, j, -f), at(v, j, f), 0.022, '#b9c0cc', 4); } } };
      truss([-W / 2, 0, 0], [-W / 2, H, 0], 'y'); truss([W / 2, 0, 0], [W / 2, H, 0], 'y'); truss([-W / 2, H, 0], [W / 2, H, 0], 'x');
      for (const e of [-1, 1]) k.box('metal', 1.5, 0.1, 1.5, '#3a424d', { x: e * W / 2, y: 0.05 });
      for (let i = -4; i <= 4; i++) { k.box('matte', 0.34, 0.3, 0.34, '#15181d', { x: i * W / 10, y: H - 0.5 }); k.ball('matte', 0.2, '#15181d', { x: i * W / 10, y: H - 0.78 }); k.box('glow', 0.24, 0.05, 0.24, i % 2 ? '#8bff5a' : '#7fd8ff', { x: i * W / 10, y: H - 0.98 }); }
    });
    const beam = this.beamG = new THREE.CylinderGeometry(0.1, 1.15, 11, 14, 1, true); beam.translate(0, -5.5, 0);
    const bm = c => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, k: { value: th.night || th.indoors ? 0.5 : th.rain ? 0.4 : 0.17 } },
      vertexShader: 'varying float u; varying vec3 n,v; void main(){ u=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float k; varying float u; varying vec3 n,v; void main(){ float e=pow(abs(dot(normalize(n),normalize(v))),1.6); gl_FragColor=vec4(c,1.)*e*u*u*k; }' });
    this.beamM = [bm('#8bff5a'), bm('#7fd8ff')];
    const n = Math.max(3, Math.round(t.finish / (this.stage.pace * 20))), fin = t.finish;
    const banner = (s, text, sub, i) => {
      const p = this.along('gate', s, 0), g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = p.h; this.scene.add(g);
      const m = new THREE.MeshBasicMaterial({ map: sign(text, { bg: i < 0 ? '#1a3a10' : '#101418', fg: i < 0 ? '#c8ff8a' : '#e8e337', sub }) }); m.color.setScalar(1.35);
      const q = new THREE.Mesh(new THREE.PlaneGeometry(10, th.indoors ? 1.5 : 2.3), m); q.position.set(0, H + (th.indoors ? 0 : 1.45), -0.4); q.rotation.y = Math.PI; g.add(q);
      for (let j = -4; j <= 4; j++) { const b = new THREE.Mesh(beam, this.beamM[Math.abs(j) % 2]); b.position.set(j * W / 10, H - 0.95, 0); if (th.indoors) b.scale.setScalar(0.42); b.userData.j = j; g.add(b); this.beams.push(b); }
      this.banners.push({ s, m, i });
    };
    banner(24, 'HARVEST OUT RUN', this.stage.name.toUpperCase(), -2);
    for (let i = 1; i <= n; i++) banner(fin * i / n, i === n ? 'LOAD IN' : 'CHECKPOINT', i === n ? this.stage.show[0].toUpperCase() : `${i} OF ${n - 1}`, i === n ? -1 : i);
  }

  /* ── what's beside the road ── */
  /** The scenery stops where the race does, and the venue has the rest to itself. */
  dress() { const t = this.track, all = t.len; t.len = t.road; this[this.stage.theme](); t.len = all; buildVenue(this); }
  scatter(step, [a, b], fn, { from = 40, to = this.track.len, sides = [-1, 1] } = {}) {
    for (let s = from; s < to; s += step * (0.6 + this.r() * 0.8)) for (const e of sides) { if (this.track.tunnel[Math.min(this.track.n - 1, Math.floor(s / 2))] && !this.th.indoors) continue; fn(s, e * (this.track.lim + a + this.r() * (b - a)), e); }
  }
  /** Boxes with windows. Kept in one mesh per 320 m so a street is a handful of draws. */
  facades(list, { lit = 0, style = 'glass' } = {}) {
    const r = this.r, night = lit > 0.4;
    const paint = glow => (g, w, h) => {
      const N = 8; g.fillStyle = glow ? '#000' : style === 'metal' ? '#c6c9cc' : style === 'brick' ? '#b5a18f' : '#aab4bf'; g.fillRect(0, 0, w, h);
      if (style === 'metal') { if (!glow) for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, 0, 5, h); } return; }
      if (!glow) grain(g, w, h, 3000, ['rgba(0,0,0,.07)', 'rgba(255,255,255,.06)'], r, 1, 3);
      const q = rng(5); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const on = q() < lit, X = x * w / N, Y = y * h / N, gw = style === 'glass' ? 0.86 : 0.5, gh = style === 'glass' ? 0.72 : 0.56; const warm = ['#ffd58a', '#ffe9bd', '#cfe4ff', '#ffc070'][(q() * 4) | 0];
        g.fillStyle = glow ? (on ? warm : '#000') : on && night ? warm : ['#2e4152', '#3a5166', '#26384a'][(q() * 3) | 0]; g.fillRect(X + w / N * (1 - gw) / 2, Y + h / N * (1 - gh) / 2, w / N * gw, h / N * gh); }
    };
    const map = canvasTex(512, 512, paint(false), { repeat: true }), em = lit ? canvasTex(512, 512, paint(true), { repeat: true }) : null;
    const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: style === 'glass' ? 0.25 : 0.85, metalness: style === 'glass' ? 0.45 : 0, ...(em ? { emissiveMap: em, emissive: '#fff', emissiveIntensity: night ? 1.15 : 0.3 } : {}) });
    const by = new Map(); for (const b of list) { const k = Math.floor(b.s / 320); by.has(k) ? by.get(k).push(b) : by.set(k, [b]); }
    const C = new THREE.Color();
    for (const bs of by.values()) {
      const pos = [], nor = [], uv = [], co = [];
      const T = style === 'metal' ? 10 : 26;
      for (const { x, y, z, yaw, w, h, d, c } of bs) {
        const cs = Math.cos(yaw), sn = Math.sin(yaw), P = (a, b, e) => [x + a * cs + e * sn, y + b, z - a * sn + e * cs]; C.set(c);
        const ou = Math.floor(x) % 8 / 8, face = (A, B, D, E, n, uw, uh) => { for (const [q, u, v] of [[A, 0, 0], [B, uw, 0], [D, uw, uh], [A, 0, 0], [D, uw, uh], [E, 0, uh]]) { pos.push(...q); nor.push(n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs); uv.push(u / T + ou, v / T); co.push(C.r, C.g, C.b); } };
        const X = w / 2, Z = d / 2; face(P(-X, 0, Z), P(X, 0, Z), P(X, h, Z), P(-X, h, Z), [0, 0, 1], w, h); face(P(X, 0, -Z), P(-X, 0, -Z), P(-X, h, -Z), P(X, h, -Z), [0, 0, -1], w, h); face(P(X, 0, Z), P(X, 0, -Z), P(X, h, -Z), P(X, h, Z), [1, 0, 0], d, h); face(P(-X, 0, -Z), P(-X, 0, Z), P(-X, h, Z), P(-X, h, -Z), [-1, 0, 0], d, h);
        C.multiplyScalar(0.6); face(P(-X, h, Z), P(X, h, Z), P(X, h, -Z), P(-X, h, -Z), [0, 1, 0], 0.1, 0.1);
      }
      const g = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', co, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
      const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; this.scene.add(q);
    }
  }
  block(s, d, w, h, dp, c, min) { const p = place(this.track, Math.min(s, this.track.len - 1), d, {}); if (this.clear(p.x, p.z) < (min ?? this.track.lim + Math.min(w, dp) / 2 + 2)) return null; return { x: p.x, y: Math.min(p.y, this.landY(p.x, p.z)) - 3, z: p.z, yaw: p.h, w, h: h + 3, d: dp, c, s }; }
  board(s, d, text, sub, bg, fg) {
    this.def('post', k => { for (const e of [-2.6, 2.6]) k.box('matte', 0.28, 6.4, 0.28, '#4a505a', { x: e, y: 3.2 }); k.box('matte', 8.3, 3.5, 0.2, '#2a2f37', { y: 7.4 }); });
    const p = this.along('post', s, d, { yaw: d > 0 ? 0.22 : -0.22, min: this.track.lim + 2 }); if (!p) return;
    const m = new THREE.MeshBasicMaterial({ map: sign(text, { bg, fg, sub, h: 210 }) }); if (!this.th.night) m.color.setScalar(0.92); const q = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.25), m); const y = p.h + (d > 0 ? 0.22 : -0.22); q.position.set(p.x - Math.sin(y) * 0.13, p.y + 7.4, p.z - Math.cos(y) * 0.13); q.rotation.y = y + Math.PI; this.scene.add(q);
  }
  boards(list) { const n = list.length; list.forEach((b, i) => this.board(this.track.len * (i + 0.55) / n, (i % 2 ? 1 : -1) * (this.track.lim + 7), ...b)); }

  tree(name, leaf, trunk = '#5a4433') { this.def(name, k => { k.cyl('matte', 0.18, 0.3, 2.6, trunk, { y: 1.3 }, 6); for (const [x, y, z, q] of [[0, 4, 0, 1.9], [1.1, 3.3, 0.4, 1.3], [-0.9, 3.5, -0.6, 1.4], [0.1, 5.1, -0.3, 1.2]]) k.ball('leaf', q, leaf[(x > 0 ? 1 : 0) % leaf.length], { x, y, z, ry: x * 7 }, 1); }); }
  pines() { this.def('pine', k => { k.cyl('matte', 0.2, 0.34, 2, '#4a372b', { y: 1 }, 6); [[2.4, 3.4, 2.6], [2.0, 3.0, 4.4], [1.5, 2.6, 6.1], [0.95, 2.4, 7.7]].forEach(([q, h, y], i) => k.add('leaf', new THREE.ConeGeometry(q, h, 7), ['#2b4a35', '#315540', '#38604a', '#457258'][i], { y, ry: i * 0.6 })); }); }
  grass(colors, n) { this.def('blade', k => { for (let i = 0; i < 7; i++) { const a = i * 0.9, g = new THREE.BufferGeometry(), x = Math.sin(a) * 0.4, z = Math.cos(a) * 0.4, h = 0.6 + (i % 3) * 0.28; g.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.07, 0, z, x + 0.07, 0, z, x + Math.sin(a) * 0.3, h, z + 0.2, x + 0.07, 0, z, x - 0.07, 0, z, x + Math.sin(a) * 0.3, h, z + 0.2], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); k.add('leaf', g, '#ffffff'); } });
    const t = this.track; for (let i = 0; i < n * this.q.density; i++) { const s = this.r() * t.len, e = this.r() < 0.5 ? -1 : 1, d = e * (t.half + 1.6 + Math.pow(this.r(), 1.6) * 16); if (t.gap[Math.floor(s / 2)]) continue; const o = Math.abs(d) - t.lim; this.along('blade', s, d, { yaw: this.r() * 6, scale: 0.8 + this.r() * 1.1, dy: o > 0 ? -o * 0.22 : -0.02, tint: colors[(this.r() * colors.length) | 0] }); } }

  yard() {
    const r = this.r, W = [], cols = ['#c86a3c', '#3c6f9c', '#4f8f5a', '#b03a34', '#d0a63c', '#8b94a3', '#e0ddd4'];
    this.def('container', k => { k.box('matte', 2.44, 2.55, 6.05, '#fff', { y: 1.3 }); for (let z = -2.8; z < 3; z += 0.42) k.box('matte', 2.5, 2.3, 0.14, '#e2e2e2', { y: 1.3, z }); k.box('metal', 0.08, 2.4, 0.1, '#777', { x: 0.4, y: 1.3, z: -3.06 }); k.box('metal', 0.08, 2.4, 0.1, '#777', { x: -0.4, y: 1.3, z: -3.06 }); });
    this.def('trailer', k => { k.box('paint', 2.5, 2.7, 12, '#f0f2f4', { y: 2.5 }); k.box('dim', 2.52, 0.3, 12, '#5fbf3a', { y: 1.9 }); for (const z of [-4.8, -3.7]) for (const x of [-0.95, 0.95]) k.cyl('matte', 0.5, 0.5, 0.5, '#111', { x, y: 0.5, z, rz: Math.PI / 2 }, 12); for (const x of [-0.8, 0.8]) k.box('metal', 0.14, 1.1, 0.14, '#555', { x, y: 0.55, z: 3.8 }); });
    this.def('stack', k => { for (let i = 0; i < 7; i++) k.box('matte', 1.2, 0.13, 1.2, i % 2 ? '#a57a4a' : '#8f6739', { y: 0.1 + i * 0.17, ry: i * 0.05 }); });
    this.def('flood', k => { k.cyl('matte', 0.14, 0.22, 13, '#4a505a', { y: 6.5 }); k.box('matte', 2.6, 0.7, 0.3, '#2a2f37', { y: 13 }); for (const x of [-0.85, 0, 0.85]) k.box('glow', 0.7, 0.5, 0.1, '#ffe2b0', { x, y: 13, z: -0.2 }); });
    this.scatter(58, [16, 30], (s, d) => { const w = 22 + r() * 16, b = this.block(s, d + Math.sign(d) * 8, w, 9 + r() * 6, 38 + r() * 20, ['#c9cdd2', '#a7b5c2', '#d8cfbd', '#8fa08c'][(r() * 4) | 0], this.track.lim + 15); if (b) W.push(b); });
    this.scatter(15, [2.5, 8], (s, d) => { const q = r(); if (q < 0.55) { const n = 1 + Math.floor(r() * 3), y = r() < 0.7 ? 0 : 0.3; for (let i = 0; i < n; i++) this.along('container', s, d, { dy: i * 2.62 - 0.5, yaw: y, tint: cols[(r() * 7) | 0], min: this.track.lim + 2 }); } else if (q < 0.8) this.along('trailer', s, d + Math.sign(d) * 2, { yaw: Math.PI / 2, dy: -0.6, min: this.track.lim + 6 }); else for (let i = 0; i < 3; i++) this.along('stack', s + i * 1.7, d - Math.sign(d) * 1.5, { yaw: r(), dy: -0.3 }); });
    this.scatter(75, [1, 1.5], (s, d) => this.along('flood', s, d));
    this.facades(W, { style: 'metal' });
    this.boards([['HARVEST', 'YARD 1 - RECEIVING', '#1d5c2a', '#fff'], ['14 CASES', 'COUNT THEM TWICE', '#101418', '#e8e337'], ['WRAP IT', 'OVER-UNDER OR NOT AT ALL', '#a33a2a', '#fff'], ['DAYS SINCE', 'LAST FORKLIFT INCIDENT: 0', '#e8e337', '#151a21']]);
  }
  downtown() {
    const r = this.r, G = [], B = []; this.tree('street', ['#5a8f45', '#6da350']);
    const c = ['#b9c6d2', '#8ea3b5', '#d5d2c8', '#a9988a', '#76899c', '#c8b9a4'];
    for (const e of [-1, 1]) for (let s = 10; s < this.track.len; s += 26) { const near = 14 + r() * 26, h = near * (0.9 + r()), b = this.block(s, e * (this.track.lim + 15 + r() * 3), 19, h, 22, c[(r() * 6) | 0]); if (b) (r() < 0.5 ? G : B).push(b); if (r() < 0.62) { const q = this.block(s, e * (this.track.lim + 52 + r() * 40), 26, 50 + r() * 110, 26, c[(r() * 6) | 0]); if (q) G.push(q); } }
    this.def('water', k => { k.cyl('matte', 1.6, 1.6, 2.4, '#8a6a4a', { y: 2.6 }, 12); k.cyl('matte', 0.1, 1.75, 0.9, '#5a4433', { y: 4.2 }, 12); for (const x of [-1, 1]) for (const z of [-1, 1]) k.bar('matte', [x, 0, z], [x, 1.5, z], 0.09, '#444'); });
    for (const b of B) if (r() < 0.4) this.put('water', b.x, b.y + b.h, b.z, 0, 1.3, b.s);
    this.def('signal', k => { k.cyl('matte', 0.1, 0.14, 6.6, '#30363f', { y: 3.3 }); k.bar('matte', [0, 6.5, 0], [6, 6.8, 0], 0.08, '#30363f'); for (const x of [3.4, 5.8]) { k.box('matte', 0.42, 1.2, 0.3, '#1b1f25', { x, y: 6.3 }); k.box('glow', 0.24, 0.24, 0.1, '#46ff7a', { x, y: 5.95, z: -0.16 }); } });
    this.scatter(17, [1.2, 3], (s, d) => this.along('street', s, d, { yaw: r() * 6, scale: 0.8 + r() * 0.35 })); for (let s = 150; s < this.track.len; s += 230) for (const e of [-1, 1]) this.along('signal', s, e * (this.track.lim + 0.7), { yaw: e > 0 ? 0 : Math.PI });
    this.facades(G, { style: 'glass', lit: 0.12 }); this.facades(B, { style: 'brick', lit: 0.08 });
    this.boards([['MERGE', 'LIKE YOU MEAN IT', '#1d5c2a', '#fff'], ['BLACKOUT AV', 'WE SHOW UP. EVENTUALLY.', '#0d0e12', '#ff2436'], ['BBQ', 'NEXT 40 EXITS', '#7a2320', '#ffe9bd'], ['CONSOLE RENTAL', 'COUNTER CLOSES 8:30 SHARP', '#e8e337', '#151a21'], ['CALL TIME', 'WAS TEN MINUTES AGO', '#17324f', '#fff']]);
  }
  countryside(green) {
    const r = this.r; this.tree('oak', green ? ['#3f5a33', '#4a663a'] : ['#6d8a3c', '#8a9a48']);
    this.def('silo', k => { k.cyl('metal', 3, 3, 13, '#c3c9cf', { y: 6.5 }, 18); k.ball('metal', 3, '#aeb6be', { y: 13, s: [1, 0.5, 1] }, 2); for (let y = 2; y < 13; y += 2) k.cyl('metal', 3.06, 3.06, 0.12, '#8d959e', { y }, 18); });
    this.def('barn', k => { k.slab('matte', [[-5, 0], [5, 0], [5, 4.6], [3, 7.4], [0, 8.7], [-3, 7.4], [-5, 4.6]], 15, '#9c3327', { bev: 0, ry: Math.PI / 2 }); for (const [a, b] of [[[-5.3, 4.4], [-3.1, 7.6]], [[-3.1, 7.6], [0, 8.95]], [[0, 8.95], [3.1, 7.6]], [[3.1, 7.6], [5.3, 4.4]]]) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.box('matte', L + 0.1, 0.2, 15.8, '#6d6258', { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, rz: Math.atan2(b[1] - a[1], b[0] - a[0]) }); } for (const z of [-7.55, 7.55]) { k.box('matte', 3.4, 3.8, 0.1, '#f0e9dc', { y: 1.9, z }); k.box('matte', 3.0, 3.4, 0.12, '#7d2a20', { y: 1.8, z }); } });
    this.def('bale', k => { k.cyl('matte', 0.95, 0.95, 1.5, '#d8b65a', { y: 0.95, rz: Math.PI / 2 }, 16); k.cyl('matte', 0.6, 0.6, 1.53, '#c29d44', { y: 0.95, rz: Math.PI / 2 }, 14); });
    this.def('mast', k => { k.cyl('paint', 0.7, 1.5, 48, '#eef1f4', { y: 24 }, 12); k.box('paint', 1.8, 1.9, 5, '#eef1f4', { y: 48.4, z: 0.6 }); });
    this.def('pole', k => { k.cyl('matte', 0.13, 0.17, 9, '#6b5440', { y: 4.5 }, 6); k.box('matte', 2.6, 0.14, 0.14, '#6b5440', { y: 8.4 }); for (const x of [-1.1, 0, 1.1]) k.cyl('glass', 0.06, 0.06, 0.22, '#334', { x, y: 8.6 }, 6); });
    this.scatter(34, [12, 95], (s, d) => { this.along('oak', s, d, { land: true, yaw: r() * 6, scale: 1 + r() * 1.1, min: 34, dy: -0.4 }); });
    this.scatter(60, [12, 60], (s, d) => { for (let i = 0; i < 3; i++) this.along('bale', s + i * 6 + r() * 3, d, { land: true, yaw: r() * 6, min: 30, dy: -0.15 }); });
    this.scatter(460, [30, 48], (s, d, e) => { if (e * (Math.floor(s / 460) % 2 ? 1 : -1) < 0) return; this.along('barn', s, d, { land: true, yaw: 0.5, min: 38, dy: -0.8 }); this.along('silo', s + 17, d, { land: true, min: 38, dy: -0.8 }); this.along('silo', s + 24, d + e * 2, { land: true, min: 38, dy: -2 }); }, { from: 200 });
    for (let s = 20; s < this.track.len; s += 46) this.along('pole', s, -(this.track.lim + 3.5), { dy: -0.7 });
    const blade = new Kit(); for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; blade.box('paint', 0.9, 22, 0.24, '#f4f6f8', { x: -Math.sin(a) * 11, y: Math.cos(a) * 11, rz: a }); } const bg = blade.build().paint;
    this.scatter(300, [85, 170], (s, d) => { const p = this.along('mast', s, d, { land: true, yaw: 0, min: 80 }); if (!p) return; const q = new THREE.Mesh(bg, this.mats.paint); q.position.set(p.x - Math.sin(p.h) * 2.1, this.landY(p.x, p.z) + 48.4, p.z - Math.cos(p.h) * 2.1); q.rotation.y = p.h; q.rotation.order = 'YXZ'; this.scene.add(q); this.spinners.push([q, green ? 2.6 : 0.9]); }, { from: 160 });
  }
  prairie() {
    this.countryside(false); this.grass(['#c9ae52', '#b59c45', '#8f9a42', '#d8c06a'], 9000);
    this.boards([['PRAIRIE', 'YOU ARE LOOKING AT IT', '#5a4a22', '#ffe9bd'], ['FRAGILE', 'THIS MEANS YOU', '#a33a2a', '#fff'], ["WORLD'S LARGEST", 'BALL OF GAFF TAPE - 4 MI', '#e8e337', '#151a21'], ['PIANO MOVERS', 'YOU BREAK IT WE CRY', '#101418', '#e8e337']]);
  }
  storm() {
    this.countryside(true); this.grass(['#6d7434', '#5b6630', '#7d7c3c'], 7000);
    this.boards([['BRIDGE OUT', 'NO REALLY', '#e8721e', '#151a21'], ['SHELTER', 'THAT WAY. YOU ARE GOING THIS WAY.', '#17324f', '#fff'], ['HAIL SALE', 'EVERYTHING DENTED', '#a33a2a', '#fff']]);
  }
  ozark() {
    const r = this.r; this.pines(); this.def('rock', k => { k.ball('leaf', 1, '#83756a', { s: [1.2, 0.8, 1] }); k.ball('leaf', 0.6, '#94867a', { x: 0.8, y: -0.1, z: 0.4 }); });
    for (let k = 0; k < 3; k++) this.scatter(9, [5, 34], (s, d) => this.along('pine', s, d, { land: true, yaw: r() * 6, scale: 0.8 + r() * 1.1, min: 27, dy: -0.8 })); this.scatter(10, [35, 150], (s, d) => { for (let i = 0; i < 3; i++) this.along('pine', s + r() * 9, d + r() * 14, { land: true, yaw: r() * 6, scale: 1 + r() * 1.3, min: 40, dy: -1 }); });
    this.scatter(17, [2, 11], (s, d, e) => this.along('rock', s, d, { yaw: r() * 6, scale: (e > 0 ? 1.3 : 0.7) * (0.6 + r() * 1.3), dy: -0.6 }));
    this.def('portal', k => { const W = this.track.lim + 0.3; for (const e of [-1, 1]) k.box('matte', 4, 9.6, 1.6, '#8d8072', { x: e * (W + 1.9), y: 4 }); k.box('matte', W * 2 + 8, 3.4, 1.6, '#8d8072', { y: 10 }); for (let i = -3; i <= 3; i++) k.box('matte', 1.6, 2.2, 1.9, '#a29585', { x: i * W / 3.4, y: 9.6 }); k.box('glow', W, 0.12, 0.1, '#ffb347', { y: 8.35, z: -0.9 }); });
    const t = this.track; for (let i = 1; i < t.n; i++) if (t.tunnel[i] !== t.tunnel[i - 1]) this.along('portal', i * 2, 0, { yaw: t.tunnel[i] ? 0 : Math.PI });
    // A hill over the top, or the tunnel is a tube in a field.
    this.boards([['FALLING ROCK', 'ALSO RISING ROCK', '#e8e337', '#151a21'], ['STEEP GRADE', 'TRUCKS USE LOWER GEAR AND PRAYER', '#e8e337', '#151a21'], ['SCENIC VIEW', 'EYES ON THE ROAD', '#5a3a1e', '#ffe9bd'], ['CAVE TOURS', 'NOT THIS ONE', '#17324f', '#fff']]);
  }
  neon() {
    const r = this.r, G = []; for (const e of [-1, 1]) for (let s = 20; s < this.track.len; s += 48) { if (r() < 0.25) continue; const b = this.block(s, e * (this.track.lim + 60 + r() * 120), 20 + r() * 18, 30 + r() * 120, 24, ['#4a4a7c', '#3c3f6e', '#5a3f78'][(r() * 3) | 0]); if (b) G.push(b); }
    this.facades(G, { style: 'glass', lit: 0.62 });
    const tones = ['#ff2f9e', '#25d9ff', '#ffb52f', '#8bff5a'];
    tones.forEach((c, i) => { this.def('arch' + i, k => { const W = this.track.lim + 1.4, n = 14; for (let q = 0; q < n; q++) { const a = Math.PI * q / n, b = Math.PI * (q + 1) / n, f = u => [Math.cos(u) * W, Math.sin(u) * 11.5, 0]; k.bar('glow', f(a), f(b), 0.13, c, 6); } }); this.def('pyr' + i, k => { for (let q = 0; q < 3; q++) { const w = 7 - q * 2, y = q * 3; for (const [a, b] of [[[-w, y, -w], [w, y, -w]], [[w, y, -w], [w, y, w]], [[w, y, w], [-w, y, w]], [[-w, y, w], [-w, y, -w]], [[-w, y, -w], [0, 12, 0]], [[w, y, w], [0, 12, 0]]]) k.bar('glow', a, b, 0.09, c, 5); } }); this.def('palm' + i, k => { let x = 0; for (let q = 0; q < 5; q++) { k.bar('dim', [x, q * 1.7, 0], [x + 0.16 * q, (q + 1) * 1.7, 0], 0.09, c, 5); x += 0.16 * q; } for (let q = 0; q < 7; q++) { const a = q * 0.9; k.bar('glow', [x, 8.5, 0], [x + Math.cos(a) * 1.7, 9.2, Math.sin(a) * 1.7], 0.06, c, 4); k.bar('glow', [x + Math.cos(a) * 1.7, 9.2, Math.sin(a) * 1.7], [x + Math.cos(a) * 3, 7.8, Math.sin(a) * 3], 0.05, c, 4); } }); });
    for (let s = 200; s < this.track.len - 100; s += 620) for (let q = 0; q < 6; q++) this.along('arch' + (q % 4), s + q * 15, 0);
    this.scatter(34, [3, 9], (s, d) => this.along('palm' + ((r() * 4) | 0), s, d, { yaw: r() * 6, dy: -0.6 })); this.scatter(150, [22, 45], (s, d) => this.along('pyr' + ((r() * 4) | 0), s, d, { land: true, yaw: r(), min: 34, dy: 0.5 }));
    this.boards([['BLACKOUT AV', 'LIGHTS OUT', '#0d0e12', '#ff2436'], ['VACANCY', 'NO QUESTIONS', '#2a0f3c', '#ff7fd0'], ['DINER', 'OPEN 25 HOURS', '#0f2a3c', '#7fe9ff'], ['EXIT 816', 'KC LIVE / LOADING DOCK', '#1d5c2a', '#fff'], ['LAST COFFEE', 'BEFORE LOAD-IN', '#3c200f', '#ffcf7f']]);
  }
  tunnels() {
    const r = this.r, t = this.track; this.def('road case', k => { k.box('matte', 1.2, 1.1, 0.8, '#20262f', { y: 0.72 }); for (const y of [0.2, 1.25]) k.box('metal', 1.24, 0.07, 0.84, '#aab2be', { y }); for (const x of [-0.58, 0.58]) k.box('metal', 0.07, 1.1, 0.84, '#aab2be', { x, y: 0.72 }); k.box('dim', 0.5, 0.2, 0.83, '#5fbf3a', { y: 0.8 }); });
    this.def('door', k => { k.box('matte', 0.2, 3.2, 3.4, '#5b4a3a', { y: 1.6 }); k.box('metal', 0.26, 3.4, 0.14, '#888', { y: 1.7, z: 1.75 }); k.box('metal', 0.26, 3.4, 0.14, '#888', { y: 1.7, z: -1.75 }); k.box('metal', 0.26, 0.14, 3.6, '#888', { y: 3.4 }); k.box('glow', 0.12, 0.36, 1.1, '#ff3a2a', { x: 0.05, y: 3.85 }); });
    this.def('crew', k => { for (const e of [-0.12, 0.12]) k.box('matte', 0.17, 0.85, 0.2, '#23282f', { x: e, y: 0.42 }); k.box('matte', 0.5, 0.65, 0.28, '#15181d', { y: 1.15 }); k.box('dim', 0.3, 0.1, 0.02, '#5fbf3a', { y: 1.3, z: -0.15 }); k.ball('matte', 0.15, '#c98f6b', { y: 1.65 }, 2); k.bar('matte', [0.28, 1.4, 0], [0.5, 1.95, 0], 0.06, '#15181d'); k.bar('matte', [-0.28, 1.4, 0], [-0.36, 0.95, -0.1], 0.06, '#15181d'); });
    this.def('arrow', k => { k.box('dim', 0.04, 0.9, 4, '#e8c637', { y: 0 }); });
    for (let s = 30; s < t.len - 30; s += 13 + r() * 9) { const e = r() < 0.5 ? -1 : 1, i = Math.floor(s / 2); if (Math.abs(t.k[i]) > 0.004 && Math.sign(t.k[i]) === e) continue; const q = r(); if (q < 0.55) { for (let n = 0; n < 1 + r() * 4; n++) { this.along('road case', s + n * 1.35, e * (t.lim - 0.55), { yaw: Math.PI / 2 }); if (r() < 0.45) this.along('road case', s + n * 1.35, e * (t.lim - 0.55), { yaw: Math.PI / 2, dy: 1.15 }); } } else if (q < 0.8) this.along('door', s, e * (t.lim + 0.22), { yaw: e > 0 ? Math.PI : 0 }); else this.along('crew', s, e * (t.lim - 0.8), { yaw: e > 0 ? Math.PI / 2 : -Math.PI / 2 }); }
    for (let i = 0; i < 7; i++) { const s = t.len * (i + 0.6) / 7, txt = [['TO STAGE', 'PROBABLY'], ['QUIET PLEASE', 'SHOW IN PROGRESS'], ['CATERING', 'CREW ONLY. NOT YOU, VANCE.'], ['DOCK 4', 'MIND THE GAP'], ['LOW CLEARANCE', "11'-8"], ['LOST?', 'SO WAS THE LAST GUY'], ['TO STAGE', 'DEFINITELY']][i]; const p = place(t, s, 0, {}), m = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.4), new THREE.MeshBasicMaterial({ map: sign(txt[0], { sub: txt[1], bg: '#1d5c2a', fg: '#fff' }) })); m.position.set(p.x, p.y + 5.2, p.z); m.rotation.y = p.h + Math.PI; this.scene.add(m); }
  }
  plaza() {
    const r = this.r, B = [], t = this.track, bulbs = ['#ff3b2f', '#38ff6a', '#3f7dff', '#ffc93f', '#ff6ae0', '#f7f7ff'];
    bulbs.forEach((c, i) => this.def('edge' + i, k => k.box('glow', 0.22, 0.22, 1, c)));
    const edge = (b) => { const i = (r() * 6) | 0, cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), P = (a, e) => [b.x + a * cs + e * sn, b.z - a * sn + e * cs], top = b.y + b.h; const X = b.w / 2 + 0.1, Z = b.d / 2 + 0.1;
      for (const y of [top, b.y + 3 + (b.h - 3) * 0.55]) { for (const e of [-Z, Z]) { const [x, z] = P(0, e); this.put('edge' + i, x, y, z, b.yaw + Math.PI / 2, [1, 1, b.w], b.s); } for (const a of [-X, X]) { const [x, z] = P(a, 0); this.put('edge' + i, x, y, z, b.yaw, [1, 1, b.d], b.s); } }
      for (const a of [-X, X]) for (const e of [-Z, Z]) { const [x, z] = P(a, e); this.put('edge' + i, x, b.y + b.h / 2, z, 0, [1, 1, b.h], b.s, null, Math.PI / 2); } };
    for (const e of [-1, 1]) for (let s = 12; s < t.len; s += 29) { const h = 9 + r() * 12, b = this.block(s, e * (t.lim + 14 + r() * 3), 18, h, 23, ['#c9a98a', '#b98f6e', '#d6c0a2'][(r() * 3) | 0]); if (!b) continue; B.push(b); edge(b);
      if (r() < 0.2) { const q = { ...b, w: 7, d: 7, h: b.h + 14 + r() * 9 }; B.push(q); edge(q); this.def('dome', k => { k.add('matte', new THREE.ConeGeometry(5.3, 5, 4), '#a5472f', { ry: Math.PI / 4 }); k.ball('glow', 0.4, '#ffc93f', { y: 2.8 }); }); this.put('dome', q.x, q.y + q.h + 2.4, q.z, q.yaw, 1, s); } }
    this.facades(B, { style: 'brick', lit: 0.55 }); const G = []; for (const e of [-1, 1]) for (let s = 40; s < t.len; s += 90) { const b = this.block(s, e * (t.lim + 90 + r() * 60), 28, 50 + r() * 90, 28, '#50587c'); if (b) G.push(b); } this.facades(G, { style: 'glass', lit: 0.5 });
    this.def('fairy', k => { k.cyl('matte', 0.16, 0.26, 2.6, '#3a2f28', { y: 1.3 }, 6); k.ball('leaf', 2, '#1f3326', { y: 4 }); for (let i = 0; i < 40; i++) { const a = i * 2.4, y = 1 - i / 20, q = Math.sqrt(1 - y * y); k.box('glow', 0.09, 0.09, 0.09, i % 3 ? '#ffd98a' : '#fff4d6', { x: Math.cos(a) * q * 2.08, y: 4 + y * 2.05, z: Math.sin(a) * q * 2.08 }); } }); this.scatter(17, [1.4, 2.6], (s, d) => this.along('fairy', s, d, { yaw: r() * 6, scale: 0.8 + r() * 0.3 }));
    this.boards([['NELSON-ATKINS', 'STRAIGHT ON. NO PRESSURE.', '#1a0f24', '#ffd98a'], ['BLACKOUT AV', 'IT WAS LIKE THAT WHEN WE GOT HERE', '#0d0e12', '#ff2436'], ['MIC CHECK', 'ONE TWO. ONE TWO.', '#17324f', '#fff'], ['LOAD IN', 'STRAIGHT ON', '#1d5c2a', '#fff']]);
  }

  /** Each frame: follow the camera with the sky and sun, turn what turns. */
  update(dt, cam, focus) {
    this.time += dt; this.sky.position.copy(cam.position); this.sky.material.uniforms.time.value = this.time;
    const d = 130; const sn = 2; const fx = Math.round(focus.x / sn) * sn, fz = Math.round(focus.z / sn) * sn;
    this.sun.position.set(fx + this.sunDir.x * d, focus.y + Math.max(0.24, this.sunDir.y) * d, fz + this.sunDir.z * d); this.sun.target.position.set(fx, focus.y, fz);
    for (const [q, v] of this.spinners) q.rotation.z += v * dt;
    for (const [m, a, h] of this.bobs) m.position.y = Math.max(0, Math.sin(this.time * 7 + a)) * h;
    for (const b of this.beams) { const j = b.userData.j; b.rotation.z = Math.sin(this.time * 1.1 + j * 0.7) * 0.5; b.rotation.x = Math.sin(this.time * 0.8 + j) * 0.35 - 0.2; }
  }
  passed(i) { for (const b of this.banners) if (b.i === i) b.m.color.set(0.5, 1.6, 0.6); }
  dispose() {
    this.env.dispose(); const kept = new Set(Object.values(this.mats));
    this.scene.traverse(o => { if (o.geometry && !o.userData.keep) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isLight && o.shadow?.map) o.shadow.map.dispose(); const m = o.material; if (m && !kept.has(m) && !o.userData.keep && !m.userData.keep) { for (const k of ['map', 'emissiveMap', 'roughnessMap']) m[k]?.dispose(); m.dispose(); } });
  }
}
