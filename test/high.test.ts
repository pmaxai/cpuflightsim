import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bendAt, createRenderer, EARTH } from '../src/raster';
import { FINE } from '../src/weather';
import { at, world } from './austria';

test('the curve is as in nature low down, and only stronger high up', () => {
  assert.equal(bendAt(0, 12000), 0);
  assert.equal(bendAt(7, 500), 1 / (2 * EARTH));
  assert.equal(bendAt(1, 16000), 1 / (2 * EARTH));
  assert.equal(bendAt(7, 16000), 7 / (2 * EARTH));
});

test('from high up the land is seen far off, under a curved horizon below the level of the eye', () => {
  const W = 320, H = 160, pixels = new Uint32Array(W * H), depth = new Float32Array(W * H);
  const [x, z] = at(47.2, 14.75);
  for (const realistic of [true, false]) {
    createRenderer(world)({ pos: [x, 14000, z], yaw: 0, pitch: 0, roll: 0, distance: 250000, realistic, sky: FINE, curve: 7 }, [], W, H, 0, H, pixels, depth);
    const horizon = (col: number) => { let y = 0; while (y < H && depth[y * W + col] === 0) y++; return y; };
    const left = horizon(2), middle = horizon(W / 2), right = horizon(W - 3);
    assert.ok(middle > H / 2 + 20 && middle < H, `below eye level: ${middle}`);
    assert.ok(left > middle + 3 && right > middle + 3, `curved: ${left} ${middle} ${right}`);
    let far = 0;
    for (const w of depth) if (w > 0 && 1 / w > 100000) far++;
    assert.ok(far > W, 'land beyond 100 km is drawn');
  }
});
