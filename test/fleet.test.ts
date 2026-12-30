import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLEET } from '../src/aircraft';
import { createState, neutral, setAttitude, step, STEP } from '../src/flight';
import { airport, world } from './austria';

test('every aircraft climbs, then flies on hands off without stalling or diving', () => {
  for (const [plane, craft] of FLEET.entries()) {
    const s = Object.assign(createState(world, 0, plane, airport('LOWW')), { assist: true });
    if (craft.rotor) continue; // see heli.test.ts
    const run = (seconds: number, pull = false, throttle = 1) => {
      for (let i = 0; i < seconds / STEP; i++)
        step(s, { ...neutral(), throttle, pitch: pull && !s.airborne && s.airspeed > craft.refSpeed * (craft.refSpeed < 40 ? 0.9 : 1.1) ? 1 : 0 }, world, STEP);
    };
    run(60, true);
    const early = s.y;
    run(30);
    assert.ok(!s.crashed && s.airborne, `${craft.name}: ${s.msg}`);
    assert.ok(s.y > early && s.y < 30000, `${craft.name} climbs: ${early.toFixed(0)} then ${s.y.toFixed(0)}`);
    assert.ok(s.airspeed > 20, `${craft.name}: ${s.airspeed.toFixed(0)} m/s`);
    console.log(craft.name, 'height', s.y.toFixed(0), 'speed', (s.airspeed * 3.6).toFixed(0), 'climb', s.vel[1].toFixed(1));
  }
});

test('the motor glider glides far with the engine off', () => {
  const s = Object.assign(createState(world, 0, 4, airport('LOWW')), { assist: true, airborne: true, y: 1500, thr: 0 });
  s.vel = [s.fwd[0] * 38, 0, s.fwd[2] * 38];
  for (let i = 0; i < 60 / STEP; i++) step(s, neutral(), world, STEP);
  const sink = (1500 - s.y) / 60;
  assert.ok(!s.crashed && sink < 2, `sinks ${sink.toFixed(1)} m/s`);
});

test('high up with the afterburner the fast jets reach Mach 2 in level flight within two minutes', () => {
  for (const craft of FLEET.filter(a => a.afterburner)) {
    const s = Object.assign(createState(world, 0, FLEET.indexOf(craft), airport('LOWW')), { airborne: true, y: 11000, thr: 1, afterburner: true, assist: true, flaps: 0, gear: 0 });
    setAttitude(s, 0, 0, 0);
    s.vel = [0, 0, 295]; // Mach 1
    let t = 0;
    // the height is held, as a pilot does: without the climb or dive that would give or take speed
    for (; t < 120 && s.mach < 2; t += STEP) {
      step(s, neutral(), world, STEP);
      s.y = 11000;
      s.vel[1] = 0;
    }
    assert.ok(s.mach >= 2 && !s.crashed, `${craft.name}: Mach ${s.mach.toFixed(2)} after ${t.toFixed(0)} s`);
    console.log(craft.name, 'Mach 2 after', t.toFixed(0), 's');
  }
});
