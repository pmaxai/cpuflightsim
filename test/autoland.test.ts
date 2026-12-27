import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopilot } from '../src/autopilot';
import { createState, neutral, step, STEP, setAttitude } from '../src/flight';
import { local, onRunway, place } from '../src/airports';
import { FLEET } from '../src/aircraft';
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
