/* ── One run ──────────────────────────────────────────────────────────
   The rules of a run: traffic, pickups, hazards, rivals, the clock. It owns
   no pixels and makes no sound; whatever happens goes on `events` for the
   drawing and audio side to react to. That is what lets a bot drive every
   stage in a test, a hundred times faster than a person could.
   ───────────────────────────────────────────────────────────────────── */
import { buildTrack, clamp, lerp, rng, sample, surfaceY, place } from './track.js';
import { makeCar, stepCar, respawn, STEP, GRAV, wrap } from './physics.js';
import { rigById } from './rigs.js';

export const KINDS = {                    // traffic bodies: width, length, tonnes
  car: { w: 1.9, l: 4.4, mass: 1.5 }, taxi: { w: 1.9, l: 4.6, mass: 1.6 }, bus: { w: 2.6, l: 11, mass: 12 },
  tractor: { w: 2.4, l: 4.6, mass: 5 }, van: { w: 2.0, l: 5.2, mass: 2.4 }, boxtruck: { w: 2.4, l: 7.4, mass: 7 },
  forklift: { w: 1.5, l: 3.2, mass: 3.5 }, scissor: { w: 1.5, l: 2.9, mass: 2.5 }, cart: { w: 1.3, l: 2.6, mass: 0.7 },
  blackout: { w: 2.3, l: 6.4, mass: 5 },
};
export const PROP = {                     // breakables: radius, speed kept, cargo cost
  cone: { r: 0.35, keep: 0.995, hurt: 0 }, barrel: { r: 0.45, keep: 0.95, hurt: 1 }, pallet: { r: 0.8, keep: 0.93, hurt: 2 },
  case: { r: 0.7, keep: 0.92, hurt: 2 }, bale: { r: 0.95, keep: 0.86, hurt: 3 }, sign: { r: 0.4, keep: 0.96, hurt: 1 },
};

export class Sim {
  constructor(stage, { rig = stage.rig, mode = 'story' } = {}) {
    this.stage = stage; this.mode = mode; this.story = mode === 'story';
    this.track = buildTrack(stage);
    this.car = makeCar(rigById(rig), this.track, 14, stage.half * 0.3);
    this.events = []; this.t = 0; this.state = 'racing'; this.why = '';
    this.cargo = 100; this.cases = 0; this.finish = this.track.finish;
    this.hits = 0; this.tapes = 0; this.env = { grip: stage.grip, puddle: false, wind: { x: 0, z: 0 }, draft: false };
    this.combo = 0; this.comboT = 0; this.wallT = 0; this.place = 1;
    this.populate();
  }

