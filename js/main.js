/* ── Harvest Out Run 2 ────────────────────────────────────────────────
   Ties it together: input, the camera, the menus, and drawing whatever the
   simulation (sim.js) says is happening. The simulation always runs in fixed
   120 Hz steps and drawing blends between the last two, so the frame rate
   changes how smooth it looks and never how it drives.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { STAGES, CAST, stageById } from './stages.js';
import { RIGS, rigById } from './rigs.js';
import { clamp, lerp, locate, place, sample, surfaceY } from './track.js';
import { STEP, respawn, wrap } from './physics.js';
import { Sim, autopilot } from './sim.js';
import { Gfx, QUALITY } from './gfx.js';
import { World } from './world.js';
import { build, animate } from './models.js';
import { Kit, materials } from './kit.js';
import { Fx, makeTornado } from './fx.js';
import * as audio from './audio.js';
import * as mem from './board.js';
import { COLORS, MINE, MOST, autoField, extend, names, pack, pose, poseLive, standings } from './race.js';
import { Room, initials, knock, openDoor } from './live.js';
import { $, esc, fmt, face, radio, radioClear, isTalking, pop, steer } from './ui.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const thumbs = matchMedia('(hover:none) and (pointer:coarse)').matches;
const mats = materials();
let gfx, fx;
let mode = 'boot';                      // menu | intro | count | race | over | pause
let run = null;                         // everything about the stage on screen
const screen = $('#screen');
const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { e.hidden = true; }, 1800); };

/* ── input ───────────────────────────────────────────────────────── */
const key = { left: 0, right: 0, gas: 0, brake: 0, drift: 0, boost: 0 }, touch = { left: 0, right: 0, brake: 0, drift: 0, boost: 0 };
const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyX: 'boost' };
/** ⚠️ By what is being typed into, not by game state: every shortcut here is a
 *  letter, and this is what stops one eating a character out of a name. */
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
addEventListener('keydown', e => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  audio.wake();
  const driving = mode === 'race' || mode === 'count';
  if (!e.repeat) {
    if (e.code === 'KeyM') return toast(audio.toggle());
    if (e.code === 'KeyN') return toast(audio.skipTrack());
    if (e.code === 'KeyC' && driving) return camera();
    if ((e.code === 'KeyP' || e.code === 'Escape') && (driving || mode === 'pause')) return mode === 'pause' ? resume() : pause();
    if (e.code === 'Escape' && mode === 'menu' && !room) return title();
    if (e.code === 'KeyR' && mode === 'race') return void unstick();
    if (e.code === 'KeyT' && driving && !run.live) return void again();
  }
  if (driving) { const k = MAP[e.code]; if (k) { key[k] = 1; e.preventDefault(); } return; }
  if (e.code.startsWith('Arrow')) { steer(screen, e.code); e.preventDefault(); }
});
addEventListener('keyup', e => { const k = MAP[e.code]; if (k) key[k] = 0; });
const letGo = () => { for (const k in key) key[k] = 0; for (const k in touch) touch[k] = 0; document.querySelectorAll('.held').forEach(b => b.classList.remove('held')); };
addEventListener('blur', letGo);
for (const [id, k] of [['#tL', 'left'], ['#tR', 'right'], ['#tB', 'brake'], ['#tD', 'drift'], ['#tX', 'boost']]) {
  const b = $(id), on = v => e => { e.preventDefault(); touch[k] = v; b.classList.toggle('held', !!v); if (v) { audio.wake(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } } };
  b.addEventListener('pointerdown', on(1)); b.addEventListener('pointerup', on(0)); b.addEventListener('pointercancel', on(0)); b.addEventListener('contextmenu', e => e.preventDefault());
}
let padWas = [];
function gamepad() {
  const p = [...(navigator.getGamepads?.() || [])].find(Boolean); if (!p) return null;
  const b = i => p.buttons[i]?.value || 0, hit = i => b(i) > 0.5 && !padWas[i], ax = p.axes[0] || 0, dz = Math.abs(ax) < 0.12 ? 0 : ax;
  if (hit(9)) { if (mode === 'pause') resume(); else if (mode === 'race') pause(); }
  if (mode !== 'race' && mode !== 'count') { for (const [i, k] of [[12, 'ArrowUp'], [13, 'ArrowDown'], [14, 'ArrowLeft'], [15, 'ArrowRight']]) if (hit(i)) steer(screen, k); if (hit(0)) { audio.wake(); document.activeElement?.click?.(); } }
  padWas = p.buttons.map(q => q.value > 0.5);
  return { steer: dz || b(15) - b(14), gas: b(7) > 0.1, brake: b(6) > 0.1, drift: b(0) > 0.5 || b(5) > 0.5, boost: b(2) > 0.5 || b(1) > 0.5 };
}
function input() {
  const g = run.pad || {}, s = key.right + touch.right - key.left - touch.left;
  return { steer: clamp(s || g.steer || 0, -1, 1), gas: !!(key.gas || g.gas || (thumbs && !touch.brake)), brake: !!(key.brake || touch.brake || g.brake), drift: !!(key.drift || touch.drift || g.drift), boost: !!(key.boost || touch.boost || g.boost) };
}

/* ── small things on the road ─────────────────────────────────────── */
const kit = fn => { const k = new Kit(); fn(k); return k.build(); };
const THINGS = {
  cone: kit(k => { k.box('matte', 0.5, 0.06, 0.5, '#24282e', { y: 0.03 }); k.cyl('matte', 0.05, 0.2, 0.75, '#ff6a2a', { y: 0.42 }); k.cyl('dim', 0.105, 0.145, 0.17, '#f6f6f2', { y: 0.5 }); }),
  barrel: kit(k => { k.cyl('matte', 0.36, 0.42, 1.1, '#ff6a2a', { y: 0.55 }, 14); for (const y of [0.42, 0.8]) k.cyl('dim', 0.4, 0.42, 0.16, '#f6f6f2', { y }, 14); }),
  pallet: kit(k => { for (let i = 0; i < 4; i++) k.box('matte', 1.2, 0.13, 1.2, i % 2 ? '#a57a4a' : '#8f6739', { y: 0.1 + i * 0.17, ry: i * 0.06 }); }),
  case: kit(k => { k.box('matte', 1.1, 0.8, 0.75, '#20262f', { y: 0.55 }); for (const y of [0.17, 0.93]) k.box('metal', 1.14, 0.06, 0.79, '#aab2be', { y }); for (const x of [-0.54, 0.54]) k.box('metal', 0.06, 0.8, 0.79, '#aab2be', { x, y: 0.55 }); k.box('dim', 0.5, 0.2, 0.78, '#5fbf3a', { y: 0.55 }); }),
  bale: kit(k => { k.cyl('matte', 0.95, 0.95, 1.5, '#d8b65a', { y: 0.95, rz: Math.PI / 2 }, 16); k.cyl('matte', 0.6, 0.6, 1.53, '#c29d44', { y: 0.95, rz: Math.PI / 2 }, 14); }),
  sign: kit(k => { k.cyl('metal', 0.05, 0.05, 2, '#8b94a3', { y: 1 }); k.box('dim', 0.9, 0.9, 0.05, '#e8a020', { y: 2, rz: Math.PI / 4 }); }),
  rock: kit(k => { k.ball('leaf', 1, '#7d6f64', {}, 1); k.ball('leaf', 0.6, '#8f8176', { x: 0.5, y: 0.35, z: 0.2 }); }),
  roll: kit(k => { k.cyl('matte', 0.95, 0.95, 1.5, '#d8b65a', { rz: Math.PI / 2 }, 16); k.cyl('matte', 0.5, 0.5, 1.54, '#b18d3a', { rz: Math.PI / 2 }, 8); }),
  spool: kit(k => { for (const x of [-0.6, 0.6]) k.cyl('matte', 0.8, 0.8, 0.1, '#a57a4a', { x, rz: Math.PI / 2 }, 16); k.cyl('matte', 0.5, 0.5, 1.1, '#121418', { rz: Math.PI / 2 }, 14); k.box('glow', 1.32, 0.12, 0.12, '#ff2436'); }),
  i_case: kit(k => { k.box('matte', 1.3, 0.95, 0.9, '#28313c', { y: 1.2 }); for (const y of [0.76, 1.64]) k.box('metal', 1.36, 0.08, 0.96, '#dfe5ec', { y }); for (const x of [-0.64, 0.64]) k.box('metal', 0.08, 0.95, 0.96, '#dfe5ec', { x, y: 1.2 }); k.box('glow', 0.66, 0.28, 0.96, '#7dff4a', { y: 1.2 }); }),
  i_coffee: kit(k => { k.cyl('paint', 0.42, 0.32, 1.0, '#f4efe4', { y: 1.2 }, 16); k.cyl('glow', 0.44, 0.4, 0.38, '#ff9a2e', { y: 1.22 }, 16); k.cyl('matte', 0.45, 0.45, 0.13, '#2b2320', { y: 1.75 }, 16); }),
  i_tape: kit(k => { k.add('matte', new THREE.TorusGeometry(0.42, 0.2, 10, 22), '#16181c', { y: 1.2 }); k.add('glow', new THREE.TorusGeometry(0.62, 0.05, 6, 26), '#5fd0ff', { y: 1.2 }); }),
  i_clock: kit(k => { k.cyl('paint', 0.62, 0.62, 0.2, '#f4f6f8', { y: 1.3, rx: Math.PI / 2 }, 24); k.add('glow', new THREE.TorusGeometry(0.64, 0.08, 6, 26), '#ffe24a', { y: 1.3 }); k.box('matte', 0.07, 0.42, 0.24, '#111', { y: 1.46 }); k.box('matte', 0.32, 0.07, 0.24, '#111', { x: 0.13, y: 1.3 }); }),
};
function thing(name) { const g = new THREE.Group(); for (const [m, q] of Object.entries(THINGS[name])) { const o = new THREE.Mesh(q, mats[m]); o.castShadow = m !== 'glow' && m !== 'dim'; g.add(o); } return g; }
const shade = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, alphaMap: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 8, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.55, '#999'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() });
const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const under = (w, l) => { const q = new THREE.Mesh(flat, shade); q.scale.set(w * 1.5, 1, l * 1.25); q.position.y = 0.05; q.renderOrder = 1; return q; };

