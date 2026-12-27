import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place, runwayHeight } from '../src/airports';
import { autopilot, cycleAutopilot } from '../src/autopilot';
import { createState, neutral, step, STEP } from '../src/flight';
import { createRenderer } from '../src/raster';
import type { RealWorld } from '../src/realworld';
import { createStream } from '../src/stream';
import { PLACES } from '../src/places';
import { CELL, sample, TILE } from '../src/world';
import { airport, at, base, tileFiles, world } from './austria';

test('neighbouring tiles share their edges, and the overview agrees with them', () => {
  const n = TILE + 1;
  assert.equal(tileFiles.length, (base.meta.cols / TILE) * (base.meta.rows / TILE));
  for (const [id, tile] of world.tiles) {
    const [ti, tj] = id.split(',').map(Number), east = world.tiles.get(`${ti + 1},${tj}`), north = world.tiles.get(`${ti},${tj + 1}`);
    for (let k = 0; k < n; k++) {
      if (east) assert.equal(tile.height[k * n + TILE], east.height[k * n]);
      if (north) assert.equal(tile.height[TILE * n + k], north.height[k]);
    }
    for (let j = 0; j <= TILE; j += 64)
      for (let i = 0; i <= TILE; i += 64)
        assert.equal(world.terrain.coarse!.height(ti * TILE + i, tj * TILE + j), tile.height[j * n + i]);
  }
});

test('without its tile the ground is still there, roughly', () => {
  const bare = PLACES[0].create(base);
  for (const [lat, lon] of [[47.2, 14.75], [48.2, 16.37], [46.65, 14.33]])
    assert.ok(Math.abs(bare.heightAt(...at(lat, lon)) - world.heightAt(...at(lat, lon))) < 150);
  const far = (base.meta.i0 - 500) * CELL;
  assert.equal(bare.heightAt(far, 0), bare.heightAt(base.meta.i0 * CELL, 0)); // the edge goes on
});

test('tiles are fetched ahead and dropped behind', async () => {
  const fresh = PLACES[0].create(base) as RealWorld;
  const files = Object.fromEntries(tileFiles.map(f => [f.slice(0, -4), f]));
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => new Response((await import('node:fs')).readFileSync(`data/austria/${url}`))) as typeof fetch;
  try {
    const changes: boolean[] = [];
    const stream = createStream(fresh.terrain, fresh.tiles, files, (_i, _j, tile) => changes.push(!!tile));
    const [x, z] = at(48.11, 16.57), [x1, z1] = at(47.2, 14.75); // Schwechat, Zeltweg
    await stream.ensure(x, z, 14000);
    const first = fresh.tiles.size;
    assert.ok(stream.ready(x, z) && first >= 4 && first <= 9, `${first}`);
    assert.ok(!stream.ready(x1, z1));
    await stream.ensure(x1, z1, 14000);
    stream.update([[x1, z1]], 14000);
    assert.ok(!stream.ready(x, z) && fresh.tiles.size <= 9);
    assert.ok(changes.includes(false));
  } finally {
    globalThis.fetch = real;
  }
});

test('the autopilot flies from Vienna to Zeltweg without a break', () => {
  const home = airport('LOWW'), goal = world.airports[airport('LOXZ')];
  const s = Object.assign(createState(world, 0, 3, home), { assist: true });
  for (let i = 0; i < 60 / STEP; i++) step(s, { ...neutral(), throttle: 1, pitch: !s.airborne && s.airspeed > 72 ? 1 : 0 }, world, STEP);
  assert.ok(s.airborne && !s.crashed, s.msg);
  cycleAutopilot(s);
  cycleAutopilot(s); // hold, then navigate to the destination
  let closest = Infinity, c = neutral();
  c.throttle = 1;
  for (let i = 0; i < 1500 / STEP && closest > 8000; i++) {
    step(s, autopilot(s, c, goal, STEP, world), world, STEP);
    assert.ok(!s.crashed, s.msg);
    closest = Math.min(closest, Math.hypot(s.x - goal.x, s.z - goal.z));
  }
  assert.ok(closest <= 8000, `${closest}`);
});

test('a long view renders from a few tiles and the overview', () => {
  const some = PLACES[0].create(base) as RealWorld;
  const [x, z] = at(47.2, 14.75), ti = Math.floor(x / CELL / TILE), tj = Math.floor(z / CELL / TILE);
  some.tiles.set(`${ti},${tj}`, world.tiles.get(`${ti},${tj}`)!);
  const render = createRenderer(some), draw = () => {
    const pixels = new Uint32Array(320 * 180);
    render({ pos: [x, 3000, z], yaw: 1, pitch: -0.3, roll: 0, distance: 70000 }, [], 320, 180, 0, 180, pixels, new Float32Array(pixels.length));
    return pixels;
  };
  const before = draw();
  assert.ok(before.every(p => p >>> 24 === 255));
  some.tiles.clear();
  render.forget(ti, tj);
  assert.ok(draw().every(p => p >>> 24 === 255));
});

test('each lake lies at its own level', () => {
  for (const [name, lat, lon, level] of [['Wörthersee', 46.625, 14.15, 440], ['Neusiedler See', 47.83, 16.77, 115], ['Lipno reservoir', 48.640, 14.185, 725]] as const) {
    const h = world.heightAt(...at(lat, lon));
    assert.ok(world.isWater(...at(lat, lon)) && Math.abs(h - level) < 8, `${name}: ${h.toFixed(0)} m`);
  }
});

test('planes stand on the paving, and the land under it stays just below', () => {
  for (const a of world.airports.flatMap(a => [a, ...(a.also ?? [])]))
    for (let along = 0; along <= a.length; along += 20)
      for (const across of [-a.width / 2 + 1, 0, a.width / 2 - 1]) {
        const [x, z] = place(a, along, across), paving = runwayHeight(a, along);
        assert.ok(Math.abs(world.heightAt(x, z) - paving) < 0.01, `${a.code} ${along}`);
        const under = paving - sample(world.terrain, x, z);
        assert.ok(under > -0.05 && under < 1.1, `${a.code} ${along}: land ${under.toFixed(2)} m below`);
      }
});

test('realistic mode paints every pixel, whole or in bands', () => {
  const render = createRenderer(world), [x, z] = at(48.2, 16.36), W = 320, H = 180;
  const draw = (y0: number, y1: number) => {
    const pixels = new Uint32Array(W * (y1 - y0));
    render({ pos: [x, 700, z], yaw: 0.3, pitch: -0.3, roll: 0.2, distance: 18000, realistic: true }, [], W, H, y0, y1, pixels, new Float32Array(pixels.length));
    return pixels;
  };
  const whole = draw(0, H), joined = [...draw(0, 71), ...draw(71, H)];
  assert.ok(whole.every(p => p >>> 24 === 255));
  assert.ok(joined.filter((p, i) => p !== whole[i]).length < W * H * 0.01);
});
