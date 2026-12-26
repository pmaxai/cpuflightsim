import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBand } from '../src/bench/raster';
import { createScene } from '../src/bench/scene';

test('bands rendered separately match the whole picture', () => {
  const scene = createScene(), W = 320, H = 180;
  const view = { x: 3000, y: 600, z: 2000, yaw: 0.4, pitch: -0.2, roll: 0.8, distance: 4000 };
  const draw = (y0: number, y1: number) => {
    const pixels = new Uint32Array(W * (y1 - y0));
    renderBand(scene, view, W, H, y0, y1, pixels, new Float32Array(pixels.length));
    return pixels;
  };
  const whole = draw(0, H), top = draw(0, 71), bottom = draw(71, H);
  const joined = [...top, ...bottom];
  const differing = joined.filter((p, i) => p !== whole[i]).length;
  assert.ok(differing < W * H * 0.001, `${differing} pixels differ`);
  assert.ok(new Set(whole).size > 50, 'draws terrain');
});
