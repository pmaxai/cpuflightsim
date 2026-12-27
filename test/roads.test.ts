import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roadFaces, trafficOnRoutes } from '../src/roads';
import { world } from './austria';

const roads = world.roads!;

test('roads and railways lie on the land', () => {
  assert.ok(roads.filter(r => r.kind === 0).length >= 15 && roads.filter(r => r.kind === 1).length >= 8);
  let points = 0, sunk = 0, steep = 0;
  for (const r of roads)
    for (let n = 0; n < r.p.length; n += 3) {
      const [x, y, z] = r.p.slice(n, n + 3);
      points++;
      if (y < world.heightAt(x, z) - 1) sunk++;
      if (n && Math.abs(y - r.p[n - 2]) > 0.15 * Math.hypot(x - r.p[n - 3], z - r.p[n - 1])) steep++;
    }
  assert.equal(sunk, 0);
  assert.ok(steep < points * 0.01, `${steep} of ${points} stretches are too steep`);
});

test('nothing grows on a road, and traffic moves along it', () => {
  const r = roads[0], n = 100 * 3, [x, y, z] = r.p.slice(n, n + 3);
  assert.equal(world.cover(x, z), null);
  assert.ok(roadFaces([r]).length > 0);
  const now = trafficOnRoutes(roads, 10, x, y + 100, z), later = trafficOnRoutes(roads, 11, x, y + 100, z);
  assert.ok(now.length > 0);
  assert.notDeepEqual(now[0].p, later[0].p);
  assert.equal(trafficOnRoutes(roads, 10, x, y + 20000, z).length, 0);
});
