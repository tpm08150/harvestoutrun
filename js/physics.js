/* ── How a rig moves ──────────────────────────────────────────────────
   A car is a position, a velocity and a heading, and the last two are
   allowed to disagree: that disagreement is the slide. Steering turns the
   heading, tyres drag the velocity round after it, and they can only push so
   hard (`lat`). Ask for more than that and the rig runs wide.

   Always stepped at a fixed 120 Hz by the caller, so a time set on a slow
   laptop and one set on a fast one were driven under the same physics.
   ───────────────────────────────────────────────────────────────────── */
import { clamp, locate, surfaceY, sample, place } from './track.js';

export const STEP = 1 / 120;
export const GRAV = 22;                 // arcade gravity: real g floats at these speeds
const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
export const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

export function makeCar(rig, track, s = 12, d = 0) {
  const p = place(track, s, d);
  return {
    rig, x: p.x, y: p.y, z: p.z, yaw: p.h, vx: 0, vy: 0, vz: 0, w: 0, steer: 0,
    s, d, i: Math.floor(s / 2), th: p.h, speed: 0, slip: 0, drifting: false, driftT: 0,
    ground: true, airT: 0, climb: 0, lastGround: p.y, meter: 25, boosting: false,
    offroad: false, wet: false, throttle: 0, brake: 0, fell: 0, stun: 0, backT: 0,
  };
}

/** Put it back on the road, pointing the right way. */
export function respawn(car, track, s, speed = 14) {
  let at = clamp(s, 4, track.len - 4);
  while (track.gap[Math.floor(at / 2)] && at < track.len - 10) at += 2;
  const p = place(track, at, 0);
  Object.assign(car, { x: p.x, y: p.y, z: p.z, yaw: p.h, s: at, d: 0, i: Math.floor(at / 2), th: p.h,
    vx: Math.sin(p.h) * speed, vz: Math.cos(p.h) * speed, vy: 0, w: 0, slip: 0, drifting: false,
    ground: true, airT: 0, climb: 0, lastGround: p.y, fell: 0, stun: 0, backT: 0, boosting: false });
}

const loc = {};
/**
 * One step. `inp` is {steer -1..1 (+ right), gas, brake, drift, boost}.
 * `env` is {grip, puddle, wind:{x,z}, draft}. Things worth hearing about are
 * pushed onto `ev`.
 */
