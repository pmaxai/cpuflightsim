import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local } from '../src/airports';
import { cloudCaps, lift, thermal } from '../src/air';
import { createState, neutral, step, STEP } from '../src/flight';
import { trafficState } from '../src/traffic';
import { airport, at, world } from './austria';

const [hx, hz] = at(47.25, 14.75);
const near = () => {
  for (let n = 0; n < 40; n++) {
    const t = thermal(world, Math.floor(hx / 1400) + (n % 7), Math.floor(hz / 1400) + Math.floor(n / 7));
    if (t) return t;
  }
  throw new Error('no thermal near Zeltweg');
};

test('a warm column lifts, on a cold day it does not', () => {
  const t = near(), y = t.top - 400;
  assert.ok(lift(world, t.x, y, t.z, 0, 0, 1) > 1.5);
  assert.equal(lift(world, t.x, y, t.z, 0, 0, 0), 0);
  assert.equal(lift(world, t.x, t.top + 100, t.z, 0, 0, 1), 0, 'no higher than its cloud');
  assert.ok(cloudCaps(world, t.x, t.z, 1).length > 30);
});

test('a glider circling in it gains height', () => {
  const t = near(), s = createState(world, 0, 4, airport('LOXZ'));
  Object.assign(s, { x: t.x + 170, z: t.z, y: t.top - 600, airborne: true, warmth: 1 });
  s.vel = [0, 0, 30];
  const start = s.y;
  for (let i = 0; i < 90 / STEP; i++) {
    const bank = -30 * Math.PI / 180; // turning left, round the column
    step(s, { ...neutral(), roll: Math.max(-1, Math.min(1, (bank - s.roll) * 3)), pitch: s.airspeed > 34 ? 0.2 : s.airspeed < 28 ? -0.1 : 0.05 }, world, STEP);
  }
  assert.ok(s.y > start + 30, `${(s.y - start).toFixed(0)} m, ${s.msg}`);
});

test('the other aircraft fly round, land on their runway and stay above ground', () => {
  const like = createState(world, 0, 0, 0);
  for (const a of world.airports) {
    let down = 0;
    for (let time = 0; time < 700; time += 0.5) {
      const s = trafficState(world, like, a, time);
      assert.ok(s, a.code);
      const clear = s.y - 2 - Math.max(0, world.heightAt(s.x, s.z));
      const p = local(a, s.x, s.z);
      if (!s.airborne) { down++; assert.ok(Math.abs(p.across) < 40 && p.along > -300 && p.along < a.length + 300, `${a.code} on the ground at ${p.along.toFixed(0)} ${p.across.toFixed(0)}`); }
      assert.ok(clear > -3, `${a.code} at ${time} s: ${clear.toFixed(0)} m`);
    }
    assert.ok(down > 0, `${a.code} never on the ground`);
  }
});
