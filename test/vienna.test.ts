import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local, place, runwayHeight } from '../src/airports';
import { FLEET } from '../src/aircraft';
import { autopilot } from '../src/autopilot';
import { createState, neutral, step, STEP } from '../src/flight';
import { PLACES } from '../src/places';
import { createRenderer } from '../src/raster';
import { at, world } from './austria';

const height = (lat: number, lon: number) => world.heightAt(...at(lat, lon));

test('the land is where it should be', () => {
  assert.ok(height(48.2085, 16.3731) > 150 && height(48.2085, 16.3731) < 200, 'Stephansplatz, about 170 m');
  assert.ok(height(47.767, 15.807) > 1950, 'Schneeberg, 2076 m');
  assert.ok(height(47.83, 16.77) < 125, 'Neusiedler See, about 115 m');
  assert.ok(world.isWater(...at(47.83, 16.77)), 'lake');
  assert.ok(!world.isWater(...at(48.2085, 16.3731)));
  assert.equal(world.cover(...at(48.2, 16.37)), null, 'no made-up house where the real ones are not yet here, and no tree');
});

test('runways are level or evenly sloped, dry and clear of buildings', () => {
  for (const a of world.airports.flatMap(a => [a, ...(a.also ?? [])])) {
    for (let along = 0; along <= a.length; along += 25)
      for (const across of [-a.width / 2 + 1, 0, a.width / 2 - 1]) {
        const [x, z] = place(a, along, across);
        assert.ok(world.onRunway(x, z) && !world.isWater(x, z));
        assert.ok(Math.abs(world.heightAt(x, z) - runwayHeight(a, along)) < 1.5, `${a.code} ${along}: ${world.heightAt(x, z) - runwayHeight(a, along)}`);
        assert.ok(!world.boxes.some(b => Math.abs(x - b.x) < b.w && Math.abs(z - b.z) < b.w));
      }
  }
});

test('the approaches of the two lowland airports are clear', () => {
  for (const a of world.airports.slice(0, 2))
    for (let out = 100; out <= 8000; out += 100) {
      const [x, z] = place(a, 300 - out, 0);
      const path = runwayHeight(a, 300) + out * Math.tan((a.glide * Math.PI) / 180);
      assert.ok(world.heightAt(x, z) < path, `${a.code} ${out} m out: ${world.heightAt(x, z).toFixed(0)} against ${path.toFixed(0)}`);
    }
});

test('planes can take off from the airports that suit them', () => {
  for (const home of [0, 1, 2])
    for (const plane of [0, 1, 2, 3]) {
      if (plane > 1 && home !== 1) continue;
      const s = Object.assign(createState(world, 0, plane, home), { assist: true });
      const rotate = [30, 34, 90, 72][plane], a = world.airports[home];
      for (let i = 0; i < 60 / STEP; i++) step(s, { ...neutral(), throttle: 1, pitch: !s.airborne && s.airspeed > rotate ? 1 : 0 }, world, STEP);
      assert.ok(!s.crashed && s.y > a.elevation + 60, `plane ${plane} from ${a.code}: ${(s.y - a.elevation).toFixed(0)} ${s.msg}`);
    }
});

test('the autopilot climbs over the mountains on the way', () => {
  const s = Object.assign(createState(world, 0, 3, 1), { assist: true, airborne: true, thr: 0.8, flaps: 0 });
  Object.assign(s, { y: 700, vel: [-150, 0, -60], airspeed: 160 });
  s.autopilot = { mode: 'nav', altitude: 700, heading: -1.9, speed: 160, climbAngle: 0 };
  s.fwd = [-0.93, 0, -0.37]; s.right = [-0.37, 0, 0.93]; s.yaw = Math.atan2(-0.93, -0.37);
  let closest = Infinity;
  for (let i = 0; i < 700 / STEP && !s.crashed; i++) {
    step(s, autopilot(s, neutral(), world.airports[2], STEP, world), world, STEP);
    const p = local(world.airports[2], s.x, s.z);
    closest = Math.min(closest, Math.hypot(p.along, p.across));
    if (closest < 15000) break;
  }
  assert.ok(!s.crashed && closest < 15000, `${s.msg} ${(closest / 1000).toFixed(0)} km`);
});

test('the city renders', () => {
  const render = createRenderer(world), W = 320, H = 180, pixels = new Uint32Array(W * H);
  const [x, z] = at(48.19, 16.37);
  render({ pos: [x, 600, z], yaw: 0, pitch: -0.3, roll: 0, distance: 12000 }, [], W, H, 0, H, pixels, new Float32Array(W * H));
  assert.ok(pixels.every(p => p >>> 24 === 255));
});

test('every airport can be taken off from', () => {
  for (const [home, a] of world.airports.entries()) {
    const jets = !PLACES[0].airports[home].short;
    for (const plane of [...FLEET.keys()].filter(n => jets || !FLEET[n].long)) {
      const s = Object.assign(createState(world, 0, plane, home), { assist: true });
      const rotate = [30, 34, 90, 72, 28, 62, 68, 85, 62, 0, 95][plane];
      for (let i = 0; i < 40 / STEP; i++) step(s, { ...neutral(), throttle: 1, pitch: !s.airborne && s.airspeed > rotate ? 1 : 0 }, world, STEP);
      assert.ok(!s.crashed && s.airborne, `plane ${plane} from ${a.code}: ${s.msg}`);
    }
  }
});

test('the western half of the country is where it should be', () => {
  assert.ok(height(47.0742, 12.6947) > 3600, 'Grossglockner, 3798 m');
  assert.ok(height(47.2692, 11.3933) > 550 && height(47.2692, 11.3933) < 620, 'Innsbruck old town');
  for (const [lat, lon, name] of [[47.55, 9.55, 'Bodensee'], [47.315, 12.8005, 'Zeller See'], [47.87, 13.54, 'Attersee'], [47.46, 11.71, 'Achensee']] as const)
    assert.ok(world.isWater(...at(lat, lon)), name);
});
