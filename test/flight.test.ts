import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLEET, stallSpeed } from '../src/aircraft';
import { createState, neutral, setAttitude, stalled, step, STEP, type Controls, type State } from '../src/flight';
import { createWorld, type World } from '../src/world';

// Reference values: Cessna 172S handbook, maximum weight, sea level.
const KT = 0.5144;
const DEG = Math.PI / 180;

const world = createWorld();
const open: World = { ...world, boxes: [], heightAt: () => 0 }; // flat and empty
type Pilot = Partial<Controls> | ((s: State) => Partial<Controls>);
function fly(s: State, seconds: number, pilot: Pilot = {}, w = open) {
  for (let i = 0; i < Math.round(seconds / STEP); i++)
    step(s, { ...neutral(), ...(typeof pilot === 'function' ? pilot(s) : pilot) }, w, STEP);
}
const inAir = (speed: number, height = 500, pitch = 0) => {
  const s = createState(open);
  Object.assign(s, { y: height, z: 200, airborne: true, vel: [0, 0, speed], airspeed: speed });
  setAttitude(s, 0, pitch, 0);
  return s;
};
const near = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual.toFixed(2)}, expected ${expected.toFixed(2)} ± ${tolerance}`);
/** Holds a height with the elevator. */
const holdAltitude = (height: number) => (s: State) => ({ pitch: Math.max(-1, Math.min(1, (height - s.y) * 0.03 - s.vel[1] * 0.2)) });

test('stays parked without input, even in wind', () => {
  for (const wind of [0, 2]) {
    const s = createState(open, wind);
    fly(s, 5);
    assert.deepEqual([s.x, s.y, s.z], [0, 2, 0]);
  }
});

test('stall speeds: 53 kt clean, 48 kt with full flaps', () => {
  near(stallSpeed(FLEET[0], 0), 53 * KT, 0.5, 'clean');
  near(stallSpeed(FLEET[0], 3), 48 * KT, 0.5, 'full flaps');
});

test('takeoff ground roll is about 290 m and needs the elevator', () => {
  const t = createState(open);
  while (!t.airborne && t.z < 1000) fly(t, 0.1, { throttle: 1, pitch: t.airspeed > 28 ? 0.8 : 0 });
  near(t.z, 293, 90, 'ground roll');
  const hands = createState(open);
  fly(hands, 15, { throttle: 1 });
  assert.equal(hands.airborne, false);
});

test('climbs at about 730 ft/min at full throttle', () => {
  const s = inAir(38, 200, 8 * DEG);
  fly(s, 60, { throttle: 1 });
  const before = s.y;
  fly(s, 20);
  near((s.y - before) / 20, 3.7, 0.8, 'climb rate m/s');
  near(s.airspeed, 38, 5, 'climb speed');
});

test('cruises level at about 124 kt', () => {
  const s = inAir(55);
  s.thr = 1;
  s.trim = 1 * DEG;
  fly(s, 120, holdAltitude(500));
  near(s.airspeed, 124 * KT, 4, 'cruise speed');
  near(s.y, 500, 15, 'height held');
});

test('glides about 9 to 1 with the engine off', () => {
  const s = inAir(35, 1000);
  fly(s, 30);
  const { y, z } = s;
  fly(s, 40);
  near((s.z - z) / (y - s.y), 9, 2, 'glide ratio');
});

test('trim sets the speed', () => {
  const speeds = [3, 9].map(trim => {
    const s = inAir(40, 1500);
    s.trim = trim * DEG;
    fly(s, 90);
    return s.airspeed;
  });
  assert.ok(speeds[0] > speeds[1] + 8, speeds.join(' '));
});

test('flaps lower the gliding speed', () => {
  const clean = inAir(40, 1500), flapped = inAir(40, 1500);
  flapped.flaps = 3;
  fly(clean, 60);
  fly(flapped, 60);
  assert.ok(flapped.airspeed < clean.airspeed - 3);
});

test('holding full back pressure stalls, letting go recovers', () => {
  const s = inAir(40);
  let warned = false, slowest = 99;
  for (let i = 0; i < 100; i++) {
    fly(s, 0.1, { pitch: 1 });
    warned ||= stalled(s);
    slowest = Math.min(slowest, s.airspeed);
  }
  assert.ok(warned, 'stall warning');
  assert.ok(slowest < 32, `slowest ${slowest}`);
  fly(s, 8, { throttle: 1 });
  assert.equal(stalled(s), false);
  assert.ok(s.airspeed > stallSpeed(FLEET[0], 0));
  assert.equal(s.crashed, false);
});

test('banking right turns right without much sideslip', () => {
  const s = inAir(45);
  s.thr = 0.8;
  fly(s, 0.7, { roll: 1 });
  fly(s, 4, { roll: 0.0001 }); // holds the bank
  assert.ok(s.yaw > 0.4, `heading ${s.yaw}`);
  const slip = s.vel.reduce((sum, v, i) => sum + v * s.right[i], 0);
  assert.ok(Math.abs(slip) < 1.5, `sideslip ${slip} m/s without touching the rudder`);
});

test('a crosswind makes the aircraft drift downwind', () => {
  const s = inAir(45);
  s.wind = 2; // from 300 degrees: blows towards the east
  s.vel = [6.06, 0, 41.5]; // heading north through the moving air
  s.thr = 0.7;
  fly(s, 20, holdAltitude(500));
  assert.ok(s.x > 30, `drift ${s.x}`);
});

test('a flared approach lands, a dive crashes', () => {
  const s = inAir(33, 22, 0);
  s.z = -200;
  s.flaps = 2;
  s.thr = 0.2;
  const flare = (p: State) => ({ pitch: Math.max(-1, Math.min(1, ((p.y > 8 ? -2 : -0.5) - p.vel[1]) * 0.6)), throttle: p.y < 8 ? -1 : 0 });
  for (let i = 0; i < 400 && s.airborne; i++) fly(s, 0.1, flare);
  assert.equal(s.crashed, false, s.msg);
  assert.match(s.msg, /landing/);
  fly(s, 30, { brake: true });
  assert.ok(Math.hypot(s.vel[0], s.vel[2]) < 0.1, 'stops');

  const dive = inAir(50, 40, -30 * DEG);
  dive.vel = [0, -25, 43];
  fly(dive, 3);
  assert.equal(dive.crashed, true);
});

test('passing a ring counts it once', () => {
  const s = inAir(50);
  const r = open.rings[0];
  Object.assign(s, { x: r.x, y: r.y, z: r.z });
  fly(s, 0.1);
  assert.equal(s.passed.filter(Boolean).length, 1);
});

test('holding Right rolls all the way round, and the aircraft flies on', () => {
  const s = inAir(55, 800);
  s.thr = 1;
  let turned = 0, last = s.roll;
  for (let i = 0; i < 60; i++) {
    fly(s, 0.1, { roll: 1 });
    turned += Math.atan2(Math.sin(s.roll - last), Math.cos(s.roll - last));
    last = s.roll;
  }
  assert.ok(turned > 2 * Math.PI, `rolled ${turned / DEG} degrees`);
  fly(s, 5);
  assert.equal(s.crashed, false);
});

const aerobat = (speed: number, height = 800) => {
  const s = createState(open, 0, 1);
  Object.assign(s, { y: height, airborne: true, vel: [0, 0, speed], airspeed: speed, thr: 1 });
  setAttitude(s, 0, 0, 0);
  return s;
};

test('aerobatic plane: about 380 km/h level', () => {
  const s = aerobat(90);
  const gentle = (p: State) => ({ pitch: Math.max(-0.2, Math.min(0.2, (800 - p.y) * 0.003 - p.vel[1] * 0.03)) });
  s.trim = 3 * DEG; // trimmed for speed
  fly(s, 90, gentle);
  near(s.airspeed * 3.6, 380, 25, 'top speed km/h');
});

test('aerobatic plane: rolls 360 degrees in under 2 seconds', () => {
  const s = aerobat(80);
  let turned = 0, last = 0;
  for (let i = 0; i < 20; i++) {
    fly(s, 0.1, { roll: 1 });
    turned += Math.atan2(Math.sin(s.roll - last), Math.cos(s.roll - last));
    last = s.roll;
  }
  assert.ok(turned > 2 * Math.PI, `rolled ${turned / DEG}`);
});

test('aerobatic plane: holding Down flies a loop', () => {
  const s = aerobat(100);
  let inverted = false, done = false, top = 0;
  for (let i = 0; i < 150 && !done; i++) {
    fly(s, 0.1, { pitch: 1 });
    top = Math.max(top, s.y);
    inverted ||= s.up[1] < -0.9;
    done = inverted && s.up[1] > 0.9 && s.fwd[2] > 0.9;
  }
  assert.ok(done, `inverted ${inverted}, up ${s.up}, fwd ${s.fwd}`);
  assert.ok(top > 950 && !s.crashed);
});

test('aerobatic plane takes off quickly', () => {
  const s = createState(open, 0, 1);
  while (!s.airborne && s.z < 1000) fly(s, 0.1, { throttle: 1, pitch: s.airspeed > 34 ? 0.8 : 0 });
  assert.ok(s.z < 300, `ground roll ${s.z}`);
});

test('hills and water are solid', () => {
  for (const [heightAt, why] of [[(x: number) => 200 + x * 0.3, /hillside/], [() => -4, /water/]] as const) {
    const s = inAir(50, 0, -0.2);
    Object.assign(s, { x: 500, y: heightAt(500) + 3 });
    fly(s, 3, {}, { ...open, heightAt, onRunway: () => false });
    assert.equal(s.crashed, true);
    assert.match(s.msg, why);
  }
});

test('the airport is flat and there are hills further out', () => {
  for (let z = -100; z <= 2100; z += 100) assert.equal(world.heightAt(0, z), 0);
  let highest = 0;
  for (let x = -20000; x <= 20000; x += 500)
    for (let z = -20000; z <= 20000; z += 500) highest = Math.max(highest, world.heightAt(x, z));
  assert.ok(highest > 500, `highest ${highest}`);
});

test('letting go of Down after liftoff does not drop any plane back hard', () => {
  for (const plane of [0, 1, 2, 3])
    for (const hold of [0.5, 1, 2, 3])
      for (const from of [[28, 34, 40], [28, 34, 40], [80, 90, 100], [68, 75, 85]][plane]) {
        const s = createState(open, 0, plane);
        let pulled = 0;
        fly(s, 60, c => {
          const pitch = c.airspeed > from && pulled < hold ? 1 : 0;
          if (pitch) pulled += STEP;
          return { throttle: 1, pitch };
        });
        assert.equal(s.crashed, false, `plane ${plane}, held ${hold}s from ${from} m/s: ${s.msg}`);
      }
});

const jet = (plane: number, speed: number, height = 1500) => {
  const s = createState(open, 0, plane);
  Object.assign(s, { y: height, airborne: true, vel: [0, 0, speed], airspeed: speed, thr: 1, flaps: 0 });
  setAttitude(s, 0, 0, 0);
  return s;
};
const load = (s: State, seconds: number) => {
  const before = [...s.vel];
  fly(s, seconds, { pitch: 1 });
  const a = s.vel.map((v, i) => (v - before[i]) / seconds + (i === 1 ? 9.81 : 0));
  return Math.abs(a[0] * s.up[0] + a[1] * s.up[1] + a[2] * s.up[2]) / 9.81;
};

test('jets hold level flight hands off', () => {
  for (const [plane, speed] of [[2, 250], [3, 180]]) {
    const s = jet(plane, speed);
    fly(s, 30);
    near(s.y, 1500, 120, `plane ${plane} height`);
  }
});

test('fighter: about Mach 1.3 low down, over Mach 2 up high', () => {
  for (const [height, low, high] of [[300, 1.15, 1.45], [12000, 2.2, 2.8]]) {
    const s = jet(2, 280, height);
    s.afterburner = true;
    fly(s, 240);
    near(s.mach, (low + high) / 2, (high - low) / 2, `Mach at ${height} m`);
  }
  const dry = jet(2, 280, 300);
  fly(dry, 120);
  assert.ok(dry.mach < 1.15, `dry ${dry.mach}`);
});

test('thin air: the airliner cruises near Mach 0.8 at 10 km', () => {
  const s = jet(3, 230, 10000);
  fly(s, 240);
  near(s.mach, 0.8, 0.07, 'Mach');
});

test('the jets stop on the runway with the brakes', () => {
  for (const [plane, speed, within] of [[2, 85, 700], [3, 72, 700]]) {
    const s = createState(open, 0, plane);
    s.vel = [0, 0, speed];
    s.flaps = plane === 2 ? 1 : 3;
    const from = s.z;
    fly(s, 60, { brake: true });
    assert.ok(Math.hypot(s.vel[0], s.vel[2]) < 0.1 && s.z - from < within, `plane ${plane}: ${(s.z - from).toFixed(0)} m`);
  }
});

test('fly-by-wire limits the g: about 9 for the fighter, 2.2 for the airliner', () => {
  const f = jet(2, 280);
  fly(f, 0.8, { pitch: 1 });
  near(load(f, 0.3), 8.5, 1.5, 'fighter g');
  const a = jet(3, 160);
  fly(a, 2, { pitch: 1 });
  near(load(a, 0.5), 2, 0.6, 'airliner g');
});

test('airliner: bank stops near 40 degrees and cruise is about 830 km/h', () => {
  const s = jet(3, 180);
  fly(s, 8, { roll: 1 });
  near(s.roll / DEG, 40, 6, 'bank');
  const c = jet(3, 200);
  fly(c, 180);
  near(c.airspeed * 3.6, 830, 80, 'speed');
});

test('airliner takes off and can land again', () => {
  const t = createState(open, 0, 3);
  while (!t.airborne && t.z < 3000) fly(t, 0.1, { throttle: 1, pitch: t.airspeed > 70 ? 1 : 0 });
  assert.ok(t.airborne && t.z < 1600, `ground roll ${t.z}`);

  const s = jet(3, 75, 40);
  Object.assign(s, { z: -500, flaps: 3, thr: 0.4 });
  // hold speed with the throttle, sink rate with the stick
  for (let i = 0; i < 900 && s.airborne && !s.crashed; i++) {
    const want = s.y > 14 ? -3 : -1;
    fly(s, 0.1, { pitch: Math.max(-1, Math.min(1, (want - s.vel[1]) * 0.25)), throttle: s.y < 14 ? -1 : Math.max(-1, Math.min(1, (72 - s.airspeed) * 0.3)) });
  }
  assert.equal(s.crashed, false, s.msg);
  assert.match(s.msg, /landing/);
});

const assisted = (plane: number, speed: number, height = 800) => Object.assign(jet(plane, speed, height), { assist: true });

test('assist: both propeller planes hold height hands off, also in a turn', () => {
  for (const [plane, speed] of [[0, 52], [1, 85]]) {
    const s = assisted(plane, speed);
    fly(s, 30);
    near(s.y, 800, 30, `plane ${plane} level`);
    fly(s, plane ? 0.25 : 0.6, { roll: 1 }); // about 45 degrees
    fly(s, 15);
    near(s.y, 800, 90, `plane ${plane} after turning`);
  }
});

test('assist: a steep climb left alone does not stall', () => {
  const s = assisted(0, 55);
  fly(s, 2.5, { pitch: 1 });
  let stalls = 0;
  for (let i = 0; i < 600; i++) { fly(s, 0.1); if (stalled(s)) stalls++; }
  assert.equal(stalls, 0);
  assert.ok(s.airspeed > stallSpeed(FLEET[0], 0));
});

test('assist: takeoff and loop still work', () => {
  for (const plane of [0, 1]) {
    const t = Object.assign(createState(open, 0, plane), { assist: true });
    fly(t, 40, c => ({ throttle: 1, pitch: !c.airborne ? (c.airspeed > 30 ? 1 : 0) : c.y < 60 ? 0.4 : 0 }));
    assert.ok(!t.crashed && t.y > 50, `plane ${plane} height ${t.y} ${t.msg}`);
  }
  const s = assisted(1, 100);
  let inverted = false;
  for (let i = 0; i < 150; i++) { fly(s, 0.1, { pitch: 1 }); inverted ||= s.up[1] < -0.9; }
  assert.ok(inverted && !s.crashed);
});

test('the takeoff run can be kept straight at speed', () => {
  const s = createState(open, 0, 3);
  fly(s, 15, { throttle: 1 });
  const before = s.yaw;
  fly(s, 0.3, { rudder: 1 });
  assert.ok(Math.abs(s.yaw - before) < 2 * DEG, `${(s.yaw - before) / DEG} degrees from a tap`);
});

test('hands off after liftoff, assisted planes climb away', () => {
  const rotate = [30, 34, 90, 72];
  for (const plane of [0, 1, 2, 3]) {
    const s = Object.assign(createState(open, 0, plane), { assist: true });
    let off = 0;
    fly(s, 60, c => {
      if (c.airborne) off += STEP;
      return { throttle: 1, pitch: !c.airborne && c.airspeed > rotate[plane] ? 1 : 0 };
    });
    assert.ok(!s.crashed && s.y > 80, `plane ${plane}: ${s.y.toFixed(0)} m after ${off.toFixed(0)} s ${s.msg}`);
  }
});

test('gusts shake a light aircraft but it keeps flying with hands off', () => {
  const world = createWorld(), s = createState(world, 3, 0);
  Object.assign(s, { y: 800, airborne: true, assist: true, thr: 0.65 });
  s.vel = [0, 0, 55];
  let most = 0;
  for (let i = 0; i < 90 / STEP; i++) {
    step(s, neutral(), world, STEP);
    most = Math.max(most, Math.abs(s.roll));
  }
  assert.ok(!s.crashed && s.y > 500, `${s.y.toFixed(0)} ${s.msg}`);
  assert.ok(most > 0.02 && most < 0.5, `bank up to ${most.toFixed(2)}`);
});
