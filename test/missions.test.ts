import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local } from '../src/airports';
import { neutral, step, STEP, createState } from '../src/flight';
import { checked, rows } from '../src/menu';
import { advance, MISSIONS, missionRings, missionState, RING_RADIUS, type Run } from '../src/missions';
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
    assert.ok(s.y - world.heightAt(s.x, s.z) > 60, `${m.id} starts ${s.y - world.heightAt(s.x, s.z)} m up`);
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
  const m = set('vienna'), s = missionState(world, m, true), run: Run = { mission: m, time: 0 };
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
  const m = set('first'), s = missionState(world, m, true), run: Run = { mission: m, time: 0 };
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
