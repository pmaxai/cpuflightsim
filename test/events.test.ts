import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLEET } from '../src/aircraft';
import { arm, createRadio, listen, stepTroubles } from '../src/events';
import { createState, neutral, step, STEP, type Controls, type State } from '../src/flight';
import { airport, world } from './austria';

const run = (s: State, seconds: number, pilot: (s: State) => Partial<Controls>, each = () => {}) => {
  for (let i = 0; i < seconds / STEP && !s.crashed; i++) {
    step(s, { ...neutral(), ...pilot(s) }, world, STEP);
    stepTroubles(s, world, STEP);
    each();
  }
};
const plane = (name: string) => FLEET.findIndex(a => a.name.startsWith(name));
const takeOff = (s: State) => ({ throttle: 1, pitch: !s.airborne && s.airspeed > 30 ? 1 : 0 });

test('nothing goes wrong unless it was asked for', () => {
  const s = Object.assign(createState(world, 0, 0, airport('LOWW')), { assist: true });
  arm(s, 0, 0);
  run(s, 90, takeOff);
  assert.ok(s.airborne && s.power === 1 && s.fuel === undefined);
});

test('an engine fails in flight: all of one, a part of several', () => {
  const s = Object.assign(createState(world, 0, 0, airport('LOWW')), { assist: true });
  arm(s, 1, 0);
  run(s, 150, takeOff);
  assert.equal(s.power, 0, s.msg);
  const twin = createState(world, 0, plane('Airliner'), airport('LOWW'));
  arm(twin, 1, 0);
  Object.assign(twin, { airborne: true, y: 1500, failIn: 0.001 });
  stepTroubles(twin, world, STEP);
  assert.equal(twin.power, 0.5);
});

test('the fuel runs out, and an airfield fills the tank again', () => {
  const s = createState(world, 0, 0, airport('LOWW'));
  arm(s, 2, 0);
  Object.assign(s, { fuel: 0.001, thr: 1, airborne: true });
  stepTroubles(s, world, 1);
  assert.equal(s.fuel, 0);
  Object.assign(s, { thr: 0, airborne: false });
  for (let i = 0; i < 15; i++) stepTroubles(s, world, 1);
  assert.equal(s.fuel, 1);
  assert.equal(s.msg, 'Refuelled');
});

test('a helicopter without engine can be set down', () => {
  const heli = plane('Rescue');
  const s = Object.assign(createState(world, 0, heli, airport('LOWW')), { assist: true });
  run(s, 20, () => ({ throttle: 1 }));
  s.power = 0;
  run(s, 60, s => ({ throttle: s.airborne && s.power === 0 && s.y - world.heightAt(s.x, s.z) < 30 ? 1 : 0 }));
  assert.ok(!s.crashed && !s.airborne, s.msg);
});

test('the tower clears for take-off and welcomes back', () => {
  const s = Object.assign(createState(world, 0, 0, airport('LOWG')), { assist: true }), radio = createRadio(), heard = new Set<string>();
  run(s, 100, takeOff, () => { listen(radio, s, world, STEP); heard.add(radio.text); });
  const said = [...heard].join(' | ');
  assert.match(said, /Graz Tower: runway \d\d, wind calm, cleared for take-off/);
  assert.match(said, /airborne/);
});
