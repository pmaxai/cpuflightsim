import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cycleAutopilot } from '../src/autopilot';
import { createState } from '../src/flight';
import { held, SLOW } from '../src/warp';
import { world } from './austria';

test('time-lapse only with the autopilot, and not close to where it is going', () => {
  const s = createState(world), to = world.airports[1];
  assert.ok(held(s, to), 'on the ground');
  s.airborne = true;
  assert.ok(held(s, to), 'by hand');
  cycleAutopilot(s);
  s.x = to.x + SLOW * 2;
  s.z = to.z;
  assert.equal(held(s, to), undefined);
  s.x = to.x + SLOW / 2;
  assert.equal(held(s, to), undefined, 'holding a heading past it');
  cycleAutopilot(s); // to nav
  assert.match(held(s, to)!, /ends near/);
});
