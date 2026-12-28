import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, STEP } from '../src/flight';
import { between, createPacer, pose } from '../src/motion';
import { createWorld } from '../src/world';

const world = createWorld();
const idle = { pitch: 0, roll: 0, yaw: 0, rudder: 0, trim: 0, throttle: 0, brake: false };

test('pictures at uneven fractions of a step show even motion', () => {
  const s = createState(world);
  Object.assign(s, { y: 500, airborne: true, vel: [0, 0, 200], airspeed: 200, thr: 1 });
  const shown = { ...s };
  let before = pose(s), pending = 0, last = NaN;
  const moved: number[] = [], raw: number[] = [];
  let lastRaw = s.z;
  for (let frame = 0; frame < 60; frame++) {
    for (pending += 0.0201; pending >= STEP; pending -= STEP) {
      before = pose(s);
      step(s, idle, world, STEP);
    }
    between(before, s, pending / STEP, shown);
    if (frame) { moved.push(shown.z - last); raw.push(s.z - lastRaw); }
    last = shown.z;
    lastRaw = s.z;
  }
  const spread = (v: number[]) => Math.max(...v.slice(1).map((m, i) => Math.abs(m / v[i] - 1))); // change from one picture to the next
  assert.ok(spread(raw) > 0.3, 'without it the steps show');
  assert.ok(spread(moved) < 0.05, `uneven: ${spread(moved)}`);
});

test('the pace settles on what nearly every picture can keep', () => {
  const p = createPacer();
  const run = (ms: number, n: number) => { for (let i = 0; i < n; i++) p.made(ms); };
  run(12, 60);
  assert.equal(p.every, 1);
  run(24, 30);
  assert.equal(p.every, 2);
  assert.ok(p.wait(16.7) && !p.wait(33.3));
  run(14, 300); // not clearly fast enough for every refresh
  assert.equal(p.every, 2);
  run(45, 90); // slower than 30 a second allows: late pictures, but the pace stays
  assert.equal(p.every, 2);
  assert.ok(!p.wait(33.3));
  run(8, 200);
  assert.equal(p.every, 1);
});