/* ── a stage, on screen ───────────────────────────────────────────── */
function makeRun(stage, opt) {
  dropRun();
  const sim = new Sim(stage, opt), world = new World(stage, sim.track, mats, gfx.renderer, gfx.q), th = world.th;
  const me = build(sim.car.rig.id, mats), R = { sim, world, th, stage, opt, me, acc: 0, t: 0, prev: {}, cars: new Map(), things: [], fly: [], cam: { x: 0, y: 0, z: 0, yaw: sim.car.yaw, fov: 62, shake: 0 }, roll: 0, pitch: 0, rollV: 0, pitchV: 0, lift: 0, hurt: 0, blur: 0, flash: 0, bolt: 6, said: new Set(), rec: [], fire: 0, pad: null, endT: 0 };
  me.shade = under(sim.car.rig.w, sim.car.rig.l); world.scene.add(me.group, me.shade);
  // Other people's runs, see-through and in their own colour, and your own best.
  R.ghosts = (opt.ghosts || []).map(q => { const g = build(q.rig, mats); if (q.live) q.looks = []; const mt = new THREE.MeshBasicMaterial({ color: q.color, transparent: true, opacity: q.me ? 0.18 : 0.3, depthWrite: false }); g.group.traverse(o => { if (o.isMesh) { q.looks?.push([o, o.material, mt]); o.material = mt; o.castShadow = false; } }); g.tails.length = 0; const n = tag(q); g.group.add(n); world.scene.add(g.group); return Object.assign(q.live ? q : { ...q }, { m: g, tag: n, s: 14, i: 0, at: {}, lead: 0, start: { x: sim.car.x, y: sim.car.y, z: sim.car.z, yaw: sim.car.yaw } }); });
  R.live = !!opt.live; R.sent = 0;
  // Someone we haven't heard from for a moment is probably still following the road.
  const on = {}, to = {}; for (const g of R.ghosts) if (g.live) g.road = (o, far) => { const { track } = sim; locate(track, o.x, o.z, g.hint, on); g.hint = on.i; const up = o.y - surfaceY(track, on.s, on.d), s = Math.min(on.s + far, track.len - 1), h = place(track, on.s, on.d, to).h; place(track, s, on.d, to); o.x = to.x; o.y = to.y + Math.max(0, up); o.z = to.z; o.yaw += wrap(to.h - h); };
  R.field = R.ghosts.filter(g => !g.me); R.field.forEach((g, i) => { g.row = i; });            // names at their own height, for when they bunch up
  if (th.lampsOn) {
    const l = R.head = new THREE.SpotLight('#fff0cf', th.night ? 95 : 60, 95, 0.52, 0.75, 1); world.scene.add(l, l.target);
  }
  for (const p of sim.props) { const o = thing(p.kind); place(sim.track, p.s, p.d, p.at = {}); o.position.set(p.at.x, p.at.y, p.at.z); o.rotation.y = p.at.h + p.yaw; world.scene.add(o); p.obj = o; R.things.push([p.s, o]); }
  for (const p of sim.items) { const o = thing('i_' + p.kind); place(sim.track, p.s, p.d, p.at = {}); o.position.set(p.at.x, p.at.y, p.at.z); world.scene.add(o); p.obj = o; R.things.push([p.s, o, p]); }
  if (sim.puddles.length) { const m = new THREE.MeshStandardMaterial({ color: '#3a4648', roughness: 0.04, metalness: 0.95, transparent: true, opacity: 0.8, alphaMap: shade.alphaMap, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); for (const p of sim.puddles) { const o = new THREE.Mesh(flat, m), q = place(sim.track, p.s + p.len / 2, p.d, {}); o.scale.set(p.w * 1.5, 1, p.len * 1.4); o.position.set(q.x, q.y + 0.03, q.z); o.rotation.y = q.h; world.scene.add(o); } }
  if (sim.tornado) { R.tornado = makeTornado(); world.scene.add(R.tornado.g); }
  if (R.th.rain) { R.boltMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.4, 7), fog: false, side: THREE.DoubleSide })); R.boltMesh.visible = false; R.boltMesh.frustumCulled = false; world.scene.add(R.boltMesh); }
  fx.attach(world.scene, th); snap(R); camReset(R); run = R;
  gfx.renderer.compile(world.scene, gfx.camera);
  return R;
}
function dropRun() { if (!run) return; fx.detach(); run.world.dispose(); run = null; }
const snap = R => { const c = R.sim.car; R.prev = { x: c.x, y: c.y, z: c.z, yaw: c.yaw }; };

/** Loading takes a moment on a slow machine: say so, and let that paint first. */
function loadStage(stage, opt, then) {
  mode = 'load'; radioClear(); $('#hud').hidden = $('#touch').hidden = $('#count').hidden = true;
  screen.className = 'screen full'; screen.innerHTML = `<div class="load"><h2>${esc(stage.name)}</h2><p class="lede">Loading the truck&hellip;</p></div>`;
  setTimeout(() => { try { makeRun(stage, opt); then(); } catch (e) { console.error(e); screen.innerHTML = '<div class="load"><h2>That didn\'t load</h2><p class="lede">Refresh the page and try again.</p></div>'; } }, 40);
}

/* ── camera ───────────────────────────────────────────────────────── */
const LOC = {}, ARR = {};
const CAMS = ['Chase', 'Far', 'Hood'];
function camera() { mem.save.cam = (mem.save.cam + 1) % CAMS.length; mem.keep(); toast('Camera: ' + CAMS[mem.save.cam]); }
function camReset(R) { const c = R.sim.car; R.cam.yaw = c.yaw; R.cam.y = c.y + 3; R.cam.gy = c.y; }
function moveCam(R, x, y, z, yaw, dt) {
  const c = R.sim.car, cam = gfx.camera, k = R.cam, view = R.demo ? 1 : mem.save.cam, tall = c.rig.id === 'boxtruck' || c.rig.id === 'blackout' ? 1.7 : c.rig.id === 'scissor' ? 0.7 : 0;
  // How much higher the chase camera rides: enough to see the road over the roof.
  const over = { boxtruck: [3.3, 1.6], blackout: [2.8, 1.4], scissor: [1.7, 0.6], van: [0.7, 0] }[c.rig.id] || [0, 0];
  const pct = c.speed / c.rig.top; let px, py, pz, tx, ty, tz;
  const portrait = clamp(1.15 - cam.aspect, 0, 0.7);
  if (R.sim.state === 'won' && R.endT > 0.9 && !R.demo) {
    // Arrived: rise up behind the rig, off to one side, and look at the show.
    const t = R.sim.track, e = place(t, t.len - 0.1, 0, ARR), u = clamp((R.endT - 0.9) / 4.6, 0, 1), q = u * u * (3 - 2 * u), a = e.h + Math.PI + 0.42 + (calm ? 0 : Math.sin(R.t * 0.12) * 0.1), d = c.rig.l + lerp(6, 10, q) + portrait * 6;
    R.from ||= { x: cam.position.x, y: cam.position.y, z: cam.position.z, fov: k.fov };
    const X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, Y = y + (R.th.indoors ? 5.4 : 5.8) + tall * 1.6, f = R.from; px = lerp(f.x, X, q); py = lerp(f.y, Y, q); pz = lerp(f.z, Z, q);
    tx = lerp(x, e.x + Math.sin(e.h) * 35, lerp(0.3, 0.9, q)); tz = lerp(z, e.z + Math.cos(e.h) * 35, lerp(0.3, 0.9, q)); ty = lerp(y + 1.5, e.y + 8.5, q); k.fov = lerp(f.fov, 56, q);
  } else if (mode === 'intro' || mode === 'menu' && !R.demo) {
    const a = c.yaw + 2.5 + R.t * (calm ? 0.05 : 0.16), d = c.rig.l * 0.7 + 5.5; px = x + Math.sin(a) * d; pz = z + Math.cos(a) * d; py = y + 2.1 + tall; tx = x; ty = y + 1.2 + tall * 0.3; tz = z; k.fov = 50;
  } else if (mode === 'count' || mode === 'pause' && R.count > 0) {
    const u = clamp(1 - R.count / 3, 0, 1), e = u * u * (3 - 2 * u), a = c.yaw + Math.PI * (calm ? 1 : lerp(0.25, 1, e)), d = lerp(6, 7.4 + c.rig.l * 0.34, e) + (view === 1 ? 3 * e : 0); px = x + Math.sin(a) * d; pz = z + Math.cos(a) * d; py = y + lerp(1.2, 3.1 + over[0], e); tx = x + Math.sin(c.yaw) * 5 * e; tz = z + Math.cos(c.yaw) * 5 * e; ty = y + 1.35 + tall * 0.7; k.fov = lerp(48, 62, e); k.yaw = c.yaw; k.gy = y;
  } else if (view === 2) {
    const s = Math.sin(yaw), q = Math.cos(yaw), f = c.rig.l * 0.5 - 0.3; px = x + s * f; pz = z + q * f; py = y + (tall ? 2 : 1.45); tx = px + s * 20; tz = pz + q * 20; ty = py + R.pitch * -12 - 0.6; k.fov = lerp(k.fov, 72 + 14 * pct + (c.boosting ? 8 : 0), dt * 4);
  } else {
    const vyaw = c.speed > 6 ? Math.atan2(c.vx, c.vz) : yaw, want = yaw + wrap(vyaw - yaw) * 0.45; k.yaw += wrap(want - k.yaw) * Math.min(1, dt * 7);
    const d = (view === 1 ? 11.5 : 7.2) + c.rig.l * 0.36 + over[1] + (c.boosting ? 1 : 0) + portrait * 3; k.gy = lerp(k.gy, y, Math.min(1, dt * (c.ground ? 11 : 6)));
    px = x - Math.sin(k.yaw) * d; pz = z - Math.cos(k.yaw) * d; py = k.gy + (view === 1 ? 4.6 : 3.0) + over[0] + portrait * 1.4;
    // Stay over the road: behind a barrier there are trees and buildings to sit inside.
    const edge = locate(R.sim.track, px, pz, Math.max(0, c.i - 5), LOC), lim = R.sim.track.lim - 0.3; if (Math.abs(edge.d) > lim) { const e = edge.d - Math.sign(edge.d) * lim; px += Math.cos(edge.h) * e; pz -= Math.sin(edge.h) * e; }
    const i = Math.max(0, c.s - d * 0.9), floor = surfaceY(R.sim.track, i, clamp(c.d, -R.sim.track.lim, R.sim.track.lim)); if (floor > -900) py = Math.max(py, (floor < y - 30 ? y : floor) + 1.7);
    if (R.sim.track.tunnel[c.i]) py = Math.min(py, sample(R.sim.track, R.sim.track.y, i) + (R.th.indoors ? 5.3 : 7));
    tx = x + Math.sin(k.yaw) * 7; tz = z + Math.cos(k.yaw) * 7; ty = lerp(k.gy, y, 0.5) + 1.5 + over[0] * 0.42; k.fov = lerp(k.fov, 59 + 15 * pct + (c.boosting ? 9 : 0), Math.min(1, dt * 4));
  }
  k.shake = Math.max(0, k.shake - dt * 2.4); const sh = calm ? 0 : k.shake * k.shake * 0.7 + (c.offroad && mode === 'race' ? 0.035 * pct : 0) + (c.boosting ? 0.02 : 0);
  cam.position.set(px + (Math.random() - 0.5) * sh, py + (Math.random() - 0.5) * sh, pz + (Math.random() - 0.5) * sh); cam.up.set(0, 1, 0); cam.lookAt(tx, ty, tz); if (!calm && mode === 'race') cam.rotateZ(clamp(c.w * 0.022 * pct, -0.05, 0.05));
  const tall2 = k.fov * Math.PI / 180, need = 2 * Math.atan(Math.tan(27 * Math.PI / 180) / cam.aspect); cam.fov = Math.min(98, Math.max(tall2, need) * 180 / Math.PI); cam.updateProjectionMatrix();
}

