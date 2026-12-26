import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createState, neutral, stalled, step, STEP, type Controls, type State } from '../src/flight';
import { createWorld } from '../src/world';

const world = createWorld();
function fly(s: State, seconds: number, c: Partial<Controls> = {}) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(s, { ...neutral(), ...c }, world, STEP);
}
function takeoff() {
  const s = createState(world);
  fly(s, 8, { throttle: 1 });
  fly(s, 0.5, { pitch: 1 });
  fly(s, 3);
  return s;
}

test('stays parked without input', () => {
  const s = createState(world);
  fly(s, 5);
  assert.deepEqual([s.x, s.y, s.z, s.v], [0, 2, 0, 0]);
});

test('takes off with throttle and back pressure', () => {
  const s = takeoff();
  assert.equal(s.crashed, false);
  assert.ok(s.y > 20, `altitude ${s.y}`);
});

test('banking right turns right', () => {
  const s = takeoff();
  fly(s, 0.5, { roll: 1 });
  fly(s, 2);
  assert.ok(s.yaw > 0);
});

test('slow flight stalls', () => {
  const s = createState(world);
  Object.assign(s, { y: 500, v: 25, airborne: true });
  assert.ok(stalled(s));
});

test('a gentle touchdown is a landing, a dive is a crash', () => {
  const soft = createState(world);
  Object.assign(soft, { y: 3, airborne: true, v: 40, pitch: -0.05, z: 200 });
  fly(soft, 2);
  assert.equal(soft.crashed, false);
  assert.match(soft.msg, /landing/);

  const hard = createState(world);
  Object.assign(hard, { y: 30, airborne: true, v: 60, pitch: -0.8 });
  fly(hard, 2);
  assert.equal(hard.crashed, true);
});

test('passing a ring counts it once', () => {
  const s = createState(world);
  const r = world.rings[0];
  Object.assign(s, { x: r.x, y: r.y, z: r.z, v: 50, airborne: true });
  fly(s, 0.1);
  assert.deepEqual(s.passed.filter(Boolean).length, 1);
});

test('a very soft touchdown still counts as a landing', () => {
  const s = createState(world);
  Object.assign(s, { y: 2.005, airborne: true, v: 40, pitch: -0.02, z: 200 });
  fly(s, 1);
  assert.match(s.msg, /landing/);
});
