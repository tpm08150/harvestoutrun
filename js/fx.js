/* ── Smoke, sparks, rain, rubber ──────────────────────────────────────
   Two particle pools (one that covers, one that glows), a ring of skid
   marks, and the weather. Everything has a fixed size and is reused: nothing
   is created while you drive.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';

class Pool {
  constructor(n, additive) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n);
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.a = new Float32Array(n); this.grow = new Float32Array(n); this.g = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.s, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 500 } },
      vertexShader: 'attribute vec4 col; attribute float size; varying vec4 c; uniform float h; void main(){ c=col; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; vec4 q=projectionMatrix*vec4(p.xy,min(p.z+size*.55,-.3),1.); gl_Position.z=q.z/q.w*gl_Position.w; gl_PointSize=min(size*h/max(-p.z,.1),420.); }',
      fragmentShader: `varying vec4 c; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=${additive ? 'pow(max(1.-d,0.),1.5)' : 'smoothstep(1.,.15,d)'}*c.a; if(a<.004) discard; gl_FragColor=vec4(c.rgb,a); }` });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 5; this.obj.userData.keep = true;
  }
  add(x, y, z, vx, vy, vz, r, g, b, a, size, life, grow = 0, grav = 0) {
    const i = this.i = (this.i + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b, a], i * 4);
    this.s[i] = size; this.a[i] = a; this.life[i] = this.max[i] = life; this.grow[i] = grow; this.g[i] = grav;
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.s[i] = 0; continue; }
      this.life[i] -= dt; const k = i * 3; this.v[k + 1] -= this.g[i] * dt; const dr = this.g[i] > 4 ? 1 : 1 - 1.4 * dt; this.v[k] *= dr; this.v[k + 2] *= dr;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt; this.s[i] += this.grow[i] * dt; this.c[i * 4 + 3] = this.a[i] * Math.max(0, this.life[i] / this.max[i]);
    }
    const at = this.geo.attributes; at.position.needsUpdate = at.col.needsUpdate = at.size.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.s.fill(0); }
}
const R = (a = 1) => (Math.random() - 0.5) * 2 * a;

export class Fx {
  constructor() {
    this.smoke = new Pool(700, false); this.spark = new Pool(900, true);
    const N = this.N = 900; this.si = 0; this.sp = new Float32Array(N * 12); this.sa = new Float32Array(N * 4); this.lastSkid = [null, null];
    const g = this.sg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3)); g.setAttribute('al', new THREE.BufferAttribute(this.sa, 1));
    const ix = new Uint16Array(N * 6); for (let i = 0; i < N; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.skids = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float al; varying float a; void main(){ a=al; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.01,.01,.012,a); }' }));
    this.skids.frustumCulled = false; this.skids.userData.keep = true; this.skids.renderOrder = 1;
    const M = this.M = 1400, rp = this.rp = new Float32Array(M * 6); this.rs = new Float32Array(M * 3); for (let i = 0; i < M; i++) this.rs.set([R(32), Math.random() * 24, R(32)], i * 3);
    const rg = this.rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#c4d4d0', transparent: true, opacity: 0.3, depthWrite: false, fog: false })); this.rain.frustumCulled = false; this.rain.visible = false; this.rain.userData.keep = true;
    this.objs = [this.skids, this.smoke.obj, this.spark.obj, this.rain];
  }
  attach(scene, th) { for (const o of this.objs) scene.add(o); this.smoke.clear(); this.spark.clear(); this.sa.fill(0); this.sg.attributes.al.needsUpdate = true; this.lastSkid = [null, null]; this.rain.visible = !!th.rain; }
  detach() { for (const o of this.objs) o.removeFromParent(); }

  puff(x, y, z, vx, vz, c = [0.8, 0.8, 0.82], a = 0.3, size = 0.9, life = 0.9) { this.smoke.add(x + R(0.15), y + 0.15, z + R(0.15), vx * 0.25 + R(0.8), 0.7 + Math.random(), vz * 0.25 + R(0.8), ...c, a, size, life * (0.7 + Math.random() * 0.5), 3.2, -0.4); }
  sparks(x, y, z, vx, vz, n = 10, c = [3, 1.8, 0.6]) { for (let i = 0; i < n; i++) this.spark.add(x, y, z, vx * 0.6 + R(6), 1.5 + Math.random() * 5, vz * 0.6 + R(6), ...c, 1, 0.16, 0.35 + Math.random() * 0.4, 0, 17); }
  flame(x, y, z, vx, vz) { const h = Math.random(); this.spark.add(x + R(0.1), y + R(0.08), z + R(0.1), vx * 0.72 + R(1), R(0.4), vz * 0.72 + R(1), 0.5 + h * 0.6, 1.7, 0.5 + h * 1.6, 0.9, 0.75, 0.2, -2.2, 0); }
  splash(x, y, z, vx, vz) { for (let i = 0; i < 7; i++) this.smoke.add(x + R(1), y + 0.1, z + R(1), vx * 0.5 + R(4), 2 + Math.random() * 4, vz * 0.5 + R(4), 0.74, 0.82, 0.86, 0.35, 0.45, 0.6, 1.5, 15); }
  glitter(x, y, z, c, n = 14) { for (let i = 0; i < n; i++) this.spark.add(x, y + 0.6, z, R(5), 1 + Math.random() * 5, R(5), ...c, 1, 0.34, 0.6, -0.3, 8); }
  burst(x, y, z, c) { for (let i = 0; i < 80; i++) { const a = Math.random() * 6.283, u = R(1), q = Math.sqrt(1 - u * u), v = 17 + Math.random() * 5; this.spark.add(x, y, z, Math.cos(a) * q * v, u * v, Math.sin(a) * q * v, ...c, 1, 2.0, 1.5 + Math.random() * 0.8, -0.5, 5); } }

  /** Two tyre marks. Each new quad joins on to the last one. */
  skid(w, x, y, z, nx, nz, a) {
    const L = this.lastSkid[w], hw = 0.13, A = [x - nx * hw, y, z - nz * hw], B = [x + nx * hw, y, z + nz * hw];
    if (a > 0.03 && L && Math.hypot(x - L.x, z - L.z) < 4) { const i = this.si = (this.si + 1) % this.N; this.sp.set([...L.A, ...L.B, ...A, ...B], i * 12); this.sa.set([L.a, L.a, a, a], i * 4); this.sg.attributes.position.needsUpdate = this.sg.attributes.al.needsUpdate = true; }
    this.lastSkid[w] = a > 0.03 ? { x, z, A, B, a } : null;
  }
  update(dt, cam, vx, vz, h) {
    this.smoke.mat.uniforms.h.value = this.spark.mat.uniforms.h.value = h; this.smoke.step(dt); this.spark.step(dt);
    if (this.rain.visible) { const { rs, rp } = this; for (let i = 0; i < this.M; i++) { const k = i * 3, q = i * 6; rs[k + 1] -= 32 * dt; rs[k] -= vx * dt; rs[k + 2] -= vz * dt; if (rs[k + 1] < -5) rs[k + 1] += 24; for (const e of [0, 2]) { if (rs[k + e] > 32) rs[k + e] -= 64; if (rs[k + e] < -32) rs[k + e] += 64; }
      const x = cam.x + rs[k], y = cam.y + rs[k + 1], z = cam.z + rs[k + 2]; rp[q] = x; rp[q + 1] = y; rp[q + 2] = z; rp[q + 3] = x + vx * 0.018; rp[q + 4] = y + 0.75; rp[q + 5] = z + vz * 0.018; } this.rg.attributes.position.needsUpdate = true; }
  }
}