/* ── drawing what the sim says ────────────────────────────────────── */
const P = {}, Q = {};
function poseMover(R, o, m, late) {
  const t = R.sim.track, s = clamp(o.s + o.v * late, 1, t.len - 1); place(t, s, o.d, P); const y = o.wy != null ? Math.max(o.wy, P.y) : P.y; m.group.position.set(P.x, y, P.z);
  const slope = (sample(t, t.y, s + 2) - sample(t, t.y, s - 2)) / 4; m.group.rotation.set(-Math.atan(slope) * o.dir, P.h + o.yaw + (o.dir < 0 ? Math.PI : 0), sample(t, t.bank, s) * o.dir, 'YXZ');
}
function draw(R, dt) {
  const { sim, world, me } = R, c = sim.car, a = clamp(R.acc / STEP, 0, 1), p = R.prev; R.t += dt;
  const x = lerp(p.x, c.x, a), y = lerp(p.y, c.y, a), z = lerp(p.z, c.z, a), yaw = p.yaw + wrap(c.yaw - p.yaw) * a, tr = sim.track, sn = Math.sin(yaw), cs = Math.cos(yaw), still = mode === 'pause', live = dt > 0 && !still;

  // Body: leans out of corners, squats, dives, follows the road or the arc of a jump.
  if (live) {
    const lat = clamp(c.w * c.speed * 0.0045, -0.16, 0.16) * (c.rig.mass > 4 ? 1.25 : 1), lon = clamp(((R.lastV ?? c.vf ?? 0) - (c.vf || 0)) / dt * 0.0016, -0.05, 0.075); R.lastV = c.vf || 0;
    const h = Math.min(dt, 1 / 40); R.rollV += ((lat - R.roll) * 130 - R.rollV * 13) * h; R.roll += R.rollV * h; R.pitchV += ((lon - R.pitch) * 120 - R.pitchV * 12) * h; R.pitch += R.pitchV * h;
  }
  const L = c.rig.l * 0.36, sN = surfaceY(tr, c.s + L, c.d), sT = surfaceY(tr, c.s - L, c.d), ground = clamp((sN - sT) / (2 * L), -0.4, 0.4), air = clamp(c.vy / Math.max(12, c.speed), -0.45, 0.4);
  R.slope = lerp(R.slope ?? 0, c.ground ? ground : air, Math.min(1, dt * (c.ground ? 16 : 5)));
  me.group.position.set(x, y, z); me.group.rotation.set(-Math.atan(R.slope), yaw, sample(tr, tr.bank, c.s), 'YXZ');
  const rough = c.offroad && live ? Math.sin(R.t * 61) * 0.035 * clamp(c.speed / 20, 0, 1) : 0; me.body.rotation.set(R.pitch + rough * 0.3, 0, -R.roll); me.body.position.y = rough + Math.abs(R.roll) * 0.12;
  me.group.visible = !(mem.save.cam === 2 && (mode === 'race' || mode === 'pause' && !(R.count > 0)) && !R.demo && sim.state === 'racing');
  animate(me, mats, { v: c.vf || 0, steer: c.steer, brake: !!c.brake || c.drifting, dt: live ? dt : 0 });
  const gy = surfaceY(tr, c.s, c.d); me.shade.visible = gy > y - 30; me.shade.position.set(x, gy + 0.05, z); me.shade.rotation.y = yaw;
  if (R.head) { R.head.position.set(x + sn * (c.rig.l / 2 - 0.2), y + 1.5, z + cs * (c.rig.l / 2 - 0.2)); R.head.target.position.set(x + sn * 32, y + R.slope * 32 - 0.6, z + cs * 32); }

  // Traffic and rivals: built the first time they come into view.
  let made = 0; for (const o of sim.movers()) {
    const ds = o.s - c.s, seen = !o.gone && ds > -40 && ds < 430; let m = R.cars.get(o.id);
    if (!m) { if (!seen || made++ > 1) continue; m = build(o.kind, mats, { seed: o.tint, tint: o.rival && o.kind !== 'blackout' ? '#24262d' : null }); m.group.add(under(o.w, o.l)); if (o.rival) m.group.add(tag(o)); world.scene.add(m.group); R.cars.set(o.id, m); }
    m.group.visible = seen; if (!seen) continue; poseMover(R, o, m, R.acc); m.body.rotation.z = clamp(-o.vd * 0.02, -0.15, 0.15); animate(m, mats, { v: Math.abs(o.v), steer: 0, brake: o.hitT > 0 || (!o.rival && o.v * o.dir < o.cruise * o.dir - 2), dt: live ? dt : 0 });
  }
  for (const q of R.things) { const ds = q[0] - c.s, it = q[2]; q[1].visible = ds > -14 && ds < 260 && !(it && it.got); if (it && q[1].visible) { q[1].rotation.y = R.t * 2.4 + q[0]; q[1].position.y = it.at.y + Math.sin(R.t * 3 + q[0]) * 0.12; } }
  for (const b of sim.rollers) {
    if (!b.obj) { if (!b.on) continue; b.obj = thing(b.kind === 'bale' ? 'roll' : b.kind); b.obj.scale.setScalar(b.r); world.scene.add(b.obj); }
    b.obj.visible = !b.gone; if (b.gone) continue; place(tr, clamp(b.s, 0, tr.len - 1), b.d, P); const out = Math.max(0, Math.abs(b.d) - tr.lim); b.obj.position.set(P.x, P.y + b.r * 0.95 + out * 1.2 + (b.kind === 'rock' ? Math.abs(Math.sin(b.a * 0.7)) * 0.7 : 0), P.z); b.obj.rotation.set(b.v ? b.a : 0, P.h + (b.v ? 0 : Math.PI / 2), b.v ? 0 : b.a, 'YXZ');
    if (live && b.kind === 'rock' && Math.random() < 0.5) fx.puff(P.x, P.y, P.z, 0, 0, [0.5, 0.44, 0.4], 0.35, 1.4, 1);
  }
  for (let i = R.fly.length - 1; i >= 0; i--) { const f = R.fly[i]; if (live) { f.t += dt; f.vy -= 20 * dt; f.o.position.x += f.vx * dt; f.o.position.y += f.vy * dt; f.o.position.z += f.vz * dt; f.o.rotation.x += f.sx * dt; f.o.rotation.z += f.sz * dt; if (f.o.position.y < f.gy) { f.o.position.y = f.gy; f.vy *= -0.4; f.vx *= 0.7; f.vz *= 0.7; f.sx *= 0.6; } } f.o.visible = true; if (f.t > 2.4) { f.o.visible = false; f.o.removeFromParent(); R.fly.splice(i, 1); } }

  for (const g of R.ghosts) { where(g, R.live ? R.now || 0 : sim.t); const p = g.m.group, dist = Math.hypot(g.at.x - x, g.at.z - z); p.visible = (sim.state === 'racing' || R.live) && !g.gone && mode !== 'count' && dist > 3.5 && dist < 320;
    // Someone racing right now looks like the real thing until they're close enough to be in your way.
    if (g.live) { const near = dist < (g.near ? 13 : 10); if (near !== g.near) { g.near = near; for (const [o, solid, thin] of g.looks) o.material = near ? thin : solid; } }
    p.position.set(g.at.x, g.at.y, g.at.z); p.rotation.set(0, g.at.yaw, 0); const k = clamp(dist / 23, 1.1, 6); g.tag.scale.set(3.6 * k, 0.9 * k, 1); g.tag.position.y = 3.9 + k * (0.7 + (g.row || 0) * 0.62); }

  // Smoke, dirt, flame, rubber.
  if (live && mode !== 'intro') {
    const rx = -cs, rz = sn, hw = me.base.xb || me.base.x, slide = c.ground ? clamp((Math.abs(c.slip) - 0.1) * 3.4 + (c.brake && c.speed > 12 ? 0.35 : 0), 0, 1) : 0;
    for (const e of [-1, 1]) { const wx = x + sn * me.base.b + rx * e * hw, wz = z + cs * me.base.b + rz * e * hw; fx.skid(e < 0 ? 0 : 1, wx, y + 0.035, wz, rx, rz, c.offroad ? (c.ground ? 0.25 : 0) : slide * 0.62);
      if (slide > 0.18 && !c.offroad && Math.random() < slide * 60 * dt) fx.puff(wx, y, wz, c.vx, c.vz, R.th.wet ? [0.7, 0.76, 0.8] : [0.86, 0.86, 0.88], 0.32 * slide, 1.0, 1); if (c.offroad && c.speed > 8 && Math.random() < 45 * dt) fx.puff(wx, y, wz, c.vx, c.vz, R.th.dust || [0.58, 0.5, 0.38], 0.36, 1.1, 0.9); if (R.th.wet && !R.th.night && c.ground && c.speed > 18 && Math.random() < 40 * dt) fx.puff(wx, y, wz, c.vx, c.vz, [0.72, 0.78, 0.8], 0.2, 0.9, 0.6);
      if (c.boosting) for (let q = 0; q < 2; q++) fx.flame(x - sn * c.rig.l * 0.5 + rx * e * c.rig.w * 0.3, y + 0.5, z - cs * c.rig.l * 0.5 + rz * e * c.rig.w * 0.3, c.vx, c.vz); }
  }
  // Weather.
  if (R.tornado) { const q = sim.tornado; place(tr, clamp(q.s, 0, tr.len - 1), q.d, Q); R.tornado.g.position.set(Q.x, Q.y - 3, Q.z); if (live) R.tornado.update(R.t); if (sim.state === 'won' && !R.demo) { const u = clamp(1 - R.endT / 4, 0, 1); R.tornado.g.visible = u > 0.01; R.tornado.g.scale.set(u, 1, u); fx.rain.visible = u > 0; R.bolt = 9; } }
  if (R.boltMesh) { if (live) R.bolt -= dt; if (R.bolt <= 0) { R.bolt = 4 + Math.random() * 7; strike(R, x, y, z, yaw); } R.flash = Math.max(0, R.flash - dt * 3.2); R.boltMesh.visible = R.flash > 0.45; const f = R.flash * (calm ? 0.1 : 0.55); world.sky.material.uniforms.flash.value = f; world.hemi.intensity = R.th.hemi[2] + f * 3; }
  if (/plaza|neon/.test(R.stage.theme) && live && (R.stage.theme === 'plaza' && c.s > tr.finish * 0.8 || sim.state === 'won')) { R.fire -= dt; if (R.fire <= 0) { R.fire = sim.state === 'won' ? 0.35 : 0.8; const d = 150 + Math.random() * 60, h = yaw + (Math.random() - 0.5) * 1.3, cc = [[3, 0.6, 0.5], [0.6, 3, 0.9], [0.7, 1.2, 3.4], [3, 2.2, 0.6], [2.8, 0.7, 2.6]][(Math.random() * 5) | 0]; fx.burst(x + Math.sin(h) * d, y + 55 + Math.random() * 35, z + Math.cos(h) * d, cc); audio.sfx.pop(); } }

  moveCam(R, x, y, z, yaw, Math.max(dt, 1e-4)); world.update(live ? dt : 0, gfx.camera, me.group.position); fx.update(live ? dt : 0, gfx.camera.position, c.vx, c.vz, gfx.h * gfx.renderer.getPixelRatio() / (2 * Math.tan(gfx.camera.fov * Math.PI / 360)));
  R.hurt = Math.max(0, R.hurt - dt * 2.2); R.blur = lerp(R.blur, !calm && mode === 'race' ? (c.boosting ? 1 : clamp((c.speed / c.rig.top - 0.8) * 1.2, 0, 0.35)) : 0, Math.min(1, dt * 5));
  gfx.render(world.scene, R.th, { blur: R.blur, hurt: R.hurt * 0.55, time: R.t });
}
const where = (g, t) => (g.live ? poseLive : pose)(g, t, g.at);
function strike(R, x, y, z, yaw) {
  R.flash = 1; const a = yaw + (Math.random() - 0.5) * 1.2, d = 230 + Math.random() * 150, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, rx = -Math.cos(a), rz = Math.sin(a), pos = [], fork = (o, h, w, n) => { let q = o; for (let i = 0; i < n && h > -10; i++) { const o2 = q + (Math.random() - 0.5) * 22, h2 = h - 9 - Math.random() * 9; for (const [u, v, s] of [[q, h, -w], [q, h, w], [o2, h2, w], [q, h, -w], [o2, h2, w], [o2, h2, -w]]) pos.push(X + rx * (u + s), y + v, Z + rz * (u + s)); if (w > 0.5 && Math.random() < 0.2) fork(o2, h2, w * 0.45, 4); q = o2; h = h2; } };
  fork(0, 170, 0.9, 20); R.boltMesh.geometry.dispose(); R.boltMesh.geometry = new THREE.BufferGeometry(); R.boltMesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (mode === 'race') setTimeout(audio.sfx.thunder, 350 + d * 2);
}
function tag(o) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '34px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#0a0c10'; g.fillStyle = o.color || '#ff8a94'; g.strokeText(o.name.toUpperCase(), 128, 44); g.fillText(o.name.toUpperCase(), 128, 44); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, fog: false })); s.scale.set(3.6, 0.9, 1); s.position.y = 4.6; s.renderOrder = 8; return s; }

