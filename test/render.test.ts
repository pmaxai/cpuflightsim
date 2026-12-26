import { test } from 'node:test';
import assert from 'node:assert/strict';
import { camera, VIEWS } from '../src/camera';
import { createState, setAttitude } from '../src/flight';
import { planeFaces } from '../src/plane';
import { createRenderer } from '../src/raster';
import { ringFaces } from '../src/scenery';
import { createWorld } from '../src/world';

const world = createWorld();
const render = createRenderer(world);
const W = 320, H = 180;

test('every view and attitude renders, and bands join up', () => {
  for (const [pitch, roll] of [[0, 0], [0.3, 3.1], [-1.4, -1.6]]) {
    const s = createState(world);
    s.y = 200;
    setAttitude(s, 1, pitch, roll);
    s.plane = roll === 0 ? 2 : 3;
    for (const mode of VIEWS) {
      const view = { ...camera(mode, s), distance: 9000 };
      const moving = [...ringFaces(world, s), ...planeFaces(s)];
      const draw = (y0: number, y1: number) => {
        const pixels = new Uint32Array(W * (y1 - y0));
        render(view, moving, W, H, y0, y1, pixels, new Float32Array(pixels.length));
        return pixels;
      };
      const whole = draw(0, H), joined = [...draw(0, 71), ...draw(71, H)];
      const differing = joined.filter((p, i) => p !== whole[i]).length;
      assert.ok(differing < W * H * 0.005, `${mode} ${pitch}/${roll}: ${differing} pixels differ`);
      assert.ok(whole.every(p => p >>> 24 === 255), 'every pixel is painted');
    }
  }
});

test('the chase camera sits behind the aircraft and stays above ground', () => {
  const s = createState(world);
  const c = camera('chase', s);
  assert.ok(c.pos[2] < s.z - 15 && c.pos[1] > 1);
});
