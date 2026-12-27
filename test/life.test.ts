import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lifeFaces } from '../src/life';
import { makeSky } from '../src/weather';
import { world } from './austria';

const day = makeSky({ time: 0, weather: 0, season: 0 }), night = makeSky({ time: 2, weather: 0, season: 0 });
const near = (lat: number, lon: number): [number, number] => [(lon - 13.35) * 111320 * Math.cos((47.6 * Math.PI) / 180), (lat - 47.6) * 111200];

test('balloons are up on fine days only, and only near by', () => {
  const [x, z] = near(47.238, 15.82);
  assert.ok(lifeFaces(world, 0, day, x, z).length > 100);
  assert.equal(lifeFaces(world, 0, night, x, z).length, 0);
  // a cable car is there at any hour
  assert.ok(lifeFaces(world, 0, night, ...near(47.437, 12.381)).length > 50);
  assert.equal(lifeFaces(world, 0, day, 0, 0).length, 0);
});

test('boats move on the lakes', () => {
  const [x, z] = near(47.87, 13.54);
  const now = lifeFaces(world, 0, day, x, z), later = lifeFaces(world, 5, day, x, z);
  assert.ok(now.length >= 3, 'no boat on the Attersee');
  assert.notDeepEqual(now[0].p, later[0].p);
});