  populate() {
    const { stage, track } = this, r = rng(stage.seed * 7919);
    // Checkpoints: roughly every 20 seconds of driving.
    const n = Math.max(3, Math.round(this.finish / (stage.pace * 20)));
    this.gates = [];
    for (let i = 1; i <= n; i++) this.gates.push({ s: this.finish * i / n, hit: false, last: i === n });
    this.clock = this.gates[0].s / stage.pace + 7;

    const lanes = Math.max(2, Math.round(stage.half / 2.7));
    const laneD = i => -stage.half + (i + 0.5) * (stage.half * 2 / lanes);
    this.lanes = lanes;
    this.traffic = [];
    const tr = stage.traffic;
    for (let s = 170; s < track.road * 1.15; s += tr.gapM * (0.6 + r() * 0.8)) {
      const onc = tr.oncoming && r() < tr.oncoming;
      const half = Math.floor(lanes / 2);
      const lane = tr.oncoming ? (onc ? Math.floor(r() * half) : half + Math.floor(r() * (lanes - half))) : Math.floor(r() * lanes);
      const kind = tr.mix[Math.floor(r() * tr.mix.length)];
      const v = lerp(tr.v[0], tr.v[1], r()) * (kind === 'tractor' ? 0.55 : 1);
      this.traffic.push({ id: this.traffic.length, kind, ...KINDS[kind], s: onc ? s * 1.5 + 200 : s, d: laneD(lane), lane: laneD(lane), dir: onc ? -1 : 1,
        v: v * (onc ? -1 : 1), cruise: v * (onc ? -1 : 1), vd: 0, spin: 0, yaw: 0, hitT: 0, tint: r(), passed: false, y: 0 });
    }

    this.rivals = (this.story && stage.rivals || []).map((q, i) => {
      const g = rigById(q.rig);
      return { ...q, rival: true, kind: q.rig, w: g.w, l: g.l, mass: g.mass, id: 'r' + i, s: 26 + i * 13, d: (i % 2 ? 1 : -1) * stage.half * 0.4,
        v: 0, vd: 0, spin: 0, yaw: 0, hitT: 0, dir: 1, tint: 0.5, dropT: 7 + i * 2, y: 0, vy: 0, done: false };
    });

    // Breakables: along the verges, with the odd one inside the road.
    this.props = [];
    const kinds = stage.props.split(' ');
    for (let s = 90; s < track.road - 70; s += 16 + r() * 26) {
      const cluster = 1 + Math.floor(r() * 3), side = r() < 0.5 ? -1 : 1;
      const kind = kinds[Math.floor(r() * kinds.length)];
      const base = side * (stage.half + 0.9 + r() * 4);
      for (let i = 0; i < cluster; i++) this.props.push({ kind, s: s + i * 2.4, d: base + (r() - 0.5) * 1.2, yaw: r() * 6, down: false });
    }
    // Cones on the way to each ramp, so it can be read from a distance.
    for (const q of track.ramps) if (!q.gap) for (let k = 0; k < 3; k++) for (const e of [-1, 1])
      this.props.push({ kind: 'cone', s: q.s - 4 - k * 7, d: q.d + e * (q.w / 2 + 0.3 + k * 0.25), yaw: 0, down: false });

    this.puddles = [];
    for (let i = 0; i < (stage.puddles || 0); i++) {
      const s = 160 + (i + r() * 0.7) * (track.road - 420) / stage.puddles;
      this.puddles.push({ s, d: (r() * 2 - 1) * stage.half * 0.7, len: 12 + r() * 14, w: 4 + r() * 3 });
    }

    // Things to grab, in short lines that swing across the road.
    this.items = [];
    const put = (kind, s, d) => this.items.push({ kind, s, d: clamp(d, -stage.half + 1, stage.half - 1), got: false });
    let i = 0;
    for (let s = 130; s < track.road - 160; s += 95 + r() * 50, i++) {
      const d = (r() * 2 - 1) * stage.half * 0.65;
      if (this.story && (stage.goal === 'collect' || i % 2 === 0)) {
        const run = stage.goal === 'collect' ? 2 : 3, lean = (r() - 0.5) * 3;
        for (let k = 0; k < run; k++) put('case', s + k * 9, d + lean * k);
      } else if (i % 6 === 1 || (!this.story && i % 4 === 1)) put('coffee', s, d);
      else if (this.story && i % 6 === 3) put('tape', s, d);
    }
    if (this.story) for (let k = 0; k < (stage.clocks || 0); k++) {
      const s = (k + 0.6) * track.road / (stage.clocks + 0.5);
      put('clock', s, (r() * 2 - 1) * stage.half * 0.8);
    }

    // Rolling things: triggered as you get close, always from the same place.
    this.rollers = [];
    if (stage.rolling) for (let s = 260; s < track.road - 200; s += 190 + r() * 150) {
      const q = Math.floor(s / 2);
      if (track.tunnel[q] || track.gap[q]) continue;
      const side = r() < 0.5 ? -1 : 1;
      this.rollers.push({ kind: stage.rolling, s, d: side * (track.lim + 3), side, r: stage.rolling === 'rock' ? 1.0 + r() * 0.5 : 0.9, on: false, vd: 0, v: 0, y: 0, a: 0, hit: false, gone: false });
    }
    this.tornado = stage.tornado ? { s: 240, d: 60 } : null;
  }

