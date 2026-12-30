import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIDE } from '../src/osm';
import { createRenderer } from '../src/raster';
import { packRoutes, roadCell, roadFaces, trafficOnRoutes, unpackRoutes } from '../src/roads';
import { at, world } from './austria';

// the files made from OpenStreetMap (npm run osm) are not kept in the repository
const skip = !existsSync('data/austria-osm') && 'data/austria-osm has not been made';
/** Brings in the lines and buildings around a spot. */
const load = (lat: number, lon: number) => {
  const [x, z] = at(lat, lon), ti = Math.floor(x / SIDE), tj = Math.floor(z / SIDE);
  world.detail(ti, tj, new Uint8Array(gunzipSync(readFileSync(`data/austria-osm/${ti}_${tj}.bin`))));
  return world.details!.get(`${ti},${tj}`)!;
};

test('roads, railways and rivers lie on the land', { skip }, () => {
  const { routes } = load(48.2, 16.37); // Vienna
  for (const kind of [0, 1, 2, 4]) assert.ok(routes.some(r => r.kind === kind), `kind ${kind}`);
  let points = 0, sunk = 0;
  for (const r of routes)
    for (let n = 0; n < r.p.length; n += 3) {
      const [x, y, z] = r.p.slice(n, n + 3);
      points++;
      if (y < world.heightAt(x, z) - 0.2) sunk++;
    }
  assert.ok(points > 5000);
  assert.ok(sunk < points * 0.001, `${sunk} of ${points} points are under the ground`);
});

test('nothing grows on a road, and traffic moves along it', { skip }, () => {
  const detail = load(48.2, 16.37);
  const r = detail.routes.find(r => r.kind === 0 && r.p.length > 45)!, [x, y, z] = r.p.slice(15, 18);
  assert.ok(detail.busy.has(roadCell(Math.floor(x / 40), Math.floor(z / 40))));
  assert.equal(world.cover(x, z), null);
  assert.ok(roadFaces([r]).length > 0);
  const now = trafficOnRoutes(world.roads, 10, x, y + 100, z), later = trafficOnRoutes(world.roads, 11, x, y + 100, z);
  assert.ok(now.length > 0);
  assert.notDeepEqual(now[0].p, later[0].p);
  assert.equal(trafficOnRoutes(world.roads, 10, x, y + 20000, z).length, 0);
  assert.equal(trafficOnRoutes(detail.routes.filter(r => r.kind === 4), 10, x, y + 100, z).length, 0, 'nothing drives on rivers');
});

test('the buildings are where the towns are', { skip }, () => {
  const { buildings, start } = load(48.2, 16.37);
  assert.ok(start[256] > 100000, `${start[256]} buildings around Vienna`);
  assert.equal(buildings.byteLength, start[256] * 8);
});

test('the packed form of the routes gives them back', () => {
  const some = unpackRoutes(world.mapRoads ? packRoutes(world.mapRoads.slice(0, 40)) : []);
  assert.deepEqual(some, world.mapRoads?.slice(0, 40) ?? []);
});

test('buildings and roads are in the picture, not only in the data', { skip }, () => {
  const [x, z] = at(48.2, 16.37), W = 480, H = 270;
  const detail = load(48.2, 16.37), key = `${Math.floor(x / SIDE)},${Math.floor(z / SIDE)}`;
  const view = { pos: [x, world.heightAt(x, z) + 120, z] as [number, number, number], yaw: 0, pitch: -0.3, roll: 0, distance: 3000 };
  const picture = (part: typeof detail) => {
    world.details!.set(key, part);
    const pixels = new Uint32Array(W * H);
    createRenderer(world)(view, [], W, H, 0, H, pixels, new Float32Array(W * H));
    return pixels;
  };
  const none = { ...detail, routes: [], squares: new Map(), start: new Uint32Array(detail.start.length) };
  const bare = picture(none);
  const changed = (other: Uint32Array) => other.filter((p, i) => p !== bare[i]).length;
  const houses = changed(picture({ ...none, start: detail.start }));
  const roads = changed(picture({ ...none, squares: detail.squares }));
  assert.ok(houses > W * H * 0.05, `buildings changed ${houses} pixels`);
  assert.ok(roads > W * H * 0.01, `roads changed ${roads} pixels`);
});
