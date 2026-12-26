import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIRPORTS, local, onRunway, place, runwayHeight } from '../src/airports';
import { autopilot, cycleAutopilot } from '../src/autopilot';
import { createState, neutral, setAttitude, step, STEP, type Controls, type State } from '../src/flight';
import { guidance } from '../src/nav';
import { createWorld } from '../src/world';

const world = createWorld();
function fly(s: State, seconds: number, pilot: Partial<Controls> = {}, destination = 1) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(s, autopilot(s, { ...neutral(), ...pilot }, AIRPORTS[destination], STEP, world), world, STEP);
}

test('every runway is on solid ground at its own height', () => {
  for (const a of AIRPORTS)
    for (const offset of a.runways)
      for (let along = 0; along <= a.length; along += 50) {
        const [x, z] = place(a, along, offset);
        assert.ok(onRunway(AIRPORTS, x, z));
        assert.ok(Math.abs(world.heightAt(x, z) - runwayHeight(a, along)) < 1.5, `${a.code} at ${along}: ${world.heightAt(x, z)}`);
      }
});

test('the approaches are clear of terrain and buildings down the glide path', () => {
  for (const a of AIRPORTS)
    for (let out = 100; out <= 12000; out += 100) {
      const [x, z] = place(a, 300 - out, 0);
      const path = runwayHeight(a, 300) + out * Math.tan((a.glide * Math.PI) / 180);
      assert.ok(world.heightAt(x, z) < path, `${a.code} ${out} m out: ground ${world.heightAt(x, z).toFixed(0)}, path ${path.toFixed(0)}`);
      for (const b of world.boxes) assert.ok(!(Math.abs(x - b.x) < b.w && Math.abs(z - b.z) < b.w && b.h > path), `${a.code}: building in the way`);
    }
});

test('each plane can leave every airport that is long enough', () => {
  for (const home of [0, 1, 2])
    for (const plane of [0, 1, 2, 3]) {
      if (home === 2 && plane > 1) continue;
      const s = Object.assign(createState(world, 0, plane, home), { assist: true });
      fly(s, 3);
      assert.ok(!s.airborne && Math.hypot(s.vel[0], s.vel[2]) === 0, 'stands still, even on the slope');
      const rotate = [30, 34, 90, 72][plane];
      for (let i = 0; i < 600; i++) fly(s, 0.1, { throttle: 1, pitch: !s.airborne && s.airspeed > rotate ? 1 : 0 });
      assert.ok(!s.crashed && s.y > AIRPORTS[home].elevation + 60, `plane ${plane} from ${home}: ${s.y.toFixed(0)} ${s.msg}`);
    }
});

test('the needles read zero on the approach and point back to it', () => {
  const a = AIRPORTS[1];
  const s = createState(world, 0, 3, 1);
  const set = (along: number, across: number, extra: number) => {
    [s.x, s.z] = place(a, along, across);
    s.y = 2 + (300 - along) * Math.tan((3 * Math.PI) / 180) + extra;
    return guidance(s, a).ils!;
  };
  const on = set(-8000, 0, 0);
  assert.ok(Math.abs(on.localizer) < 0.01 && Math.abs(on.glideslope) < 0.01);
  const off = set(-8000, 300, 100);
  assert.ok(off.localizer < -1 && off.glideslope < -0.5, 'right of and above: fly left and down');
  assert.ok(local(a, s.x, s.z).across > 0);
});

test('autopilot: holds height, heading and speed, then navigates to the runway line', () => {
  const s = Object.assign(createState(world, 0, 3, 0), { assist: true, airborne: true, thr: 0.6 });
  Object.assign(s, { x: 8000, y: 1500, z: 0, vel: [0, 0, 160], airspeed: 160, flaps: 0 });
  setAttitude(s, 0, 0, 0);
  cycleAutopilot(s);
  fly(s, 60);
  assert.ok(Math.abs(s.y - 1500) < 60 && Math.abs(s.yaw) < 0.05 && Math.abs(s.airspeed - 160) < 8, `${s.y} ${s.yaw} ${s.airspeed}`);
  cycleAutopilot(s);
  let lined = false;
  for (let i = 0; i < 400 && !lined; i++) {
    fly(s, 1);
    const p = local(AIRPORTS[1], s.x, s.z);
    lined = p.along > -8000 && p.along < -1000 && Math.abs(p.across) < 120;
  }
  assert.ok(lined && !s.crashed, `${JSON.stringify(local(AIRPORTS[1], s.x, s.z))}`);
});