/* ── events from the sim ──────────────────────────────────────────── */
function hear(R, e) {
  const { sim, world, me } = R, c = sim.car, loud = !R.demo, at = (side, out = c.rig.w / 2) => [c.x - Math.cos(c.th) * side * out, c.y + 0.7, c.z + Math.sin(c.th) * side * out];
  const snd = loud ? audio.sfx : null;
  switch (e.t) {
    case 'wall': R.cam.shake = Math.max(R.cam.shake, clamp(e.hard / 14, 0.25, 1.1)); fx.sparks(...at(e.side), c.vx, c.vz, 8 + e.hard); snd?.crash(e.hard / 30); break;
    case 'scrape': if (Math.random() < 0.3) { fx.sparks(...at(e.side), c.vx, c.vz, 2); if (Math.random() < 0.3) snd?.scrape(); } break;
    case 'crash': R.cam.shake = Math.max(R.cam.shake, clamp(e.hard / 13, 0.3, 1.4)); fx.sparks(...at(e.side), c.vx, c.vz, 10 + e.hard); snd?.crash(e.hard / 32); break;
    case 'smash': { const p = e.prop, f = 0.55 + Math.random() * 0.5; snd?.smash(); R.fly.push({ o: p.obj, t: 0, vx: c.vx * f + (Math.random() - 0.5) * 7, vz: c.vz * f + (Math.random() - 0.5) * 7, vy: 4 + Math.random() * 6, sx: Math.random() * 16 - 8, sz: Math.random() * 16 - 8, gy: p.at.y }); const i = R.things.findIndex(q => q[1] === p.obj); if (i >= 0) R.things.splice(i, 1); break; }
    case 'land': R.pitchV += clamp(e.hard * 0.04, 0, 0.9); if (e.hard > 6) { R.cam.shake = Math.max(R.cam.shake, clamp(e.hard / 24, 0, 0.8)); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) fx.puff(...at(s), c.vx, c.vz, [0.7, 0.68, 0.64], 0.3, 1.2, 0.7); snd?.crash(e.hard / 70); if (e.hard > 10) fx.sparks(c.x, c.y + 0.2, c.z, c.vx, c.vz, 14); } break;
    case 'damage': if (!loud) break; R.hurt = Math.min(1, R.hurt + e.n * 0.12); if (e.n >= 1) { const b = $('#cargoBox'); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); } break;
    case 'hustle': if (loud) pop(e.label); break;
    case 'whoosh': snd?.whoosh(); break;
    case 'splash': snd?.splash(); fx.splash(c.x, c.y, c.z, c.vx, c.vz); break;
    case 'boost': snd?.boost(); break;
    case 'pickup': { const k = { case: [0.8, 3, 0.7], coffee: [3, 1.5, 0.5], tape: [0.6, 1.8, 3], clock: [3, 2.6, 0.6] }[e.kind]; fx.glitter(e.item.at.x, e.item.at.y, e.item.at.z, k); snd?.gem(e.kind); if (!loud) break; if (e.kind === 'clock') pop('+3 SECONDS', 'gate'); if (e.kind === 'tape') pop('GAFF TAPE +12%'); break; }
    case 'gate': world.passed(e.i + 1); if (!loud) break; snd.gate(); if (e.add) pop(`CHECKPOINT +${e.add}s`, 'gate'); else pop('CHECKPOINT', 'gate'); split(R, e); if (R.live) { (R.mine ||= [])[e.i] = e.at; room?.r.gate(e.i, e.at); } break;
    case 'fell': if (loud) { pop('IN THE RIVER', 'bad'); snd.splash(); } camReset(R); snap(R); fx.lastSkid = [null, null]; break;
    case 'respawn': camReset(R); snap(R); fx.lastSkid = [null, null]; break;
    case 'drop': break;
    case 'roller': if (loud && e.kind === 'rock' && !R.said.has('rock')) { R.said.add('rock'); pop('ROCKS!', 'bad'); } break;
    case 'won': case 'failed': if (loud && e.t === 'won') pop(R.stage.show[0].toUpperCase(), 'gate'); if (loud) over(R); break;
  }
}
function unstick() { if (!run || run.sim.state !== 'racing') return; respawn(run.sim.car, run.sim.track, run.sim.car.s, 8); camReset(run); snap(run); fx.lastSkid = [null, null]; }

