import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LABELS, labelsInView, project } from '../src/labels';
import { at, world } from './austria';

test('a point straight ahead is in the middle of the picture', () => {
  const eye = { pos: [0, 100, 0] as [number, number, number], yaw: Math.PI / 2, pitch: 0, roll: 0.4 };
  const p = project(eye, 1000, 600, 5000, 100, 0)!;
  assert.ok(Math.abs(p[0] - 500) < 1e-6 && Math.abs(p[1] - 300) < 1e-6);
  assert.equal(project(eye, 1000, 600, -5000, 100, 0), null);
});

test('the cathedral is named when flying towards it, not when a hill is in the way', () => {
  const dom = LABELS.find(l => l.name === 'Stephansdom')!;
  const eye = (x: number, y: number, z: number) => ({ pos: [x, y, z] as [number, number, number], yaw: Math.atan2(dom.x - x, dom.z - z), pitch: 0, roll: 0 });
  const [x, z] = at(48.18, 16.37);
  assert.ok(labelsInView(world, eye(x, 500, z), 1280, 720, 18000).some(l => l.text.startsWith('Stephansdom')));
  // from behind the Kahlenberg, low down
  const [bx, bz] = at(48.295, 16.30);
  assert.ok(!labelsInView(world, eye(bx, 230, bz), 1280, 720, 18000).some(l => l.text.startsWith('Stephansdom')));
});

test('every name is on the map and appears once', () => {
  assert.equal(new Set(LABELS.map(l => l.name)).size, LABELS.length);
  for (const l of LABELS) assert.ok(world.heightAt(l.x, l.z) > 0, l.name);
});
