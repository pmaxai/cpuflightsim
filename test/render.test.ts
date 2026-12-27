import { FLEET } from '../src/aircraft';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChase, createFlyby, eyeCamera, VIEWS } from '../src/camera';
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
      const view = { ...(mode === 'chase' ? createChase().camera(s, world, 0.016) : mode === 'flyby' ? createFlyby()(s, world) : eyeCamera(s)), distance: 9000 };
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
  const c = createChase().camera(s, world, 0.016);
  assert.ok(c.pos[2] < s.z - 10 && c.pos[1] > 1);
});

test('the chase camera moves smoothly through a loop', () => {
  const s = createState(world, 0, 1), chase = createChase();
  Object.assign(s, { y: 900, airborne: true });
  let last: number[] | null = null, biggest = 0;
  for (let i = 0; i <= 360; i++) {
    const a = (i / 180) * Math.PI;
    s.fwd = [0, Math.sin(a), Math.cos(a)];
    s.up = [0, Math.cos(a), -Math.sin(a)];
    const c = chase.camera(s, world, 1 / 60);
    const view = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)];
    if (last) biggest = Math.max(biggest, Math.hypot(...view.map((v, n) => v - last![n])));
    last = view;
  }
  assert.ok(biggest < 0.1, `view jumped by ${biggest}`);
});

test('every aircraft model is well formed, gear up or down', () => {
  for (let plane = 0; plane < FLEET.length; plane++)
    for (const gear of [0, 1]) {
      const s = createState(world, 0, plane);
      Object.assign(s, { gear, afterburner: true, thr: 1, aileron: 1, elevator: -1, rudder: 1 });
      const faces = planeFaces(s, 1.3);
      assert.ok(faces.length > 80 && faces.length < 1600, `plane ${plane}: ${faces.length} faces`);
      assert.ok(faces.every(f => f.p.length >= 3 && f.p.length <= 14 && f.p.every(p => p.every(Number.isFinite))));
      if (gear) assert.ok(Math.min(...faces.flatMap(f => f.p.map(p => p[1]))) > -0.35, `plane ${plane} wheels below ground`);
    }
});

test('an aircraft has smooth, shaded skin and leaves no pixel see-through', () => {
  const s = createState(world, 0, 0, 0);
  const pos: [number, number, number] = [s.x + 9, s.y + 3, s.z - 9];
  const craft = planeFaces(s, 0.4, pos);
  assert.ok(craft.some(f => f.v && f.v.length === f.p.length && new Set(f.v).size > 1), 'curved faces carry a colour at each corner');
  const W = 320, H = 180, pixels = new Uint32Array(W * H), depth = new Float32Array(W * H);
  const view = { pos, yaw: -Math.PI / 4, pitch: -0.2, roll: 0, distance: 8000, realistic: true };
  createRenderer(world)(view, craft, W, H, 0, H, pixels, depth);
  assert.equal(pixels.filter(p => p >>> 24 !== 0xff).length, 0);
});

test('an afterburner gives light from the nozzles, and casts no shadow', () => {
  const s = createState(world, 0, 2, 0);
  Object.assign(s, { y: 500, airborne: true, thr: 1, afterburner: false });
  const pos: [number, number, number] = [s.x + 9, s.y + 3, s.z - 14];
  const view = { pos, yaw: -0.57, pitch: -0.17, roll: 0, distance: 8000 };
  const brightness = () => {
    const faces = planeFaces(s, 0.4, pos), pixels = new Uint32Array(W * H);
    render(view, faces, W, H, 0, H, pixels, new Float32Array(W * H));
    assert.equal(pixels.filter(p => p >>> 24 !== 0xff).length, 0);
    return pixels.reduce((sum, p) => sum + (p & 255), 0);
  };
  const dry = brightness();
  s.afterburner = true;
  assert.ok(planeFaces(s, 0.4, pos).some(f => f.flare));
  assert.ok(!planeFaces(s, 0.4).some(f => f.flare), 'no flame without a viewer');
  assert.ok(brightness() > dry);
});