  say(t, o = {}) { this.events.push({ t, ...o }); }

  damage(n, why) {
    n *= 0.6;
    if (!this.story || n < 0.5 || this.state !== 'racing') return;
    this.cargo = Math.max(0, this.cargo - n);
    this.say('damage', { n, why });
    const floor = this.stage.goal === 'fragile' ? this.stage.keep : 0;
    if (this.cargo <= floor) this.end('failed', this.stage.goal === 'fragile' ? 'Too much broke on the way' : 'The cargo is in pieces');
  }
  hustle(n, label) {
    const before = this.car.meter;
    this.car.meter = clamp(before + n, 0, 100);
    if (label) this.say('hustle', { n, label });
  }
  end(state, why) { if (this.state !== 'racing') return; this.state = state; this.why = why; this.say(state, { why }); }

  step(inp) {
    const dt = STEP, { car, track, stage, env } = this;
    if (this.state === 'racing') this.t += dt;
    else {
      // Arrived: carry on up to the door and stop there. Failed: just stop.
      const left = track.len - 20 - car.s, far = this.state === 'won' && left > 0;
      inp = { steer: clamp(-car.d * 0.05 - wrap(car.th - car.yaw) * 2, -1, 1), gas: far && left > 25 && car.speed < 16, brake: !far || car.speed * car.speed > 22 * left, drift: false, boost: false };
    }

    // ── what the road is doing to you ──
    env.puddle = false;
    if (car.ground) for (const p of this.puddles) if (car.s > p.s && car.s < p.s + p.len && Math.abs(car.d - p.d) < p.w / 2) env.puddle = true;
    if (env.puddle && !this.wasPuddle) this.say('splash');
    this.wasPuddle = env.puddle;
    env.wind.x = env.wind.z = 0;
    if (this.tornado) {
      const q = this.tornado;
      q.s = lerp(q.s, clamp(car.s + 125 + 55 * Math.sin(this.t * 0.37), 0, track.len + 200), dt * 0.8);
      q.d = 62 * Math.sin(this.t * 0.31 + 1.1);
      const p = place(track, Math.min(q.s, track.len - 4), q.d, this._tp ||= {});
      const dx = p.x - car.x, dz = p.z - car.z, dist = Math.hypot(dx, dz) + 1;
      q.near = Math.exp(-dist / 60);
      const f = 17 * q.near;
      env.wind.x = dx / dist * f; env.wind.z = dz / dist * f;
    }
    env.draft = false;
    if (car.speed > 22) for (const o of this.movers()) {
      const ds = o.s - car.s;
      if (ds > 3 && ds < 26 && o.v > 10 && Math.abs(o.d - car.d) < 1.8) env.draft = true;
    }

    const ev = [];
    stepCar(car, inp, track, env, dt, ev);
    for (const e of ev) this.onCar(e);

    if (this.state === 'racing') {
      if (car.drifting) this.hustle(Math.min(0.55, Math.abs(car.slip)) * car.speed * 1.05 * dt);
      if (env.draft) this.hustle(9 * dt);
      if (!this.story) this.hustle(1.2 * dt);
    }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.wallT > 0) this.wallT -= dt;

