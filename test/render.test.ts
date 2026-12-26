import { test } from 'node:test';
import assert from 'node:assert/strict';
import { camera, VIEWS } from '../src/camera';
import { drawCockpit } from '../src/cockpit';
import { createState, setAttitude } from '../src/flight';
import { planeFaces } from '../src/plane';
import { render } from '../src/render';
import { createWorld } from '../src/world';

test('every view draws with finite coordinates, at any attitude', () => {
  const world = createWorld();
  let calls = 0;
  const check = (...a: unknown[]) => { calls++; for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v)); };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? check,
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  for (const [pitch, roll] of [[0, 0], [0.3, 3.1], [-1.4, -1.6]]) {
    const s = createState(world);
    s.y = 200;
    setAttitude(s, 1, pitch, roll);
    for (const view of VIEWS) {
      render(g, 1280, 727, world, s, camera(view, s), view === 'chase');
      drawCockpit(g, 1280, 727, s);
    }
    assert.ok(planeFaces(s).every(f => f.p.every(p => p.every(Number.isFinite))));
  }
  assert.ok(calls > 100);
});

test('the chase camera sits behind the aircraft and stays above ground', () => {
  const s = createState(createWorld());
  const c = camera('chase', s);
  assert.ok(c.pos[2] < s.z - 15 && c.pos[1] > 1);
});