/* ── HUD ──────────────────────────────────────────────────────────── */
/** At a gate: how far off whoever is closest, or off your own best if you're alone. */
function split(R, e) {
  const at = (R.field.length ? R.field : R.ghosts).map(g => [e.at - g.g[e.i], g]).filter(q => Number.isFinite(q[0])).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0]; if (!at) return;
  $('#split').textContent = `${at[0] > 0 ? '+' : '-'}${Math.abs(at[0]).toFixed(2)} ${at[1].me ? 'your best' : at[1].name}`; $('#split').className = at[0] > 0 ? 'bad' : 'good';
}
/** Who is ahead right now, and a shout when that changes. */
function order(R) {
  const { sim } = R; let place = 1;
  for (const g of R.field) {
    if (g.gone) continue; const done = !where(g, R.live ? R.now : sim.t); if (done) g.s = sim.finish; else { const l = locate(sim.track, g.at.x, g.at.z, g.i); g.i = l.i; g.s = l.s; }
    const d = g.s - sim.car.s; if (done || d > 0) place++;
    const now = done || d > 2.5 ? 1 : d < -2.5 ? -1 : g.lead; if (now !== g.lead) { if (g.lead && sim.t > 3) pop(now < 0 ? `PASSED ${g.name}` : done ? `${g.name} IS HOME` : `${g.name} GOT BY`, now < 0 ? '' : 'bad'); g.lead = now; }
  }
  R.place = place;
}
const last = {}; const put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } };
function hudStart(R) {
  const { sim, stage } = R, timed = sim.story && stage.goal !== 'rival'; $('#hud').hidden = false; $('#touch').hidden = !thumbs; $('#game').classList.toggle('thumbs', thumbs); $('#split').textContent = ''; $('#pops').innerHTML = ''; for (const k in last) delete last[k];
  $('#clockLab').textContent = timed ? 'Time left' : 'Time'; $('#cargoBox').hidden = !sim.story; $('#placeLab').textContent = !sim.story ? (R.field.length ? 'Position' : 'Your best') : sim.rivals.length ? 'Position' : stage.goal === 'collect' ? 'Cases' : 'Run time';
  $('#track').innerHTML = '<i id="fill"></i>' + sim.gates.slice(0, -1).map(g => `<span style="left:${g.s / sim.finish * 100}%"></span>`).join('') + sim.rivals.map(q => `<em data-r="${q.id}"></em>`).join('') + R.field.map((g, i) => `<em data-r="g${g.row}" style="background:${g.color}"></em>`).join('') + '<em class="me"></em>'; put('#task', sim.story ? stage.name : `${stage.name} / ${sim.car.rig.name}`);
}
function hud(R) {
  const { sim, stage } = R, c = sim.car, timed = sim.story && stage.goal !== 'rival', done = clamp(c.s / sim.finish, 0, 1);
  put('#clock', timed ? sim.clock.toFixed(1) : fmt(sim.t)); const low = timed && sim.clock < 6; $('#clock').classList.toggle('low', low); if (low && mode === 'race') { const w = Math.ceil(sim.clock); if (R.tick !== w) { R.tick = w; audio.sfx.tick(); } }
  if (!sim.story && mode === 'race') order(R);
  put('#place', !sim.story ? R.field.length ? `${R.place || 1}/${R.field.filter(g => !g.gone).length + 1}` : fmt(mem.bestOf(stage.id, c.rig.id)) : sim.rivals.length ? `${sim.place}/${sim.rivals.length + 1}` : stage.goal === 'collect' ? `${sim.cases}/${stage.need}` : fmt(sim.t));
  put('#mph', String(Math.round(c.speed * 2.237))); $('#arc').style.strokeDasharray = `${clamp(c.speed / (c.rig.top * 1.25), 0, 1) * 100} 200`; $('#hustle').style.transform = `scaleX(${c.meter / 100})`; $('#hud').classList.toggle('boosting', c.boosting);
  put('#cargoN', Math.ceil(sim.cargo) + '%'); $('#cargo').style.transform = `scaleX(${sim.cargo / 100})`; $('#cargoBox').classList.toggle('low', sim.cargo < (stage.keep || 0) + 20);
  $('#fill').style.width = done * 100 + '%'; $('#track .me').style.left = done * 100 + '%'; for (const q of sim.rivals) $(`#track [data-r=${q.id}]`).style.left = clamp(q.s / sim.finish, 0, 1) * 100 + '%'; R.field.forEach(g => { $(`#track [data-r=g${g.row}]`).style.left = clamp(g.s / sim.finish, 0, 1) * 100 + '%'; });
}

/* ── menus ────────────────────────────────────────────────────────── */
const show = (html, cls = '') => { screen.className = 'screen ' + cls; screen.innerHTML = html; screen.scrollTop = 0; const f = screen.querySelector('[data-first]') || screen.querySelector('button:not(:disabled)'); if (!thumbs) f?.focus({ preventScroll: true }); };
const stars = (id, n = 3) => { const s = mem.save.stars[id] || []; return `<span class="stars" aria-label="${s.filter(Boolean).length} of 3 stars">${Array.from({ length: n }, (_, i) => (s[i] ? '<b>★</b>' : '★')).join('')}</span>`; };
const act = {};
screen.addEventListener('click', e => { const b = e.target.closest('button[data-do]'); if (!b || b.disabled) return; audio.wake(); audio.sfx.pick(); act[b.dataset.do]?.(b.dataset.v, b); });

const settings = () => `<div class="small"><button data-do="music">Music: ${esc(audio.trackName())}</button><button data-do="skip">Next track</button><button data-do="quality">Graphics: ${gfx.q.name}</button></div>`;
act.music = (_, b) => { b.textContent = 'Music: ' + audio.toggle(); }; act.skip = (_, b) => { audio.skipTrack(); b.previousElementSibling.textContent = 'Music: ' + audio.trackName(); };
act.quality = (_, b) => { gfx.set((gfx.level + 1) % QUALITY.length); gfx.auto = false; b.textContent = 'Graphics: ' + gfx.q.name; toast(mode === 'pause' ? 'Scenery changes on the next run' : 'Graphics: ' + gfx.q.name); };

function idle() { mode = 'menu'; radioClear(); letGo(); $('#hud').hidden = $('#touch').hidden = $('#count').hidden = $('#nameOver').hidden = true; }
function demo() { if (run?.demo) return; const open = STAGES.filter((s, i) => mem.open(i) && s.id !== 'tunnels'), s = mem.starCount() ? open[(Math.random() * open.length) | 0] : stageById('interstate'); makeRun(s, { mode: 'trial', rig: s.rig === 'boxtruck' ? 'boxtruck' : 'van' }); run.demo = true; }
function title() {
  idle(); audio.play(audio.SCORE.menu); demo(); const n = mem.starCount(), at = STAGES.findIndex(s => !mem.cleared(s.id));
  show(`<h1><span>Harvest</span>Out Run 2</h1><p class="lede">Eight shows, one season, and you're the only driver left. Get the gear there before doors, and before Vance.</p>
    <div class="menu main"><button class="go" data-do="story" data-first>${n ? (at < 0 ? 'Story: all clear' : 'Continue the story') : 'Start the story'}</button><button class="alt" data-do="live">Race live</button><button class="alt" data-do="trial">Time trial: race the crew</button></div>
    <p class="keys">${thumbs ? 'The throttle is automatic. Hold <b>DRIFT</b> while you steer to fill your hustle, then spend it on <b>BOOST</b>.' : '<b>← →</b> steer &nbsp; <b>↑</b> gas &nbsp; <b>↓</b> brake &nbsp; <b>Space</b> drift &nbsp; <b>Shift</b> boost<br><b>C</b> camera &nbsp; <b>R</b> back on the road &nbsp; <b>T</b> restart &nbsp; <b>P</b> pause &nbsp; <b>M</b> music &nbsp; or plug in a controller'}</p>${settings()}`);
}
act.title = title;
const ART = { yard: '#e79a6b,#77706a', downtown: '#5fa6e0,#8d97a3', prairie: '#a9d3ef,#c0a24a', storm: '#26332d,#7d8a60', ozark: '#4a3f7c,#d9785f', neon: '#1a0a3c,#ff3d92', tunnels: '#2b2a28,#c9a227', plaza: '#0b1a44,#c2562f' };
act.story = () => {
  idle(); demo(); const at = STAGES.findIndex(s => !mem.cleared(s.id));
  show(`<div class="row head"><h2>The season so far</h2><span>${mem.starCount()} of ${STAGES.length * 3} stars</span></div><div class="stages">${STAGES.map((s, i) => { const o = mem.open(i), [a, b] = ART[s.theme].split(','); return `<button class="stage${i === at ? ' on' : ''}" data-do="brief" data-v="${s.id}" ${o ? '' : 'disabled'} ${i === (at < 0 ? 0 : at) ? 'data-first' : ''}><span class="art" style="background:linear-gradient(${a},${b} 72%,#12171e)"></span><small>${s.time}</small><h3>${esc(s.name)}</h3><small>${o ? esc(s.show[0]) : 'Finish ' + esc(STAGES[i - 1].name)}</small>${stars(s.id)}</button>`; }).join('')}</div><div class="row" style="margin-top:22px"><button class="alt" data-do="title">Back</button></div>`, 'full');
};
act.brief = id => { const s = stageById(id); loadStage(s, { mode: 'story' }, () => { audio.play(audio.SCORE[id]); talk(s.intro, () => brief(s), s); }); };

/** A conversation, one line at a time, over the rig sitting on its mark. */
function talk(lines, then, stage) {
  mode = 'intro'; run.t = 0; let i = 0, timer = 0;
  const say = () => {
    if (i >= lines.length) return then(); const [who, text] = lines[i], c = CAST[who]; audio.sfx.radio();
    show(`<div class="row head"><h2>${esc(stage.name)}</h2><span>${stage.time}</span></div><div class="talk ${who}"><div class="pic">${face(who)}</div><div><b>${c.name}, ${c.role}</b><p aria-live="polite"></p></div></div><div class="row"><button class="go" data-do="next" data-first>Next</button><button class="alt" data-do="skipTalk">Skip</button></div>`);
    const p = screen.querySelector('.talk p'); let n = calm ? text.length : 0; clearInterval(timer); const put = () => { p.textContent = text.slice(0, n); if (n >= text.length) { clearInterval(timer); screen.querySelector('.mouth').style.animation = 'none'; } n += 2; }; put(); if (!calm) timer = setInterval(put, 28);
    act.next = () => { clearInterval(timer); if (n < text.length) { n = text.length; put(); return; } i++; say(); }; act.skipTalk = () => { clearInterval(timer); then(); };
  }; say();
}
function brief(s) {
  mode = 'intro'; const r = rigById(s.rig);
  show(`<div class="row head"><h2>${esc(s.name)}</h2><span>${s.time}</span></div><div style="margin:auto 0"><p class="lede"><b>${esc(s.show[0])}</b><br>${esc(s.show[1])}</p><div class="job"><b>${esc(s.task)}</b></div><ul class="res"><li${mem.save.stars[s.id]?.[0] ? ' class="on"' : ''}><span>★</span>Finish the run</li><li${mem.save.stars[s.id]?.[1] ? ' class="on"' : ''}><span>★</span>Keep 80% of the cargo intact</li><li${mem.save.stars[s.id]?.[2] ? ' class="on"' : ''}><span>★</span>Get there in ${fmt(s.par)}</li></ul></div><div class="row"><button class="go" data-do="roll" data-first>Drive the ${esc(r.name)}</button><button class="alt" data-do="story">Back</button></div>`);
}
const roll = sec => { screen.className = 'screen'; screen.innerHTML = ''; document.activeElement?.blur?.(); letGo(); mode = 'count'; run.count = sec; run.t = 0; camReset(run); hudStart(run); hud(run); if (sec > 0 && sec <= 3) count(Math.ceil(sec)); };
act.roll = () => roll(3);
function count(n) { const e = $('#count'); e.hidden = false; e.textContent = n || 'GO'; e.classList.remove('tick'); void e.offsetWidth; e.classList.add('tick'); audio.sfx.beep(!n); if (!n) setTimeout(() => { if (e.textContent === 'GO') e.hidden = true; }, 700); }
function again() { const { stage, opt } = run; const o = { ...opt }; if (o.mode === 'trial') { pick.stage = stage.id; pick.rig = o.rig; return act.goTrial(); } loadStage(stage, o, () => act.roll()); }
act.again = again;