    this.stepMovers(dt);
    this.stepRivals(dt);
    this.stepThings(dt);
    if (this.state === 'racing') this.rules(dt);
  }

  *movers() { yield* this.traffic; yield* this.rivals; }

  onCar(e) {
    const { car } = this;
    if (e.t === 'wall') {
      this.say('wall', e);
      if (this.wallT <= 0) { this.damage(clamp((e.hard - 4) * 0.8, 0, 14), 'wall'); this.wallT = 0.5; this.hits++; }
      this.combo = 0;
    } else if (e.t === 'land') {
      this.say('land', e);
      if (this.state !== 'racing') return;
      if (e.air > 0.45) {
        if (e.slip < 0.22 && e.hard < 22) this.hustle(Math.min(30, e.air * 16), e.air > 1.1 ? 'BIG AIR' : 'CLEAN LANDING');
        // A tall truck lands harder than the numbers say.
      }
      if (e.hard > 11) { car.vx *= 0.96; car.vz *= 0.96; this.damage((e.hard - 11) * 1.1, 'landing'); }
    } else if (e.t === 'fell') {
      this.say('fell'); this.damage(18, 'river');
      let s = car.s;
      while (s < this.track.len - 20 && !this.track.gap[Math.floor(s / 2)] && s < car.s + 60) s += 2;
      while (this.track.gap[Math.floor(s / 2)]) s += 2;
      respawn(car, this.track, s + 14, 12);
    } else if (e.t === 'lost') { this.say('respawn'); respawn(car, this.track, car.s, 10); }
    else this.say(e.t, e);
  }

  /** Two bodies on the road, one push. Speeds are along s and across d. */
  collide(o, ds, dd, L, W2) {
    const { car } = this;
    const th = car.th, tx = Math.sin(th), tz = Math.cos(th), rx = -Math.cos(th), rz = Math.sin(th);
    let vs = car.vx * tx + car.vz * tz, vd = car.vx * rx + car.vz * rz;
    const ma = car.rig.mass, mb = o.mass, m = ma + mb;
    const ps = L - Math.abs(ds), pd = W2 - Math.abs(dd);
    let hit;
    if (pd < ps) {                                    // side by side
      const sg = Math.sign(dd) || 1, rel = (vd - o.vd) * sg;
      car.x -= rx * sg * pd * mb / m; car.z -= rz * sg * pd * mb / m;
      o.d += sg * pd * ma / m;
      hit = Math.max(0, rel);
      if (rel > 0) { const j = rel * 1.35; vd -= sg * j * mb / m; o.vd += sg * j * ma / m; }
      vs *= 0.999;
    } else {
      const sg = Math.sign(ds) || 1, rel = (vs - o.v) * sg;
      car.x -= tx * sg * ps * mb / m; car.z -= tz * sg * ps * mb / m;
      o.s += sg * ps * ma / m;
      hit = Math.max(0, rel);
      if (rel > 0) {
        const j = rel * 1.3;
        vs -= sg * j * mb / m; o.v += sg * j * ma / m;
        const glance = clamp(dd / W2, -1, 1);
        o.vd += glance * hit * 0.35 * ma / m * 2; vd -= glance * hit * 0.22;
        o.spin += (glance || 0.3) * hit * 0.14 * ma / m * 2;
      }
    }
    car.vx = tx * vs + rx * vd; car.vz = tz * vs + rz * vd;
    return hit;
  }

  stepMovers(dt) {
    const { car, track } = this;
    for (const o of this.traffic) {
      if (o.gone) continue;
      if (o.hitT > 0) o.hitT -= dt;
      // Slow for whatever is in front, and leave the road at the end of it.
      o.v += clamp((o.hitT > 0 ? o.cruise * 0.3 : o.cruise) - o.v, -9 * dt, 5 * dt);
      o.vd += (clamp((o.lane - o.d) * 0.9, -2.5, 2.5) * (o.hitT > 0 ? 0 : 1) - o.vd) * Math.min(1, dt * (o.hitT > 0 ? 1.2 : 3));
      o.spin *= 1 - 2.2 * dt; o.yaw += o.spin * dt * 6;
      if (o.hitT <= 0) o.yaw *= 1 - 2.5 * dt;
      o.s += o.v * dt; o.d += o.vd * dt;
      const lim = track.lim - o.w / 2;
      if (Math.abs(o.d) > lim) { o.d = Math.sign(o.d) * lim; o.vd *= -0.4; }
      if (o.s > track.road - 6 || o.s < 4) { o.gone = true; continue; }
      if (track.gap[Math.floor(o.s / 2)] || (track.gap[Math.min(track.n - 1, Math.floor((o.s + 40) / 2))])) { o.gone = true; continue; }
      const ds = o.s - car.s;
      if (Math.abs(ds) > 30) { if (ds > 30) o.passed = false; continue; }
      this.touch(o, ds, dt);
      // Shaving past something counts once, when its tail goes by.
      if (!o.passed && ds < -(o.l + car.rig.l) / 2) {
        o.passed = true;
        const clear = Math.abs(o.d - car.d) - (o.w + car.rig.w) / 2;
        const rel = car.speed - Math.abs(o.v) * o.dir;
        if (o.hitT <= 0 && clear < 1.25 && clear > 0 && rel > 7 && this.state === 'racing') {
          this.combo++; this.comboT = 5;
          this.hustle(o.dir < 0 ? 16 : 10 + Math.min(8, this.combo * 2), this.combo > 1 ? `NEAR MISS x${this.combo}` : o.dir < 0 ? 'ONCOMING!' : 'NEAR MISS');
          this.say('whoosh', { side: Math.sign(o.d - car.d) });
        }
      }
    }
  }

  touch(o, ds) {
    const { car } = this;
    const turn = Math.abs(Math.sin(wrap(car.yaw - car.th)));
    const L = (o.l + car.rig.l) / 2, W2 = (o.w + car.rig.w + (car.rig.l - car.rig.w) * turn * 0.7) / 2;
    const dd = o.d - car.d;
    if (Math.abs(ds) >= L || Math.abs(dd) >= W2 || car.y - surfaceY(this.track, car.s, car.d) > 2.2) return;
    const hard = this.collide(o, ds, dd, L, W2);
    if (hard > 1.2 && !(o.hitT > 0.9)) {
      o.hitT = o.rival ? 0.35 : 1.6; this.hits++; this.combo = 0;
      if (hard > 9) car.stun = Math.min(0.35, hard * 0.012);
      this.say('crash', { hard, side: Math.sign(dd), kind: o.kind, rival: !!o.rival });
      this.damage(clamp((hard - 3) * 0.55 * Math.min(1.4, o.mass / car.rig.mass + 0.3), 0, 26), 'crash');
    }
  }

  stepRivals(dt) {
    const { car, track, stage } = this;
    let ahead = 1;
    for (const o of this.rivals) {
      const i = Math.floor(o.s / 2);
      if (o.hitT > 0) o.hitT -= dt;
      // How fast it could take the next bit of road, and how hard it is trying.
      let kMax = 0;
      for (let q = 0; q < 34; q += 4) kMax = Math.max(kMax, Math.abs(track.k[Math.min(track.n - 1, i + q)]));
      const lead = o.s - car.s;
      const band = lead > 60 ? lerp(1, 0.86, clamp((lead - 60) / 140, 0, 1)) : lead < -25 ? lerp(1, 1.16, clamp((-lead - 25) / 120, 0, 1)) : 1;
      let want = Math.min(o.v0 ||= o.v, 0) || stage.rivals[+o.id.slice(1)].v * band;
      want = Math.min(want, Math.sqrt(25.5 / Math.max(kMax, 1e-4)));
      if (o.done) want = 0;
      o.v += clamp(want - o.v, -20 * dt, (o.hitT > 0 ? 4 : 12.5) * dt);

      // Line: inside of the bend, round traffic, and at you if you're alongside.
      let line = clamp(track.k[Math.min(track.n - 1, i + 14)] * 900, -1, 1) * stage.half * 0.55;
      for (const c of this.traffic) {
        const ds = c.s - o.s;
        if (!c.gone && ds > 0 && ds < 48 && Math.abs(c.d - o.d) < (c.w + o.w) / 2 + 1.0) line = c.d + (c.d > 0 ? -1 : 1) * (c.w + o.w + 2.4);
      }
      if (Math.abs(lead) < 9 && this.t > 8) line = lerp(line, car.d, 0.75 * o.mean);
      line = clamp(line, -stage.half + 1.2, stage.half - 1.2);
      o.vd += (clamp((line - o.d) * 1.5, -8, 8) - o.vd) * Math.min(1, dt * 3);
      if (o.done) o.v = Math.max(0, o.v - 15 * dt);   // home: pull up outside
      o.s += o.v * dt; o.d = clamp(o.d + o.vd * dt, -track.lim + 1.2, track.lim - 1.2);
      o.spin *= 1 - 3 * dt;
      o.yaw += ((-o.vd / Math.max(14, o.v)) * 1.3 - o.yaw) * Math.min(1, 6 * dt) + o.spin * dt * 3;

      // Off a ramp it flies like anything else.
      const g = surfaceY(track, o.s, o.d);
      o.vy -= GRAV * dt; const y = (o.wy ?? g) + o.vy * dt;
      if (y <= g) { o.vy = clamp((g - (o.lg ?? g)) / dt, -20, 14); o.wy = g; } else o.wy = y;
      o.lg = g;

      this.touch(o, o.s - car.s);
      if (o.s >= this.finish && !o.done) { o.done = true; this.say('rivalHome', { name: o.name }); }

      // Cable spools off the back, when you're right behind.
      o.dropT -= dt;
      if (o.dropT <= 0 && lead > 14 && lead < 75 && this.state === 'racing') {
        o.dropT = 5.5 / o.mean;
        this.rollers.push({ kind: 'spool', s: o.s - 6, d: o.d, side: 0, r: 0.8, on: true, vd: (o.d > 0 ? -1 : 1) * 2.4, v: o.v * 0.45, y: 0.4, a: 0, hit: false, gone: false, life: 7 });
        this.say('drop', { name: o.name });
      }
      if (o.s > car.s) ahead++;
    }
    this.place = ahead;
  }

  stepThings(dt) {
    const { car, track } = this;
    const reach = car.rig.w / 2, nose = car.rig.l / 2;
    const low = car.y - surfaceY(track, car.s, car.d) < 1.4;

    for (const p of this.props) {
      if (p.down) continue;
      const ds = p.s - car.s;
      if (ds > 6 || ds < -6) continue;
      const q = PROP[p.kind];
      if (low && Math.abs(ds) < nose + q.r && Math.abs(p.d - car.d) < reach + q.r) {
        p.down = true; car.vx *= q.keep; car.vz *= q.keep;
        this.say('smash', { prop: p, kind: p.kind }); this.damage(q.hurt, 'prop');
      }
    }
    for (const p of this.items) {
      if (p.got || Math.abs(p.s - car.s) > nose + 1.4 || Math.abs(p.d - car.d) > reach + 1.3) continue;
      p.got = true;
      if (p.kind === 'case') { this.cases++; this.hustle(5); }
      if (p.kind === 'coffee') this.hustle(60, 'COFFEE');
      if (p.kind === 'tape') { this.cargo = Math.min(100, this.cargo + 12); this.tapes++; }
      if (p.kind === 'clock') this.clock += 3;
      this.say('pickup', { kind: p.kind, item: p });
    }
    for (const b of this.rollers) {
      if (b.gone) continue;
      const ds = b.s - car.s;
      if (!b.on) {
        if (ds < 118 && ds > 40) { b.on = true; b.vd = -b.side * (6 + (b.r * 3)); this.say('roller', { kind: b.kind, side: b.side }); }
        continue;
      }
      b.d += b.vd * dt; b.s += b.v * dt; b.a += (Math.abs(b.vd) + Math.abs(b.v)) / b.r * dt;
      if (b.life != null) { b.life -= dt; b.v *= 1 - 0.5 * dt; if (b.life <= 0) b.gone = true; }
      if (Math.abs(b.d) > track.lim + 8 || b.s > track.len - 5) b.gone = true;
      if (!b.hit && low && Math.abs(ds) < nose + b.r && Math.abs(b.d - car.d) < reach + b.r) {
        b.hit = true;
        const f = b.kind === 'rock' ? 0.55 : 0.78;
        car.vx *= f; car.vz *= f; car.stun = 0.2; this.hits++; this.combo = 0;
        b.vd = Math.sign(b.d - car.d || 1) * 9; b.v = car.speed * 0.9;
        this.say('crash', { hard: b.kind === 'rock' ? 16 : 8, side: Math.sign(b.d - car.d), kind: b.kind });
        this.damage(b.kind === 'rock' ? 14 : 6, b.kind);
      }
    }
  }

  rules(dt) {
    const { car, stage } = this;
    const timed = this.story && stage.goal !== 'rival';
    if (timed) this.clock -= dt;
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (g.hit || car.s < g.s) continue;
      g.hit = true; g.t = this.t;
      if (g.last) return this.home();
      const add = (this.gates[i + 1].s - g.s) / stage.pace;
      if (timed) this.clock += add;
      this.say('gate', { add: timed ? Math.round(add) : 0, at: this.t, i });
    }
    if (timed && this.clock <= 0) { this.clock = 0; this.end('failed', 'Out of time'); }
  }

  home() {
    const { stage } = this;
    if (this.story && stage.goal === 'collect' && this.cases < stage.need) return this.end('failed', `Only ${this.cases} of ${stage.need} cases made it`);
    if (this.story && stage.goal === 'rival' && this.place > 1) return this.end('failed', `You finished ${['', '1st', '2nd', '3rd', '4th'][this.place]}`);
    this.stars = [true, this.cargo >= 80, this.t <= stage.par];
    this.end('won', '');
  }
}

