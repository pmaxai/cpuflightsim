import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopilot } from '../src/autopilot';
import { createState, neutral, step, STEP, setAttitude } from '../src/flight';
import { local, onRunway, place } from '../src/airports';
import { FLEET } from '../src/aircraft';
import { approachFrom } from '../src/nav';
import { world, airport } from './austria';

// from 7 km out and a little beside the line, the autopilot lands and stops on the runway
for (const [code, plane] of [['LOAV', 0], ['LOWW', 2], ['LOWI', 3]] as const) {
  test(`autopilot lands the ${FLEET[plane].name} at ${code}`, () => {
    const a = world.airports[airport(code)], s = createState(world, 0, plane, airport(code));
    [s.x, s.z] = place(a, -7000, 200);
    const v = FLEET[plane].refSpeed * 1.2;
    Object.assign(s, { y: a.elevation + 500, airborne: true, thr: 0.5, assist: true, flown: 100 });
    s.vel = [Math.sin(a.heading) * v, 0, Math.cos(a.heading) * v];
    setAttitude(s, a.heading, 0.03, 0);
    s.autopilot = { mode: 'land', altitude: s.y, heading: a.heading, speed: v, climbAngle: 0 };
    for (let i = 0; i < 500 / STEP && !s.crashed && (s.autopilot || s.airborne); i++)
      step(s, autopilot(s, neutral(), a, STEP, world), world, STEP);
    assert.equal(s.crashed, false, s.msg);
    assert.equal(s.autopilot, null, `still flying at ${local(a, s.x, s.z).along.toFixed(0)} m`);
    assert.ok(onRunway(world.airports, s.x, s.z), 'stopped off the runway');
  });
}

test('the autopilot circles to gain height and gets the trainer over the Arlberg to Innsbruck', () => {
  const from = world.airports[airport('LOIH')], to = world.airports[airport('LOWI')], open = { ...world, boxes: [] };
  const s = createState(open, 0, 0, airport('LOIH')), yaw = Math.atan2(to.x - from.x, to.z - from.z);
  Object.assign(s, { y: from.elevation + 400, airborne: true, thr: 0.8, assist: true, flown: 100 });
  s.vel = [Math.sin(yaw) * 55, 0, Math.cos(yaw) * 55];
  setAttitude(s, yaw, 0.03, 0);
  s.autopilot = { mode: 'land', altitude: s.y, heading: yaw, speed: 55, climbAngle: 0 };
  let circled = false;
  for (let i = 0; i < 5400 / STEP && !s.crashed && (s.autopilot || s.airborne); i++) {
    step(s, autopilot(s, neutral(), to, STEP, open), open, STEP);
    circled ||= !!s.autopilot?.circle;
  }
  assert.ok(circled);
  assert.equal(s.crashed, false, s.msg);
  assert.equal(s.autopilot, null, 'did not arrive');
  assert.ok(onRunway(world.airports, s.x, s.z));
});

test('St. Johann is approached from the other end, clear of the hill', () => {
  const to = world.airports[airport('LOIJ')], in_ = approachFrom(to), from = world.airports[airport('LOXZ')], open = { ...world, boxes: [] };
  const s = createState(open, 0, 0, airport('LOXZ')), yaw = Math.atan2(to.x - from.x, to.z - from.z);
  assert.ok(Math.abs(local(to, in_.x, in_.z).along - to.length) < 1);
  Object.assign(s, { y: from.elevation + 400, airborne: true, thr: 0.8, assist: true, flown: 100 });
  s.vel = [Math.sin(yaw) * 55, 0, Math.cos(yaw) * 55];
  setAttitude(s, yaw, 0.03, 0);
  s.autopilot = { mode: 'land', altitude: s.y, heading: yaw, speed: 55, climbAngle: 0 };
  for (let i = 0; i < 6000 / STEP && !s.crashed && (s.autopilot || s.airborne); i++)
    step(s, autopilot(s, neutral(), to, STEP, open), open, STEP);
  assert.equal(s.crashed, false, s.msg);
  assert.equal(s.autopilot, null, 'did not arrive');
  assert.ok(onRunway(world.airports, s.x, s.z));
});