/** The tornado: a leaning funnel of moving noise, with things going round it. */
export function makeTornado() {
  const g = new THREE.Group(), pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(new THREE.Vector2(3 + Math.pow(u, 2.1) * 52, u * 150)); }
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 } },
    vertexShader: 'uniform float t; varying vec2 u; varying float n; void main(){ u=uv; vec3 p=position; p.x+=sin(t*.9+p.y*.035)*p.y*.1; p.z+=cos(t*.7+p.y*.03)*p.y*.08; vec4 q=modelViewMatrix*vec4(p,1.); n=abs(dot(normalize(normalMatrix*normal),normalize(-q.xyz))); gl_Position=projectionMatrix*q; }',
    fragmentShader: `uniform float t; varying vec2 u; varying float n; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float v(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p=vec2(u.x*14.-t*3.2+u.y*9.,u.y*9.-t*.5); p.x=mod(p.x,14.); float q=v(p)*.6+v(p*2.3)*.4; float a=(.45+q*.75)*smoothstep(0.,.35,n)*smoothstep(1.,.72,u.y); gl_FragColor=vec4(mix(vec3(.10,.115,.09),vec3(.34,.37,.29),q),a*.93); }` });
  const f = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), m); f.renderOrder = 4; g.add(f);
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.6, 0.3), new THREE.MeshStandardMaterial({ color: '#4b4436' }), 90), o = new THREE.Object3D(); bits.frustumCulled = false; g.add(bits);
  return { g, update(time) { m.uniforms.t.value = time; for (let i = 0; i < 90; i++) { const y = (i * 13.7 + time * (4 + i % 5)) % 70, r = 6 + y * 0.35 + (i % 7) * 1.6, a = i * 2.1 + time * (3.4 - y * 0.02); o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); o.rotation.set(time * 3 + i, time * 2, i); o.scale.setScalar(0.4 + (i % 4) * 0.4); o.updateMatrix(); bits.setMatrixAt(i, o.matrix); } bits.instanceMatrix.needsUpdate = true; } };
}