/* time trial */
let pick = { stage: 'yard', rig: 'van', field: null }, thumbsUp = null;
/** Little portraits of each rig, photographed once with the real renderer. */
function portraits() {
  if (thumbsUp) return thumbsUp; const W = 320, H = 180, rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 100); sc.add(new THREE.HemisphereLight('#dfeaff', '#5a5a60', 2.6)); const l = new THREE.DirectionalLight('#fff4dd', 4); l.position.set(-4, 7, 6); sc.add(l); sc.environment = run?.world.env.texture || null; sc.environmentIntensity = 0.7;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), px = new Uint8Array(W * H * 4), out = {}, r = gfx.renderer, was = r.getClearAlpha(), wc = r.getClearColor(new THREE.Color());
  for (const q of RIGS) { const m = build(q.id, mats, { tint: q.id === 'blackout' ? '#23252e' : null }); sc.add(m.group); const d = 4.6 + q.l * 1.25; cam.position.set(-d * 0.62, 3.1, d * 0.78); cam.lookAt(0, q.id === 'boxtruck' || q.id === 'blackout' || q.id === 'scissor' ? 1.45 : 1.0, 0); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); const im = g.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); const f = v => { v /= 255; return 255 * (v < 0.0031 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }; for (let i = 0; i < im.data.length; i += 4) for (let k = 0; k < 3; k++) im.data[i + k] = f(im.data[i + k]); g.putImageData(im, 0, 0); out[q.id] = c.toDataURL(); sc.remove(m.group); }
  r.setClearColor(wc, was); rt.dispose(); return (thumbsUp = out);
}
/* Who you're up against: picked by hand, or whoever is just ahead of you. */
const field = () => { const all = mem.onStage(pick.stage); return pick.field ? all.filter(r => r.ghost && pick.field.includes(r.id)) : autoField(all, pick.rig, mem.bestOf(pick.stage, pick.rig), mem.me); };
const line = (r, n, on, other) => { const mine = !!mem.me && r.by === mem.me, k = on.findIndex(q => q.id === r.id), can = r.ghost && !mine; return `<li><button data-do="pg" data-v="${esc(r.id)}" class="${mine ? 'me' : ''}" ${can ? `aria-pressed="${k >= 0}"` : 'disabled'}><i${k >= 0 ? ` style="background:${COLORS[k % COLORS.length]}"` : can ? '' : ' class="no"'}></i><span>${n}</span><b>${esc(r.name)}${mine ? ' (you)' : ''}</b><small>${other ? esc(rigById(r.rig).name) : ''}</small><time>${fmt(r.time)}</time></button></li>`; };
function boardBox() {
  const { live, loading } = mem.board, on = field(), rows = mem.top(pick.stage, pick.rig), others = mem.onStage(pick.stage).filter(r => r.rig !== pick.rig && r.ghost && r.by !== mem.me).slice(0, 6);
  return `<div class="panel" id="boardBox"><h3>Best times</h3><p>${esc(stageById(pick.stage).name)}, ${esc(rigById(pick.rig).name)}. ${loading ? '' : live ? 'Shared with everyone.' : 'Saved in this browser only.'}</p>${loading ? '<p>Loading times&hellip;</p>' : `${rows.length ? `<ol class="times">${rows.map((r, i) => line(r, i + 1, on)).join('')}</ol>` : '<p>No times yet. Set the first one.</p>'}
    ${others.length ? `<h4>Same road, other rigs</h4><ol class="times">${others.map(r => line(r, '', on, true)).join('')}</ol>` : ''}${live ? `<p class="who">${on.length ? `Racing ${esc(names(on.map(r => r.name)))}. Pick a name to add or drop their ghost.` : rows.some(r => r.ghost && r.by !== mem.me) || others.length ? 'Racing nobody. Pick a name to race their ghost.' : 'Nobody to race here yet. Set a time and everyone else can race you.'}</p>` : ''}`}</div>`;
}
/** Redraw the board without losing the keyboard's place in it. */
const redraw = () => { const b = $('#boardBox'); if (!b) return; const v = b.contains(document.activeElement) ? document.activeElement.dataset.v : null; b.outerHTML = boardBox(); if (v) [...$('#boardBox').querySelectorAll('[data-v]')].find(q => q.dataset.v === v)?.focus({ preventScroll: true }); };
act.pg = id => { const now = field().map(r => r.id); if (!now.includes(id) && now.length >= MOST) return toast(`${MOST} ghosts is the most at once`); pick.field = now.includes(id) ? now.filter(q => q !== id) : [...now, id]; redraw(); };
/** Stage and rig, side by side. `fixed`: somebody else is choosing the stage. */
const picker = fixed => { const pic = portraits(), T = Math.max(...RIGS.map(r => r.top)), A = Math.max(...RIGS.map(r => r.acc)), G = Math.max(...RIGS.map(r => r.lat)); return `<div><div class="pick">${STAGES.map(s => `<button data-do="ps" data-v="${s.id}" class="${s.id === pick.stage ? 'on' : ''}" aria-pressed="${s.id === pick.stage}" ${fixed ? 'disabled' : ''}>${esc(s.name)}</button>`).join('')}</div>
    <div class="rigs">${RIGS.map(r => { const o = mem.rigOpen(r); return `<button class="rig${r.id === pick.rig ? ' on' : ''}" data-do="pr" data-v="${r.id}" ${o ? '' : 'disabled'} aria-pressed="${r.id === pick.rig}"><img src="${pic[r.id]}" alt=""><h3>${o ? esc(r.name) : 'Locked'}</h3><small>${esc(o ? r.tag : mem.rigHow(r))}</small>${[['Top', r.top / T], ['Pull', r.acc / A], ['Grip', (r.lat / G - 0.6) / 0.4]].map(([n, v]) => `<div class="st">${n}<i style="--v:${Math.round(clamp(v, 0.08, 1) * 100)}%"></i></div>`).join('')}</button>`; }).join('')}</div></div>`; };
act.trial = () => {
  idle(); demo(); if (Date.now() - mem.board.at > 45e3) mem.load().then(redraw); if (!mem.rigOpen(rigById(pick.rig))) pick.rig = 'van';
  const at = document.activeElement?.dataset?.v, best = mem.bestOf(pick.stage, pick.rig);
  show(`<div class="row head"><h2>Time trial</h2><div class="row"><button class="go up" data-do="goTrial">Go</button><button class="alt" data-do="title">Back</button></div></div><div class="two">${picker()}
    <div>${boardBox()}<div class="row" style="margin-top:14px"><button class="go" data-do="goTrial" data-first>Go</button><span>${best ? 'Your best: ' + fmt(best) : 'No time here yet'}</span></div></div></div>`, 'full');
  if (at) [...screen.querySelectorAll('[data-v]')].find(b => b.dataset.v === at)?.focus({ preventScroll: true });
};
act.ps = v => { pick.stage = v; pick.field = null; room ? room.r.setStage(v) : act.trial(); }; act.pr = v => { pick.rig = v; pick.field = null; room ? room.r.setRig(v) : act.trial(); if (room && !room.r.host) lobby(); };
let going = false;
act.goTrial = async () => {
  if (going) return; going = true; const { stage, rig } = pick, rows = field(), own = mem.ghost(stage, rig);
  if (rows.length) show(`<div class="load"><h2>${esc(stageById(stage).name)}</h2><p class="lede">Waking up ${esc(names(rows.map(r => r.name)))}&hellip;</p></div>`, 'full');
  const got = await Promise.all(rows.map(mem.fetchGhost)); going = false;
  const ghosts = rows.map((r, i) => got[i] && { ...got[i], name: r.name, rig: r.rig, t: r.time, color: COLORS[i % COLORS.length] }).filter(Boolean), lost = rows.filter((r, i) => !got[i]);
  if (own?.p?.length > 7) ghosts.push({ ...own, rig, name: 'Your best', color: MINE, me: true });
  if (lost.length) toast(`Couldn't load the run from ${names(lost.map(r => r.name))}`);
  loadStage(stageById(stage), { mode: 'trial', rig, ghosts }, () => { audio.play(audio.SCORE[stage]); act.roll(); });
};

/* racing live */
let room = null, invite = (/[?&]race=([a-z]{4})\b/i.exec(location.search)?.[1] || '').toUpperCase();
const LANE = [...COLORS, MINE];         // everyone has the same colour on every screen
const hangUp = () => { if (!room) return; const q = room; room = null; q.r.leave(); q.door?.close(); };
act.live = () => {
  if (room) return lobby(); idle(); demo();
  show(`<div class="row head"><h2>Race live</h2><button class="alt" data-do="title">Back</button></div><p class="lede">Up to six of you, same road, same moment. One person starts a race and gives everyone else the code.</p>
    <form class="join" id="joinForm"><label>Your initials<input id="liveName" maxlength="3" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" value="${esc(mem.lastName())}"></label>
    <label>Race code<input id="liveCode" maxlength="4" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" value="${esc(invite)}"></label>
    <div class="row"><button type="submit" class="${invite ? 'go' : 'alt'}" ${invite ? 'data-first' : ''}>Join with the code</button><button type="button" class="${invite ? 'alt' : 'go'}" data-do="host" ${invite ? '' : 'data-first'}>Start a new race</button></div><p id="liveSay" role="status"></p></form>`, 'full');
};
const WHY = { 404: 'No race has that code. Check it, or ask for a new one.', 409: 'That race is full.', 503: 'Live races are down right now. Try again in a minute.' };
/** One attempt at a time, saying what it's doing. */
async function connect(saying, how) {
  if (connect.on) return; connect.on = true; const say = t => { const e = $('#liveSay'); if (e) e.textContent = t; }, off = v => screen.querySelectorAll('#joinForm button').forEach(b => { b.disabled = v; });
  const name = initials($('#liveName').value); mem.keepName(name); if (!mem.rigOpen(rigById(pick.rig))) pick.rig = 'van'; off(true); say(saying);
  try { await how(name); } catch (e) { hangUp(); off(false); say(WHY[e.status] || "Couldn't connect. Check your internet and try again."); }
  connect.on = false;
}
const slowly = /[?&]relay/.test(location.search);       // for testing: skip the direct connection
const newRoom = (host, name) => { const r = new Room({ host, name, rig: pick.rig, stage: pick.stage, hear: (t, d) => { if (room?.r === r) heard[t]?.(d); } }); return r; };
act.host = () => connect('Opening a race\u2026', async name => {
  const r = newRoom(true, name), door = await openDoor(link => r.add(link), why => { if (room?.r === r) { if (why === 'idle') { hangUp(); if (mode === 'menu') act.live(); toast('Nobody joined, so the race was closed'); } else room.shut = true; } }).catch(e => { r.leave(); throw e; });
  room = { r, door, code: door.code }; lobby();
});
screen.addEventListener('submit', e => {
  e.preventDefault(); audio.wake(); const code = $('#liveCode').value.replace(/[^a-z]/gi, '').toUpperCase(); if (code.length !== 4) { $('#liveSay').textContent = 'The code is four letters.'; $('#liveCode').focus(); return; }
  connect(`Joining ${code}\u2026`, async name => { const link = await knock(code, { relay: slowly }); room = { r: newRoom(false, name), code }; invite = ''; room.r.enter(link); if (!room) throw new Error('gone'); lobby(); });
});
act.leave = () => { hangUp(); act.live(); };
act.copy = async (_, b) => {
  const url = `${location.origin}${location.pathname}?race=${room.code}`; let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { const t = document.createElement('textarea'); t.value = url; screen.append(t); t.select(); try { ok = document.execCommand('copy'); } catch { /* not allowed in this frame */ } t.remove(); b.focus(); }
  toast(ok ? 'Link copied. Send it to whoever you want to race.' : `Give them the code: ${room.code}`);
};
act.start = () => { const r = room?.r; if (!r?.host) return; if (r.driving.some(d => d.id !== 0) && !room.late) return; room.late = false; r.start(); };
act.lobby = () => lobby();

