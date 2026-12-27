import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local } from '../src/airports';
import { neutral, step, STEP, createState } from '../src/flight';
import { checked, rows } from '../src/menu';
import { advance, hintNumber, MISSIONS, missionPads, missionRings, missionState, RING_RADIUS, type Run } from '../src/missions';
import { airport, world } from './austria';

const free = world.rings;
const set = (id: string) => {
  const m = MISSIONS.find(m => m.id === id)!;
  world.rings = missionRings(m);
  world.ordered = true;
  return m;
};
const done = () => { world.rings = free; world.ordered = false; };

test('every task starts clear of the ground and stays clear for the first seconds', () => {
  for (const m of MISSIONS) {
    set(m.id);
    const s = missionState(world, m, true);
    assert.ok(!s.airborne || s.y - world.heightAt(s.x, s.z) > 60, `${m.id} starts ${s.y - world.heightAt(s.x, s.z)} m up`);
    for (let i = 0; i < 6 / STEP; i++) step(s, neutral(), world, STEP);
    assert.ok(!s.crashed, `${m.id}: ${s.msg}`);
    done();
  }
});

test('rings hang clear of the ground', () => {
  for (const m of MISSIONS)
    for (const [n, r] of missionRings(m).entries())
      assert.ok(r.y - world.heightAt(r.x, r.z) >= RING_RADIUS, `${m.id} ring ${n}: ${Math.round(r.y - world.heightAt(r.x, r.z))} m above ${Math.round(world.heightAt(r.x, r.z))}`);
});

test('rings count in their order only, and the course ends at the last one', () => {
  const m = set('vienna'), s = missionState(world, m, true), run: Run = { mission: m, time: 0, pad: 0 };
  const through = (n: number) => {
    const r = world.rings[n];
    Object.assign(s, { x: r.x, y: r.y, z: r.z });
    step(s, neutral(), world, STEP);
    advance(run, s, world, STEP);
  };
  through(2);
  assert.equal(s.passed.filter(Boolean).length, 0);
  for (let n = 0; n < world.rings.length; n++) through(n);
  assert.ok(run.done && run.done.stars === 3, JSON.stringify(run));
  done();
});

test('a landing task is done once the aircraft has slowed down on its runway', () => {
  const m = set('first'), s = missionState(world, m, true), run: Run = { mission: m, time: 0, pad: 0 };
  const a = world.airports[airport(m.at)];
  s.touch = { x: a.x + Math.sin(a.heading) * 320, z: a.z + Math.cos(a.heading) * 320, yaw: a.heading, sink: 0.5, speed: 30, crashed: false };
  advance(run, s, world, STEP);
  assert.equal(run.done, undefined, 'still flying');
  Object.assign(s, { airborne: false, vel: [0, 0, 0] });
  advance(run, s, world, STEP);
  assert.ok((run as Run).done!.stars >= 2);
  assert.ok(local(a, s.x, s.z).along < 0);
  done();
});

test('the glider can reach its runway', () => {
  const m = set('deadstick'), s = createState(world, 0, m.plane, airport(m.at));
  const [x, z] = [s.x, s.z], from = missionState(world, m, true);
  const distance = Math.hypot(from.x - x, from.z - z), height = from.y - world.airports[airport(m.at)].elevation;
  assert.ok(distance / height < 14, `needs a glide of ${distance / height}`);
  done();
});

test('choosing a task leaves only the choices that still matter', () => {
  const c = checked({ mission: 2 });
  assert.ok(!rows({ choice: c, row: 'start', flying: false }).includes('plane'));
  assert.ok(rows({ choice: checked(null), row: 'start', flying: false }).includes('plane'));
  assert.equal(checked({ mission: 99 }).mission, 0);
});

test('rescue markers lie where one can set down, and reaching them in turn finishes the task', () => {
  for (const m of MISSIONS.filter(m => m.pads)) {
    set(m.id);
    for (const [x, z] of missionPads(m)) {
      const slope = Math.hypot(world.heightAt(x + 4, z) - world.heightAt(x - 4, z), world.heightAt(x, z + 4) - world.heightAt(x, z - 4)) / 8;
      assert.ok(slope < 0.2 && !world.isWater(x, z), `${m.id}: slope ${slope}`);
    }
    const s = missionState(world, m, true), run: Run = { mission: m, time: 0, pad: 0 };
    for (const [x, z] of [...missionPads(m)].reverse().concat(missionPads(m).slice(1))) {
      // arriving from above and settling, the way it is flown
      Object.assign(s, { x, z, y: world.heightAt(x, z) + 6, airborne: true, flown: 100, vel: [0, 0, 0], heli: { forward: 0, side: 0, turn: 0 } });
      for (let i = 0; i < 12 / STEP; i++) { step(s, { ...neutral(), throttle: -1 }, world, STEP); advance(run, s, world, STEP); }
      assert.ok(!s.crashed, `${m.id}: ${s.msg}`);
    }
    assert.ok((run as Run).done, `${m.id}: ${run.pad}`);
    done();
  }
});

test('flight school starts on the runway, facing its first ring, and explains each step', () => {
  const m = set('school'), s = missionState(world, m, true), ring = world.rings[0];
  assert.ok(!s.airborne);
  const off = Math.atan2(ring.x - s.x, ring.z - s.z) - s.yaw;
  assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.1, `${off}`);
  assert.equal(hintNumber(s), 0);
  s.airborne = true;
  assert.equal(hintNumber(s), 1);
  s.passed = s.passed.map(() => true);
  s.airborne = false;
  assert.equal(hintNumber(s), m.hints!.length - 1);
  done();
});
