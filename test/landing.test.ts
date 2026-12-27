import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local, place } from '../src/airports';
import { createState, neutral, step, STEP } from '../src/flight';
import { approach, approachSpeed, guideFaces, rate, reversed } from '../src/landing';
import { airport, world } from './austria';

const a = world.airports[airport('LOWW')];
const touch = (along: number, across: number, over: Partial<{ sink: number; speed: number; yaw: number; crashed: boolean }> = {}) => {
  const [x, z] = place(a, along, across);
  return { x, z, yaw: a.heading, sink: 0.5, speed: approachSpeed(3) * 0.92, crashed: false, ...over };
};

test('a gentle landing on the mark scores full, a sloppy one does not', () => {
  assert.equal(rate(touch(320, 0), 3, world.airports)!.score, 100);
  assert.ok(rate(touch(900, 12, { sink: 2.5 }), 3, world.airports)!.score < 40);
  assert.equal(rate(touch(320, 0, { crashed: true }), 3, world.airports)!.score, 0);
  assert.equal(rate(touch(320, 500), 3, world.airports), null, 'in the grass');
});

test('the runway may be landed on from either end', () => {
  const r = rate(touch(a.length - 320, 0, { yaw: a.heading + Math.PI }), 3, world.airports)!;
  assert.equal(r.score, 100);
  const back = reversed(a);
  assert.ok(Math.abs(local(back, a.x, a.z).along - a.length) < 1);
});

test('hoops appear on an approach from either end, and nowhere else', () => {
  const s = createState(world, 0, 0, airport('LOWW'));
  assert.equal(guideFaces(s, world.airports).length, 0, 'not on the ground');
  for (const end of [a, reversed(a)]) {
    const [x, z] = place(end, -3000, 30);
    Object.assign(s, { x, z, y: a.elevation + 180, yaw: end.heading, airborne: true });
    assert.ok(approach(s, a) && Math.abs(Math.cos(approach(s, a)!.heading - end.heading) - 1) < 0.01);
    assert.ok(guideFaces(s, world.airports).length >= 20);
    s.yaw += Math.PI / 2;
    assert.equal(approach(s, a), null, 'crossing');
  }
});

test('flying the hoops down leads to a rated landing', () => {
  const s = Object.assign(createState(world, 0, 0, airport('LOWW')), { assist: true, airborne: true, flaps: 3, thr: 0.35 });
  const [x, z] = place(a, -2000, 0);
  Object.assign(s, { x, z, y: a.elevation + 2 + 2320 * Math.tan(3 * Math.PI / 180) });
  s.vel = [s.fwd[0] * 33, -1.7, s.fwd[2] * 33];
  s.flown = 100;
  for (let i = 0; i < 90 / STEP && s.airborne; i++) {
    const along = local(a, s.x, s.z).along, wanted = a.elevation + 2 + Math.max(0, 320 - along) * Math.tan(3 * Math.PI / 180);
    const climb = (wanted - s.y) * 0.3 - (s.y - a.elevation - 2 < 6 ? 0.4 : 1.7);
    step(s, { ...neutral(), pitch: Math.max(-0.5, Math.min(0.6, (climb - s.vel[1]) * 0.25)), throttle: (31 - s.airspeed) * 0.3 }, world, STEP);
  }
  assert.ok(s.touch, s.msg);
  const r = rate(s.touch!, 0, world.airports)!;
  assert.ok(r && r.score > 40, `${s.msg} ${JSON.stringify(r)}`);
});