/** Drives by itself: the title screen's demo, and the tests' driver.
 *  skill 0..1 is how close to the limit it goes. */
export function autopilot(sim, skill = 0.9) {
  const { car, track, stage } = sim, r = car.rig, v = Math.max(8, car.speed);
  const ahead = clamp(v * 0.42, 9, 26);
  const i = Math.floor(car.s / 2);
  const k = track.k[Math.min(track.n - 1, i + Math.floor(ahead / 1.2))];
  let line = clamp(k * 700, -1, 1) * stage.half * 0.5;
  for (const p of sim.items) {
    const ds = p.s - car.s;
    if (!p.got && ds > 4 && ds < 60) { line = p.d; break; }
  }
  for (const q of track.ramps) if (q.gap && q.s > car.s && q.s - car.s < 160) line = 0;
  for (const o of sim.movers()) {
    const ds = o.s - car.s, close = car.speed - o.v;
    if (o.gone || ds < -3 || ds > Math.max(14, close * 1.5 + 8) || close < 1) continue;
    const need = (o.w + r.w) / 2 + 1.1;
    if (Math.abs(line - o.d) < need) line = o.d + (o.d > 0 ? -need : need);
  }
  line = clamp(line, -stage.half + 1.4, stage.half - 1.4);
  const p = place(track, Math.min(car.s + ahead, track.len - 3), line, {});
  const aim = Math.atan2(p.x - car.x, p.z - car.z);
  const e = wrap(aim - car.yaw);
  let kMax = 0;
  for (let q = 0; q < 52; q += 2) kMax = Math.max(kMax, Math.abs(track.k[Math.min(track.n - 1, i + q)]) * (q > 30 ? 0.8 : 1));
  const vMax = Math.sqrt(r.lat * stage.grip * lerp(0.6, 0.9, skill) / Math.max(kMax, 1e-4));
  const straight = kMax < 0.0025;
  return { steer: clamp(-e * 4.2, -1, 1), gas: car.speed < vMax, brake: car.speed > vMax + 4, drift: false,
    boost: skill > 0.6 && straight && (car.meter > 45 || (car.boosting && car.meter > 2)) };
}
