// node --test test/   — no browser, no drawing: a bot drives every stage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages.js';
import { RIGS } from '../js/rigs.js';
import { buildTrack, selfClearance, place, locate } from '../js/track.js';
import { Sim, autopilot } from '../js/sim.js';

export function drive(stage, opt, skill = 0.9, cap = 400) {
  const sim = new Sim(stage, opt);
  const log = {};
  while (sim.state === 'racing' && sim.t < cap) {
    sim.step(autopilot(sim, skill));
    for (const e of sim.events) log[e.t] = (log[e.t] || 0) + 1;
    sim.events.length = 0;
    if (!Number.isFinite(sim.car.x + sim.car.y + sim.car.yaw)) throw new Error('NaN at s=' + sim.car.s);
  }
  return { sim, log };
}

for (const stage of STAGES) {
  test(`${stage.id}: the road never runs into itself, and (s,d) round-trips`, () => {
    const t = buildTrack(stage);
    const c = selfClearance(t);
    assert.ok(c.best > 2 * t.lim + 24, `${c.best.toFixed(0)}m apart at ${c.where}`);
    let hint = 0;
    for (let s = 10; s < t.len - 10; s += 7) {
      const p = place(t, s, 3), q = locate(t, p.x, p.z, hint); hint = q.i;
      assert.ok(Math.abs(q.s - s) < 0.4 && Math.abs(q.d - 3) < 0.2, `${s} -> ${q.s},${q.d}`);
    }
  });
  test(`${stage.id}: the story can be finished`, () => {
    const { sim } = drive(stage, { mode: 'story' }, 0.95);
    assert.equal(sim.state, 'won', `${sim.why} at ${sim.car.s.toFixed(0)}/${sim.finish.toFixed(0)}m, ${sim.t.toFixed(1)}s, cargo ${sim.cargo.toFixed(0)}`);
  });
  test(`${stage.id}: every rig can get round a time trial, and the same drive gives the same time`, () => {
    for (const r of RIGS) {
      const a = drive(stage, { mode: 'trial', rig: r.id }), b = drive(stage, { mode: 'trial', rig: r.id });
      assert.equal(a.sim.state, 'won', r.id);
      assert.equal(a.sim.t, b.sim.t);
    }
  });
}

test('winning always rolls up to the venue and stops there, in every rig', () => {
  for (const stage of STAGES) for (const r of RIGS) {
    const { sim } = drive(stage, { mode: 'trial', rig: r.id }, 0.9);
    const t = sim.t;
    for (let i = 0; i < 120 * 14; i++) sim.step({ steer: 0, gas: true, brake: false, drift: false, boost: true });
    const left = sim.track.len - sim.car.s;
    assert.ok(left > 8 && left < 45 && sim.car.speed < 1, `${stage.id} ${r.id}: ${left.toFixed(0)}m short at ${sim.car.speed.toFixed(1)}`);
    assert.equal(sim.t, t, 'the clock stops at the last gate');
  }
});

test('holding boost from the start runs dry, in every stage and both modes', () => {
  for (const stage of STAGES) for (const mode of ['story', 'trial']) {
    const sim = new Sim(stage, { mode }); let spent = 0, had = sim.car.meter, on = 0, longest = 0;
    while (sim.state === 'racing' && sim.t < 60) {
      const before = sim.car.meter; sim.step({ ...autopilot(sim, 0.9), gas: true, boost: true }); sim.events.length = 0;
      if (sim.car.boosting) { on++; spent += 30 / 120; } else on = 0; longest = Math.max(longest, on / 120);
      had += Math.max(0, sim.car.meter - before + (sim.car.boosting ? 30 / 120 : 0));
    }
    assert.ok(spent <= had + 1, `${stage.id} ${mode}: boosted ${spent.toFixed(0)} on ${had.toFixed(0)} earned`);
    assert.ok(longest < 12, `${stage.id} ${mode}: ${longest.toFixed(1)}s without a break`);
  }
});
