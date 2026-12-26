import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { place, runwayHeight } from '../src/airports';
import { createState, neutral, step, STEP } from '../src/flight';
import { placeById } from '../src/places';
import { createRenderer } from '../src/raster';
import { decodeTerrain, projection } from '../src/realworld';

const world = placeById('styria').create(decodeTerrain(gunzipSync(readFileSync('data/styria.bin'))));
const at = projection([47.05, 14.75]);

test('the circuit is one lap of the right length, climbing to turn 3', () => {
  const line = world.track!.line;
  const length = line.reduce((sum, [x, z], i) => sum + Math.hypot(x - line[(i + 1) % line.length][0], z - line[(i + 1) % line.length][1]), 0);
  assert.ok(Math.abs(length - 4318) < 60, `${length}`);
  const climb = world.heightAt(...at(47.2262, 14.7542)) - world.heightAt(...at(47.22, 14.7651));
  assert.ok(climb > 40 && climb < 80, `${climb}`);
});

test('the ground never pokes through the track, and nothing stands on it', () => {
  const asphalt = world.faces.filter(f => f.c === '#3b3d40' || f.c === '#404246');
  assert.ok(asphalt.length > 500);
  for (const f of asphalt)
    for (const [x, y, z] of [...f.p, [0, 1, 2].map(k => f.p.reduce((s, p) => s + p[k], 0) / 4)]) {
      const above = y - world.heightAt(x, z);
      assert.ok(above > 0.15 && above < 16, `${above.toFixed(2)} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      assert.ok(!world.boxes.some(b => Math.abs(x - b.x) < b.w && Math.abs(z - b.z) < b.w && y < b.h - 0.5 && b.h - y < 4));
    }
});

test('runways are dry and follow their height', () => {
  for (const a of world.airports)
    for (let along = 0; along <= a.length; along += 25) {
      const [x, z] = place(a, along, 0);
      assert.ok(!world.isWater(x, z));
      assert.ok(Math.abs(world.heightAt(x, z) - runwayHeight(a, along)) < 1.5, `${a.code} ${along}: ${world.heightAt(x, z) - runwayHeight(a, along)}`);
    }
});

test('each plane can take off from Zeltweg, Graz and Klagenfurt', () => {
  for (const home of [0, 1, 2])
    for (const plane of [0, 1, 2, 3]) {
      const s = Object.assign(createState(world, 0, plane, home), { assist: true }), a = world.airports[home];
      const rotate = [30, 34, 90, 72][plane];
      for (let i = 0; i < 70 / STEP; i++) step(s, { ...neutral(), throttle: 1, pitch: !s.airborne && s.airspeed > rotate ? 1 : 0 }, world, STEP);
      assert.ok(!s.crashed && s.y > a.elevation + 60, `plane ${plane} from ${a.code}: ${(s.y - a.elevation).toFixed(0)} ${s.msg}`);
    }
});

test('the region renders', () => {
  const render = createRenderer(world), pixels = new Uint32Array(320 * 180);
  render({ pos: [...[at(47.215, 14.765)[0]], 1100, at(47.215, 14.765)[1]] as [number, number, number], yaw: 0, pitch: -0.4, roll: 0, distance: 12000 },
    [], 320, 180, 0, 180, pixels, new Float32Array(pixels.length));
  assert.ok(pixels.every(p => p >>> 24 === 255));
});
