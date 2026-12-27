import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLEET } from '../src/aircraft';
import { createState, neutral, step, STEP, type Controls, type State } from '../src/flight';
import { airport, world } from './austria';

const HELI = FLEET.findIndex(a => a.rotor);
const make = (assist = true) => Object.assign(createState(world, 0, HELI, airport('LOWW')), { assist });
const run = (s: State, seconds: number, c: Partial<Controls> = {}) => {
  for (let i = 0; i < seconds / STEP; i++) step(s, { ...neutral(), ...c }, world, STEP);
};
const speed = (s: State) => Math.hypot(s.vel[0], s.vel[2]);

test('lifts off, hovers hands off, and lands again without a scratch', () => {
  const s = make(), start = { x: s.x, y: s.y, z: s.z };
  run(s, 5, { throttle: 1 });
  run(s, 6);
  assert.ok(s.airborne && s.y - start.y > 25, `${s.y - start.y}`);
  const high = s.y;
  run(s, 10);
  assert.ok(Math.abs(s.y - high) < 2, 'holds its height');
  assert.ok(Math.hypot(s.x - start.x, s.z - start.z) < 3, 'and its place');
  run(s, 40, { throttle: -1 });
  assert.ok(!s.airborne && !s.crashed, s.msg);
  assert.ok(s.touch && s.touch.sink < 2, s.msg);
});

test('Up flies faster, Down brings it back to a hover', () => {
  const s = make();
  run(s, 6, { throttle: 1 });
  run(s, 10, { pitch: -1 });
  run(s, 8);
  assert.ok(speed(s) > 50, `${speed(s)}`);
  assert.ok(s.pitch < -0.1, 'nose down to hold the speed');
  run(s, 3, { roll: 1 });
  assert.ok(s.roll > 0.2 && !s.crashed);
  // Down until it stands
  for (let i = 0; i < 40 / STEP && s.heli!.forward > 0; i++) step(s, { ...neutral(), pitch: 1 }, world, STEP);
  run(s, 12);
  assert.ok(speed(s) < 1, `${speed(s)}`);
});

test('without the assist it can be lifted and flown, and a hard arrival breaks it', () => {
  const s = make(false);
  run(s, 2.2, { throttle: 1 });
  run(s, 4);
  assert.ok(s.airborne && !s.crashed, s.msg);
  run(s, 1.5, { pitch: -1 });
  run(s, 3);
  assert.ok(speed(s) > 5, `${speed(s)}`);
  run(s, 3, { throttle: -1 });
  run(s, 30);
  assert.ok(s.crashed, s.msg);
});
