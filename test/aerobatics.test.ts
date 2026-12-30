import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createArena, createJudge } from '../src/aerobatics';
import { FLEET } from '../src/aircraft';
import { createState, neutral, setAttitude, step, STEP, type Controls, type State } from '../src/flight';
import { airport, world } from './austria';

const ground = () => world.heightAt(...createArena().centre(world)!);
/** In level flight over the ring, `above` metres over the ground, eastwards. */
function over(plane: number, above: number, speed = 220): State {
  const s = Object.assign(createState(world, 0, plane, airport('LOXZ')), { airborne: true, assist: true, thr: 1, flaps: 0, gear: 0, flown: 100 });
  const [x, z] = createArena().centre(world)!;
  [s.x, s.y, s.z] = [x, ground() + above, z];
  setAttitude(s, Math.PI / 2, 0, 0);
  s.vel = [speed, 0, 0];
  s.airspeed = speed;
  return s;
}
/** Flies with the stick as told until the judge names something, or for `seconds`. */
function fly(s: State, stick: (s: State, t: number) => Partial<Controls>, seconds: number): string[] {
  const judge = createJudge(), names: string[] = [];
  for (let t = 0; t < seconds && !s.crashed; t += STEP) {
    step(s, { ...neutral(), ...stick(s, t) }, world, STEP);
    for (const f of judge(s, s.y - ground(), STEP)) names.push(f.name);
  }
  return names;
}

for (const plane of [2, 7]) {
  const name = FLEET[plane].name;
  test(`${name}: straight and level flight is no figure`, () => {
    assert.deepEqual(fly(over(plane, 900), () => ({}), 8), []);
  });
  test(`${name}: rolls are counted one by one`, () => {
    const names = fly(over(plane, 900), (_, t) => ({ roll: t < 2.2 ? 1 : 0 }), 4);
    assert.ok(names.length >= 1 && names.every(n => n === 'Roll'), names.join());
  });
  test(`${name}: pulling all the way round is a loop`, () => {
    let round = 0, was = 0;
    const names = fly(over(plane, 700, 260), s => {
      const now = Math.atan2(s.fwd[1], s.up[1]);
      round += Math.atan2(Math.sin(now - was), Math.cos(now - was));
      was = now;
      return { pitch: round < 6.25 ? 0.7 : 0 };
    }, 40);
    assert.ok(names.includes('Loop') && !names.includes('Split-S'), names.join());
  });
  test(`${name}: half a loop up and a half roll is an Immelmann`, () => {
    let phase = 0;
    const names = fly(over(plane, 700, 260), s => {
      if (phase === 0 && s.up[1] < -0.95 && Math.abs(s.fwd[1]) < 0.15) phase = 1;
      if (phase === 1 && s.up[1] > 0.9) phase = 2;
      return phase === 0 ? { pitch: 0.7 } : phase === 1 ? { roll: s.up[1] > 0.5 ? 0.25 : 1 } : {};
    }, 25);
    // the crude pilot here may roll on a turn too many
    assert.ok(names.includes('Immelmann') && names.every(n => n === 'Immelmann' || n === 'Roll'), names.join());
  });
  test(`${name}: a half roll and pulling through is a Split-S`, () => {
    let phase = 0;
    const names = fly(over(plane, 1900, 180), s => {
      if (phase === 0 && s.up[1] < -0.98) phase = 1;
      if (phase === 1 && s.up[1] > 0.9 && Math.abs(s.fwd[1]) < 0.15) phase = 2;
      return phase === 0 ? { roll: s.up[1] < -0.7 ? 0.25 : 1 } : phase === 1 ? { pitch: 0.8, throttle: -1 } : {};
    }, 25);
    assert.deepEqual(names, ['Split-S']);
  });
}

test('the arena: figures score, repeats pay less, leaving counts the run and a crash loses it', () => {
  const arena = createArena(), s = over(7, 900);
  const run = (state: State, seconds: number, roll = 0) => {
    for (let t = 0; t < seconds; t += STEP) {
      step(state, { ...neutral(), roll }, world, STEP);
      arena.update(state, world, STEP);
    }
  };
  run(s, 3.5, 1);
  run(s, 1);
  const rolls = arena.figures.filter(f => f.name === 'Roll');
  assert.ok(arena.inside && rolls.length >= 2 && rolls[0].points < rolls[rolls.length - 1].points, JSON.stringify(arena.figures));
  assert.ok(arena.smokeFaces([s.x + 200, s.y, s.z + 200]).length > 10, 'smoke behind it');
  s.x += 9000; // far from the ring
  run(s, 14);
  assert.equal(arena.score, 0);
  assert.ok(/Run counted: \d+ points/.test(s.msg), s.msg);
  assert.ok(arena.bestRun!.length > 30, 'kept for watching');

  const again = over(7, 900);
  run(again, 3, 1);
  assert.ok(arena.score > 0);
  again.crashed = true;
  arena.update(again, world, STEP);
  assert.equal(arena.score, 0);
  assert.ok(/lost/.test(again.msg), again.msg);
});
