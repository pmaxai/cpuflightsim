import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLEET } from '../src/aircraft';
import { createState, neutral, step, STEP } from '../src/flight';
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