export function stepCar(car, inp, track, env, dt, ev) {
  const r = car.rig;
  const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
  let vf = car.vx * sin + car.vz * cos;           // along the nose
  let vr = -car.vx * cos + car.vz * sin;          // out of the right-hand door
  const v = Math.hypot(car.vx, car.vz);

  car.steer = approach(car.steer, car.stun > 0 ? 0 : inp.steer, dt * (inp.steer === 0 ? 9 : 6.5));
  if (car.stun > 0) car.stun -= dt;

  const off = Math.abs(car.d) > track.half + 0.3;
  car.offroad = off && car.ground;
  let grip = env.grip * (off ? 0.62 + r.off * 0.2 : 1) * (env.puddle ? 0.42 : 1);

  // Drifting: hold it while turning at speed, and it lasts while you do.
  const wants = inp.drift && Math.abs(car.steer) > 0.25 && v > 15 && car.ground;
  if (wants && !car.drifting) { car.drifting = true; car.driftT = 0; ev.push({ t: 'drift' }); }
  if (car.drifting && (!inp.drift || v < 11 || !car.ground)) car.drifting = false;
  if (car.drifting) car.driftT += dt;

  // Boost.
  // ⚠️ A boost needs a whole step's worth to carry on. Time trials trickle hustle
  // in all the time, so asking only for "more than nothing" never ran out.
  const canBoost = car.meter > (car.boosting ? 30 * dt : 6);
  const was = car.boosting;
  car.boosting = !!(inp.boost && canBoost && car.stun <= 0);
  if (car.boosting) { car.meter = Math.max(0, car.meter - 30 * dt); if (!was) ev.push({ t: 'boost' }); }

  if (car.ground) {
    // ── along ──
    const pow = r.acc * r.top * 0.62, drag = pow / (r.top * r.top * r.top);
    let a = 0;
    car.throttle = inp.gas && car.stun <= 0 ? 1 : 0;
    car.brake = inp.brake ? 1 : 0;
    if (car.throttle) a += Math.min(r.acc, pow / Math.max(8, Math.abs(vf)));
    if (car.boosting) a += Math.min(11, 0.7625 * pow / r.top + 5.5 * (1 - clamp(vf / (r.top * 1.22), 0, 1)));
    a -= drag * vf * Math.abs(vf) * (env.draft ? 0.72 : 1);
    a -= Math.sign(vf) * Math.min(Math.abs(vf) * 2, car.throttle ? 0.25 : 2.2);
    if (inp.brake) a -= vf > 0.5 ? 24 * Math.min(1, grip + 0.15) : (vf > -8 ? 7 : 0);
    else if (inp.drift && !car.drifting && vf > 1) a -= 9;
    if (off) { const cap = r.top * r.off; if (vf > cap) a -= (vf - cap) * 1.3; a -= 1.2; }
    const slope = (sample(track, track.y, car.s + 2) - sample(track, track.y, car.s - 2)) / 4;
    a -= slope * 11 * Math.cos(car.yaw - car.th);
    vf += a * dt;
    if (!car.throttle && !inp.brake && !car.boosting && Math.abs(vf) < 0.15) vf = 0;

    // ── across ──
    const lat = r.lat * grip * (car.drifting ? 0.86 : 1);
    const dvr = clamp(-vr * 11 * dt, -lat * dt, lat * dt);
    const before = Math.hypot(vf, vr);
    vr += dvr;
    const after = Math.hypot(vf, vr);
    // A slide scrubs speed. A deliberate one gives most of it back.
    if (car.drifting && after < before && after > 1) {
      const f = (after + (before - after) * 0.78) / after;
      vf *= f; vr *= f;
    }

    // ── turning ──
    const beta = Math.atan2(vr, Math.max(4, Math.abs(vf)));
    const bend = Math.min(1.12 * r.lat * grip / Math.max(9, v), 1.9, v / 6);
    let want = -car.steer * bend * (vf < -0.5 ? -1 : 1);
    if (car.drifting) {
      want *= 1.75;
      const into = -Math.sign(car.steer) * beta;      // hanging out the way we steer? (+)
      // Past about thirty degrees the nose stops running away from the slide.
      const lim = clamp(1 - (into - 0.30) / 0.34, 0.12, 1);
      want *= lim;
    } else {
      want -= beta * 2.2;                             // tyres pull the nose back in line
    }
    // Hands off, it settles toward the way the road is going.
    if (Math.abs(inp.steer) < 0.05 && v > 8 && vf > 0) {
      const e = wrap(car.th - car.yaw);
      if (Math.abs(e) < 0.7) want += clamp(e * 1.6, -0.35, 0.35);
    }
    car.w += (want - car.w) * Math.min(1, r.resp * (car.drifting ? 1.1 : 1) * dt);
  } else {
    car.w *= 1 - 1.2 * dt;
    if (car.boosting) vf += 4 * dt;
  }

  car.vx = sin * vf - cos * vr;
  car.vz = cos * vf + sin * vr;
  if (env.wind) { car.vx += env.wind.x * dt; car.vz += env.wind.z * dt; }
  car.yaw += car.w * dt;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  locate(track, car.x, car.z, car.i, loc);
  car.i = loc.i; car.s = loc.s; car.d = loc.d; car.th = loc.h;

  // ── the barrier ──
  const lim = track.lim - r.w / 2;
  if (Math.abs(car.d) > lim && car.fell <= 0) {
    const side = Math.sign(car.d);
    const rx = -Math.cos(car.th), rz = Math.sin(car.th);
    const vn = (car.vx * rx + car.vz * rz) * side;
    const push = Math.abs(car.d) - lim;
    car.x -= rx * side * push; car.z -= rz * side * push; car.d = side * lim;
    if (vn > 0) {
      const tx = Math.sin(car.th), tz = Math.cos(car.th);
      let vt = car.vx * tx + car.vz * tz;
      vt *= 1 - clamp(vn * 0.022, 0.0, 0.42);
      const out = -vn * 0.32 * side;
      car.vx = tx * vt + rx * out; car.vz = tz * vt + rz * out;
      if (vn > 3) ev.push({ t: 'wall', hard: vn, side });
      else if (vn > 0.4) ev.push({ t: 'scrape', side });
    }
    // Nose follows the rail, so nobody ends up parked against it.
    const e = wrap(car.th - car.yaw);
    car.yaw += clamp(e, -2.2 * dt, 2.2 * dt) * (Math.abs(e) > 0.05 ? 1 : 0);
  }

  // ── up and down ──
  const gy = surfaceY(track, car.s, car.d);
  car.vy -= GRAV * dt;
  car.y += car.vy * dt;
  if (car.y <= gy && gy - car.y < 6) {
    // No steeper than a ramp: clipping the side of one lifts you onto it, it
    // doesn't fire you at the moon.
    const most = 0.24 * Math.hypot(car.vx, car.vz);
    // Smoothed over a few steps: the road is sampled, and the hairline jumps
    // between samples read as vertical speed. Raw, they bounced a rig off a
    // flat corner for half a second with no steering.
    car.climb += (clamp((gy - car.lastGround) / dt, -30, most) - car.climb) * Math.min(1, dt * 28);
    const climb = car.climb;
    const hit = climb - car.vy;
    if (!car.ground && car.airT > 0.12) ev.push({ t: 'land', air: car.airT, hard: hit, slip: Math.abs(car.slip) });
    car.y = gy;
    car.vy = climb;
    car.ground = true; car.airT = 0;
  } else {
    car.airT += dt;
    if (car.ground && car.airT <= 0.07 && car.y - gy < 0.12) { car.y = Math.max(gy, car.y - 3 * dt); }
    if (car.airT > 0.07 && car.y - gy > 0.1) {
      if (car.ground) ev.push({ t: 'air' });
      car.ground = false;
    }
  }
  car.lastGround = gy;

  const road = sample(track, track.y, car.s);
  if (car.y < road - 9 && gy < road - 20) ev.push({ t: 'fell' });

  car.speed = Math.hypot(car.vx, car.vz);
  const s2 = Math.sin(car.yaw), c2 = Math.cos(car.yaw);
  car.vf = car.vx * s2 + car.vz * c2;
  car.slip = Math.atan2(-car.vx * c2 + car.vz * s2, Math.max(4, Math.abs(car.vf)));

  // Facing the wrong way for a while is never on purpose.
  if (Math.abs(wrap(car.yaw - car.th)) > 1.7) { car.backT += dt; if (car.backT > 1.6) { ev.push({ t: 'lost' }); car.backT = 0; } }
  else car.backT = 0;
}