const doing = { loading: 'Loading', ready: 'Ready', racing: 'Driving' };
/** The bottom line for whoever is looking: what happens next, and who decides. */
function nextUp(again) {
  const { r } = room, others = r.drivers.filter(d => d.id !== r.me), out = r.driving.filter(d => d.id !== r.me), alone = others.length === 0;
  if (!r.host) return `<p role="status">${out.length ? `${esc(names(out.map(d => d.name)))} still driving.` : r.boss ? `Waiting for ${esc(r.boss.name)} to start.` : 'Connecting&hellip;'}</p>`;
  const wait = alone || (out.length && !room.late); return `<div class="row"><button class="go" data-do="start" data-first ${wait ? 'disabled' : ''}>${again ? 'Race again' : 'Start the race'}</button></div><p role="status">${alone ? 'Waiting for somebody to join.' : out.length ? `${esc(names(out.map(d => d.name)))} still driving.${room.late ? ' Starting now ends their run.' : ''}` : `${esc(names(others.map(d => d.name)))} ${others.length > 1 ? 'are' : 'is'} in.`}</p>`;
}
/** Redraw a screen that changes by itself, leaving the keyboard and the scroll where they were. */
function refresh(html, view) {
  const at = room.view === view && screen.contains(document.activeElement) ? document.activeElement.dataset : null, top = room.view === view ? screen.scrollTop : 0, k = at && [at.do, at.v]; room.view = view; show(html, 'full'); screen.scrollTop = top;
  if (k?.[0]) [...screen.querySelectorAll('button:not(:disabled)')].find(b => b.dataset.do === k[0] && b.dataset.v === k[1])?.focus({ preventScroll: true });
}
function lobby() {
  idle(); demo(); const { r, code } = room; pick.stage = r.stage;
  refresh(`<div class="row head"><h2>${r.host ? 'Your race' : `${esc(r.boss?.name || '')}'s race`}</h2><button class="alt" data-do="leave">Leave</button></div><div class="two lob">${picker(!r.host)}<div><div class="panel"><p>Race code</p><div class="code">${code}</div><button class="alt" data-do="copy">Copy link</button>
    <ol class="times end crew">${r.drivers.map(d => `<li class="${d.id === r.me ? 'me' : ''}"><i style="background:${LANE[d.id]}"></i><b>${esc(d.name)}${d.id === r.me ? ' (you)' : ''}</b><small>${esc(rigById(d.rig).name)}</small><span>${doing[d.state] || ''}</span></li>`).join('')}</ol>${nextUp()}</div></div></div>`, 'lobby');
}
/* What the room tells us. */
const rival = id => run?.live && run.field.find(g => g.id === id);
const heard = {
  room() { if (mode === 'menu' && room.view === 'lobby') lobby(); else if (mode === 'over' && room.view === 'done') liveDone(run); },
  load({ stage, field }) {
    asking = null; connect.on = false; pick.stage = stage; const mine = field.find(d => d.id === room.r.me); room.go = null; room.view = ''; room.late = false; idle();
    const ghosts = field.filter(d => d !== mine).map(d => ({ ...d, color: LANE[d.id], live: true, t: Infinity, g: [], p: [] })); room.field = ghosts;
    loadStage(stageById(stage), { mode: 'trial', rig: mine.rig, ghosts, live: true }, () => {
      if (!room) return title(); audio.play(audio.SCORE[stage]); mode = 'ready'; for (const g of ghosts) if (g.gone) g.m.group.visible = false;
      show(`<div class="load"><h2>${esc(stageById(stage).name)}</h2><p class="lede">Waiting for everyone to load&hellip;</p></div>`); room.r.loaded(); if (room?.go) heard.go({ at: room.go });
    });
  },
  go({ at }) { if (mode !== 'ready') { room.go = at; return; } run.T0 = Math.max(at, performance.now()); roll((run.T0 - performance.now()) / 1000); },
  p({ id, i, d }) { const g = room.field?.find(q => q.id === id); if (g) extend(g, i, d); },
  gate({ id, i, t }) { const g = room.field?.find(q => q.id === id); if (!g) return; g.g[i] = t; const mine = run?.mine?.[i]; if (mine && mode === 'race' && i === run.mine.length - 1) split(run, { i, at: mine }); },
  home({ id, t }) { const g = room.field?.find(q => q.id === id); if (g) { g.t = t; heard.room(); } },
  left({ id, name }) { const g = room.field?.find(q => q.id === id); if (g && !Number.isFinite(g.t)) { g.gone = true; const e = $(`#track [data-r=g${g.row}]`); if (e && run?.live) e.hidden = true; if (mode === 'race') return pop(`${name} LEFT`, 'bad'); } toast(`${name} left`); },
  closed({ why }) {
    const host = room.r.boss?.name || 'The host'; room = null; toast(why === 'old' ? 'That race is on a newer version. Reload the page.' : `${host} left, so the race is closed`);
    if (mode === 'menu') act.live(); else if (mode === 'ready' || mode === 'load') act.live(); else if (mode === 'over' && run?.live && run.done) liveDone(run);
  },
};
function liveOver(R, t) {
  room?.r.home(t); const rig = R.sim.car.rig.id, q = room;
  if (mem.qualifies(R.stage.id, rig, t)) mem.post({ name: mem.lastName() || 'AAA', time: t, rig, stage: R.stage.id, when: Date.now(), ghost: pack({ g: R.sim.gates.map(g => g.t), p: R.rec }) }).then(w => { if (w === 'live') toast('Top ten time. Saved to the board.'); });
  setTimeout(() => { if (run === R) { $('#hud').hidden = true; R.done = true; liveDone(R); } }, 3200);
  setTimeout(() => { if (room && room === q && run === R) { room.late = true; heard.room(); } }, 30e3);
}
function liveDone(R) {
  mode = 'over'; const all = [{ name: 'You', t: R.time, you: true }, ...R.field].sort((a, b) => (a.gone ? 1 : 0) - (b.gone ? 1 : 0) || a.t - b.t), at = all.findIndex(e => e.you);
  const html = `<div class="row head"><h2>${esc(R.stage.name)}</h2><button class="alt" data-do="leave">${room ? 'Leave' : 'Back'}</button></div><h3 class="res1">${at === 0 ? 'You won' : `${['', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][at]} place`}</h3><div class="big">${fmt(R.time)}</div>
    <ol class="times end" style="margin-top:20px">${all.map((e, i) => `<li class="${e.you ? 'me' : ''}"><i style="background:${e.you ? '#e8e337' : e.color}"></i><span>${Number.isFinite(e.t) && !e.gone ? i + 1 : ''}</span><b>${esc(e.name)}</b><small>${e.you ? '' : esc(rigById(e.rig).name)}</small><time>${e.gone ? 'Left' : !Number.isFinite(e.t) ? (room ? 'Driving' : '--') : fmt(e.t)}</time></li>`).join('')}</ol>
    ${room ? `<div class="next">${nextUp(true)}</div><div class="row"><button class="alt" data-do="lobby">${room.r.host ? 'Change stage or rig' : 'Change rig'}</button></div>` : ''}`;
  if (room) refresh(html, 'done'); else show(html, 'full');
}

/* pause */
function pause() { if (mode !== 'race' && mode !== 'count') return; run.was = mode; mode = 'pause'; letGo(); $('#touch').hidden = true; $('#radio').hidden = true; if (run.live) return show(`<div style="margin:auto 0"><h2>Still racing</h2><p class="lede">Live races don't stop for anybody.</p><div class="menu"><button class="go" data-do="resume" data-first>Keep driving</button><button class="alt" data-do="leave">Leave the race</button></div></div>${settings()}`, 'full'); show(`<div style="margin:auto 0"><h2>Paused</h2><p class="lede">${esc(run.sim.story ? run.stage.task : 'Fastest time to the last gate.')}</p><div class="menu"><button class="go" data-do="resume" data-first>Keep driving</button><button class="alt" data-do="again">Restart</button><button class="alt" data-do="quit">Quit run</button></div></div>${settings()}`, 'full'); }
function resume() { screen.className = 'screen'; screen.innerHTML = ''; document.activeElement?.blur?.(); $('#touch').hidden = !thumbs; $('#radio').hidden = !isTalking(); mode = run.was; }
act.resume = resume; act.quit = () => (run.sim.story ? act.story() : act.trial()); $('#bPause').addEventListener('click', () => { audio.wake(); pause(); $('#bPause').blur(); });

/* the end of a run */
function over(R) {
  const { sim, stage } = R; if (R.live && mode === 'pause') resume(); mode = 'over'; R.endT = 0; letGo(); radioClear(); $('#touch').hidden = true; const won = sim.state === 'won'; audio.sfx[won ? 'win' : 'lose']();
  if (sim.story) {
    if (won) mem.award(stage.id, sim.stars);
    setTimeout(() => { if (run !== R) return; $('#hud').hidden = true; won ? talk(stage.win, () => result(R), stage) : lost(R); mode = won ? 'intro' : 'over'; }, won ? 6200 : 1300);
  } else {
    const rig = sim.car.rig.id, t = Math.round(sim.t * 1000) / 1000; R.time = t; R.first = mem.bestOf(stage.id, rig); if (mem.beat(stage.id, rig, t)) mem.keepGhost(stage.id, rig, { t, g: sim.gates.map(g => g.t), p: R.rec });
    if (R.live) return liveOver(R, t);
    setTimeout(() => { if (run !== R) return; $('#hud').hidden = true; pick = { stage: stage.id, rig }; trialDone(R); if (mem.qualifies(stage.id, rig, t)) askName(R); }, 3200);
  }
}
function lost(R) { const s = R.stage, [who, text] = s.lose[0]; show(`<div class="row head"><h2>${esc(R.sim.why)}</h2></div><div class="talk ${who}"><div class="pic">${face(who)}</div><div><b>${CAST[who].name}, ${CAST[who].role}</b><p>${esc(text)}</p></div></div><div class="row"><button class="go" data-do="again" data-first>Try again</button><button class="alt" data-do="story">Back to the map</button></div>`, 'full'); }
function result(R) {
  const { sim, stage } = R, i = STAGES.indexOf(stage), nx = STAGES[i + 1], end = !nx; mode = 'intro'; const li = (ok, t, k) => `<li class="${ok ? 'on' : ''}" style="--d:${k * 0.25}s"><span>★</span>${t}</li>`; sim.stars.forEach((s, k) => s && setTimeout(() => audio.sfx.star(k), k * 250 + 150));
  const n = mem.starCount(), cart = n >= 10 && n - sim.stars.filter(Boolean).length < 10;
  show(`<div style="margin:auto 0"><h2>${end ? 'The show goes on' : esc(stage.show[0]) + ': made it'}</h2>${end ? '<p class="lede">Eight shows, one season, and the lights came up on time at every one. Vance left his keys in the truck, so The Blackout is yours in time trial.</p>' : ''}<ul class="res">${li(1, 'Finished the run', 0)}${li(sim.stars[1], `Cargo intact: ${Math.ceil(sim.cargo)}%${sim.stars[1] ? '' : ' (80% for the star)'}`, 1)}${li(sim.stars[2], `Time: ${fmt(sim.t)}${sim.stars[2] ? '' : ` (${fmt(stage.par)} for the star)`}`, 2)}</ul>${cart ? '<div class="job"><b>Golf Cart unlocked in time trial.</b></div>' : ''}<div class="row">${nx ? `<button class="go" data-do="brief" data-v="${nx.id}" data-first>Next: ${esc(nx.name)}</button>` : '<button class="go" data-do="trial" data-first>Take The Blackout out</button>'}<button class="alt" data-do="again">Run it again</button><button class="alt" data-do="story">Map</button></div></div>`);
}
function trialDone(R) {
  mode = 'over'; const d = R.first != null ? R.time - R.first : null, beat = R.field.filter(g => R.time < g.t).map(g => g.name), won = R.field.length && beat.length === R.field.length;
  const s = standings(R.time, R.field), order = R.field.length ? `<ol class="times end">${s.map((e, i) => `<li class="${e.you ? 'me' : ''}"><i style="background:${e.you ? '#e8e337' : e.color}"></i><span>${i + 1}</span><b>${esc(e.name)}</b><small>${e.rig && e.rig !== R.sim.car.rig.id ? esc(rigById(e.rig).name) : ''}</small><time>${e.you ? fmt(e.time) : (e.time > R.time ? '+' : '-') + Math.abs(e.time - R.time).toFixed(2)}</time></li>`).join('')}</ol>` : '';
  show(`<div class="row head"><h2>${esc(R.stage.name)}</h2><span>${esc(R.sim.car.rig.name)}</span></div><div class="two"><div>${R.field.length ? `<h3 class="res1">${won ? 'First place' : beat.length ? `You beat ${esc(names(beat))}` : 'Last one in'}</h3>` : ''}<div class="big">${fmt(R.time)}</div><p class="lede">${d == null ? 'Your first time here. Now beat it.' : d < 0 ? `Personal best, by ${Math.abs(d).toFixed(2)} seconds.` : `${d.toFixed(2)} seconds off your best.`}</p>${order}<div class="row"><button class="go" data-do="again" data-first>Race again</button><button class="alt" data-do="trial">Change rig or stage</button></div></div>${boardBox()}</div>`, 'full');
}
let asking = null;
function askName(R) { asking = R; $('#nameIn').value = mem.lastName(); $('#nameOver').hidden = false; setTimeout(() => { try { $('#nameIn').focus(); $('#nameIn').select(); } catch { /* fine */ } }, 60); }
$('#nameForm').addEventListener('submit', async e => {
  e.preventDefault(); const R = asking; if (!R) return; asking = null; const name = ($('#nameIn').value.replace(/[^A-Za-z0-9]/g, '') || 'AAA').toUpperCase().slice(0, 3); mem.keepName(name); $('#nameOver').hidden = true;
  const where = await mem.post({ name, time: R.time, rig: R.sim.car.rig.id, stage: R.stage.id, when: Date.now(), ghost: pack({ g: R.sim.gates.map(g => g.t), p: R.rec }) }); if (run === R && mode === 'over') { trialDone(R); if (where === 'local' && mem.board.live) toast("Couldn't reach the shared board. Saved in this browser."); }
});

/* ── the loop ─────────────────────────────────────────────────────── */
let then = performance.now();
function advance(dt) {
  const R = run; if (!R) return; const { sim } = R;
  // A live race carries on under the pause menu, and keeps to the clock on the wall:
  // a slow machine, or a tab that was away, catches up instead of falling behind.
  const doing = () => (R.live && mode === 'pause' ? R.was : mode); if (R.live && R.T0) R.now = Math.max(0, (performance.now() - R.T0) / 1000);
  if (doing() === 'count') { const w = Math.ceil(R.count); R.count = R.live ? (R.T0 - performance.now()) / 1000 : R.count - dt; const n = Math.ceil(R.count); if (R.count <= 0) { if (mode === 'pause') R.was = 'race'; else mode = 'race'; R.count = 0; count(0); } else if (n !== w && n <= 3) count(n); }
  const now = doing(), go = R.demo || now === 'race' || now === 'over' || (now === 'intro' && sim.state === 'won'), most = R.live ? 240 : 14;
  if (go) {
    if (R.live && sim.state === 'racing') R.acc = Math.max(0, R.now - sim.t); else R.acc += dt; const inp = R.demo ? autopilot(sim, 0.8) : mode === 'race' ? (window.outrun?.bot ? autopilot(sim, window.outrun.bot) : input()) : { steer: 0 }; let n = 0;
    while (R.acc >= STEP && n++ < most) {
      snap(R); sim.step(inp); R.acc -= STEP;
      if (sim.events.length) { const ev = sim.events; sim.events = []; for (const e of ev) hear(R, e); }
      if (now === 'race' && !sim.story && sim.t * 10 >= R.rec.length / 4) { const c = sim.car; R.rec.push(...[c.x, c.y, c.z].map(v => Math.round(v * 100)), Math.round(c.yaw * 100)); }
    }
    if (n >= 14 && !R.live) R.acc = 0;
    if (R.live && R.rec.length / 4 > R.sent) { room?.r.sample(R.sent, R.rec.slice(R.sent * 4)); R.sent = R.rec.length / 4; }
    if (sim.state !== 'racing') R.endT += dt;
    if (sim.state === 'won' && R.endT > 1.6 && !R.demo) $('#hud').hidden = true;
    if (R.demo && (R.endT > 2 || sim.t > 200)) { const st = R.stage, op = R.opt; makeRun(st, op); run.demo = true; }
    if (mode === 'race' && sim.story) for (const [f, who, text] of R.stage.radio) if (sim.car.s > f * sim.finish && !R.said.has(f)) { R.said.add(f); radio(who, text); }
  }
}
function sound() {
  const R = run, c = R?.sim.car, on = !!R && !R.demo && (mode === 'race' || mode === 'count'); audio.drive(on ? { on: true, pct: c.speed / c.rig.top, throttle: c.throttle || (mode === 'count' && key.gas), squeal: c.ground && !c.offroad ? clamp((Math.abs(c.slip) - 0.07) * 4, 0, 1) : 0, dirt: c.offroad, air: !c.ground, boost: c.boosting, rain: R.th.rain ? 0.13 : 0, eng: c.rig.eng, talk: isTalking() } : { on: false, pct: 0, squeal: 0, rain: 0 });
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - then; then = now; if (document.hidden) return; const dt = Math.min(0.1, Math.max(0, raw / 1000)); const pad = gamepad();
  if (!run) return; run.pad = pad; advance(dt); if (!run) return; draw(run, mode === 'pause' ? 0 : dt); if (!$('#hud').hidden) hud(run); sound(); if (mode === 'race' && gfx.watch(raw)) toast('Graphics set to ' + gfx.q.name + ' to keep it smooth');
}
/* ⚠️ The Arcade embeds this in a frame that can sit unseen, and an oscillator
   has no end. Suspend the whole context when hidden; ducking it isn't enough. */
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (run?.live) letGo(); else pause(); audio.sleep(); } else { then = performance.now(); audio.wake(); } });
addEventListener('pagehide', () => { audio.sleep(); hangUp(); }); for (const ev of ['pointerdown', 'touchend', 'click']) addEventListener(ev, audio.wake, true);

(async function boot() {
  try { gfx = new Gfx($('#c')); } catch (e) { console.error(e); show('<div class="load"><h2>This needs WebGL</h2><p class="lede">Your browser has 3D graphics turned off. Try Chrome, Edge or Safari with hardware acceleration on.</p></div>', 'full'); return; }
  fx = new Fx(); show('<div class="load"><h2>Harvest Out Run 2</h2><p class="lede">Loading the truck&hellip;</p></div>', 'full');
  await Promise.race([Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('600 14px "IBM Plex Mono"')]), new Promise(r => setTimeout(r, 1800))]).catch(() => {});
  mem.load().then(() => { redraw(); }); title(); if (invite) act.live(); requestAnimationFrame(frame);
  // For testing: ?debug, then outrun.bot = 0.95 in the console lets the bot drive.
  if (/[?&]debug/.test(location.search)) window.outrun = { get run() { return run; }, get mode() { return mode; }, get room() { return room; }, gfx, act, mem, key, STAGES, advance, draw, hud, input, autopilot, over, hear, jump: s => { respawn(run.sim.car, run.sim.track, s, 38); camReset(run); snap(run); } };
})();
