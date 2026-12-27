import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carFaces, onLap, timed } from '../src/cars';
import { world } from './austria';

test('cars go round the circuit, slower in the corners, at the height of the asphalt', () => {
  const lap = timed(world.track!.lap!);
  assert.ok(lap.total > 55 && lap.total < 110, `a lap takes ${lap.total.toFixed(0)} s`);
  let slowest = 1e9, fastest = 0;
  for (let t = 0; t < lap.total; t += 0.5) {
    const a = onLap(lap, t).pos, b = onLap(lap, t + 0.1).pos, v = Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.1;
    slowest = Math.min(slowest, v);
    fastest = Math.max(fastest, v);
    const under = a[1] - world.heightAt(a[0], a[2]);
    assert.ok(under > -0.3 && under < 8, `${under.toFixed(1)} m above the land at ${t} s`);
  }
  assert.ok(slowest < 40 && fastest > 70, `${slowest.toFixed(0)} to ${fastest.toFixed(0)} m/s`);
  const [x, , z] = world.track!.lap![0];
  assert.ok(carFaces(world, 0, x, z).length > 100);
  assert.equal(carFaces(world, 0, x + 20000, z).length, 0);
});
