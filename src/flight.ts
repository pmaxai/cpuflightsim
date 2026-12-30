import { lift } from './air';
import { stepHeli, type HeliMemory } from './heli';
import { place, runwayHeight } from './airports';
import type { Autopilot } from './autopilot';
import { airDensity, dragCoefficient, engineThrust, FLEET, G, liftCoefficient, reheat, RHO, speedOfSound, stallAlpha, stallSpeed, waveDrag } from './aircraft';
import type { Vec3, World } from './world';

export const GEAR_HEIGHT = 2;
export const STEP = 1 / 120; // fixed physics step, s

/** Where the wind blows from (degrees) and how fast (m/s). */
export const WINDS: { name: string; from: number; speed: number; gust?: boolean }[] = [
  { name: 'calm', from: 0, speed: 0 },
  { name: 'light', from: 330, speed: 3 },
  { name: 'moderate', from: 300, speed: 7 },
  { name: 'gusty', from: 290, speed: 9, gust: true },
];

export interface Controls {
  throttle: number; // -1..1, rate of change
  pitch: number;    // +1 nose up
  roll: number;     // +1 right
  rudder: number;   // +1 right
  trim: number;     // +1 nose up, rate of change
  brake: boolean;
  orbit?: number;   // outside camera, not used by the flight model
  tilt?: number;
}
/** The moment the wheels met the ground. */
export interface Touch { x: number; z: number; yaw: number; sink: number; speed: number; crashed: boolean }
export const neutral = (): Controls => ({ throttle: 0, pitch: 0, roll: 0, rudder: 0, trim: 0, brake: false });

export interface State {
  x: number; y: number; z: number;
  vel: Vec3;                          // over the ground, m/s
  fwd: Vec3; right: Vec3; up: Vec3;   // body axes
  yaw: number; pitch: number; roll: number; // derived from the axes
  rollRate: number; pitchRate: number;
  elevator: number; trim: number;     // trim is the angle of attack it holds, rad
  plane: number; flaps: number; thr: number; wind: number;
  afterburner: boolean;
  assist: boolean;                    // flight-path hold for the propeller planes
  aileron: number; rudder: number;    // control positions, -1..1
  gear: number;                       // 1 down, 0 up (looks only)
  airspeed: number; alpha: number; mach: number;
  braking: boolean;
  airborne: boolean; crashed: boolean; touch?: Touch; flown?: number;
  power?: number;                    // share of the engines still working; unset: nothing can go wrong
  fuel?: number;                     // share of the tank left; unset: it never runs out
  failIn?: number;                   // seconds of flight until an engine fails
  warmth?: number;                   // how good the day is for rising air; unset: the air stands still
  lift?: number;                     // how fast the air around the aircraft rises, m/s
  heli?: HeliMemory;
  msg: string;
  passed: boolean[];
  home: number;                       // airport the flight started from
  autopilot: Autopilot | null;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const toward = (v: number, target: number, max: number) => v + clamp(target - v, -max, max);
const DEG = Math.PI / 180;

export function setAttitude(s: State, yaw: number, pitch: number, roll: number): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const right0: Vec3 = [cy, 0, -sy], up0: Vec3 = [-sy * sp, cp, -cy * sp];
  s.fwd = [sy * cp, sp, cy * cp];
  s.right = add([right0[0] * cr, right0[1] * cr, right0[2] * cr], up0, -sr);
  s.up = add([up0[0] * cr, up0[1] * cr, up0[2] * cr], right0, sr);
  Object.assign(s, { yaw, pitch, roll });
}

export function createState(world: World, wind = 0, plane = 0, home = 0): State {
  const s: State = {
    x: 0, y: GEAR_HEIGHT, z: 0, vel: [0, 0, 0], fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0],
    yaw: 0, pitch: 0, roll: 0, rollRate: 0, pitchRate: 0, elevator: 0, trim: FLEET[plane].trim * DEG, plane, afterburner: false, assist: false, aileron: 0, rudder: 0, gear: 1,
    flaps: FLEET[plane].startFlaps, thr: 0, wind, airspeed: 0, alpha: 0, mach: 0, braking: false, airborne: false, crashed: false,
    msg: `Hold W for full throttle. ${FLEET[plane].takeoffHint}`,
    passed: world.rings.map(() => false),
    home, autopilot: null,
  };
  const airport = world.airports[home];
  [s.x, s.z] = place(airport, airport.start.along, 0);
  s.y = Math.max(world.heightAt(s.x, s.z), 0) + GEAR_HEIGHT;
  setAttitude(s, airport.heading + (airport.start.reverse ? Math.PI : 0), 0, 0);
  if (airport.length < 1000 && FLEET[plane].long) s.msg = `${airport.name} is far too short for this plane. Press Esc and choose a longer runway`;
  return s;
}

/** Gusts: how the air moves here and now beyond the steady wind, m/s east, up and north. */
export function gust(s: State): Vec3 {
  const t = s.flown ?? 0, a = (s.x + s.z) / 170, b = (s.x - s.z) / 95;
  const wave = (k: number) => Math.sin(t * 1.3 * k + a) * 0.55 + Math.sin(t * 3.1 * k + b) * 0.3 + Math.sin(t * 0.47 * k + a * 0.37) * 0.45;
  return [wave(1) * 2.6, wave(1.37) * 1.4, wave(0.81) * 2.6];
}

export const onGround = (s: State) => !s.airborne;
export const stalled = (s: State) => s.airborne && s.alpha > stallAlpha(FLEET[s.plane], s.flaps) - 2 * DEG;
export const windVector = (i: number): Vec3 => {
  const w = WINDS[i];
  return [-Math.sin(w.from * DEG) * w.speed, 0, -Math.cos(w.from * DEG) * w.speed];
};

function crash(s: State, why: string) {
  s.crashed = true;
  s.msg = `${why}. Press R to restart`;
}

export function step(s: State, c: Controls, world: World, dt: number): void {
  if (s.crashed) return;
  const craft = FLEET[s.plane];
  if (craft.rotor) {
    stepHeli(s, c, world, dt);
    collide(s, world);
    return;
  }
  s.thr = clamp(s.thr + c.throttle * dt * 0.5, 0, 1);
  s.trim = clamp(s.trim + c.trim * 2 * DEG * dt, -3 * DEG, 14 * DEG);
  s.elevator = toward(s.elevator, c.pitch, (c.pitch ? 1.5 : 3) * dt);
  s.aileron = toward(s.aileron, c.roll, (c.roll ? 4 : 6) * dt);
  s.rudder = toward(s.rudder, c.rudder, (c.rudder ? 2 : 4) * dt);
  // jets tuck the wheels away once clear of the ground and lower them for the approach
  const clear = s.y - Math.max(0, world.heightAt(s.x, s.z));
  const down = !s.airborne || clear < 25 || (clear < 250 && s.vel[1] < -0.5 && s.airspeed < craft.refSpeed * 1.6);
  s.gear = toward(s.gear, down ? 1 : 0, dt / 2);
  s.flown = s.airborne ? (s.flown ?? 0) + dt : 0;

  const wind = windVector(s.wind);
  s.lift = s.airborne && s.warmth !== undefined ? lift(world, s.x, s.y, s.z, wind[0], wind[2], s.warmth) : 0;
  let air = add(add(s.vel, wind, -1), [0, 1, 0], -s.lift);
  if (WINDS[s.wind].gust && s.airborne) {
    const g = gust(s);
    air = add(air, g, -1);
    // light aircraft are thrown about more than heavy ones
    s.rollRate += g[0] * 0.22 * Math.min(1, Math.sqrt(1100 / craft.mass)) * dt;
  }
  const V = Math.hypot(...air);
  const along = dot(air, s.fwd), side = dot(air, s.right), normal = dot(air, s.up);
  s.airspeed = V;
  s.alpha = V > 1 ? Math.atan2(-normal, along) : 0;
  const beta = V > 1 ? Math.atan2(side, Math.abs(along)) : 0;
  const authority = Math.min(1.5, (V / craft.refSpeed) ** 2);

  // forces
  const height = s.y - GEAR_HEIGHT, mach = V / speedOfSound(height);
  s.mach = mach;
  s.braking = c.brake;
  const spoiled = c.brake && !s.airborne ? craft.liftDump ?? 0 : 0;
  const qS = 0.5 * airDensity(height) * V * V * craft.wingArea;
  const flow = unit(air);
  const liftDir = unit(add(s.up, flow, -dot(s.up, flow)));
  let force: Vec3 = [0, -craft.mass * G, 0];
  const engines = s.fuel === 0 ? 0 : s.power ?? 1;
  force = add(force, s.fwd, s.thr * engines * engineThrust(craft, Math.max(0, along), height) * (s.afterburner ? reheat(craft, height) : 1));
  force = add(force, liftDir, qS * liftCoefficient(craft, s.alpha, s.flaps) * (1 - spoiled));
  // near the ground the wing meets less induced drag: the aircraft floats a little before it settles
  const near = 16 * (s.y - Math.max(0, world.heightAt(s.x, s.z))) / Math.sqrt(craft.aspectRatio * craft.wingArea);
  const cushion = s.airborne && near < 16 ? liftCoefficient(craft, s.alpha, s.flaps) ** 2 / (Math.PI * craft.aspectRatio * craft.oswald * (1 + near * near)) : 0;
  force = add(force, flow, -qS * (dragCoefficient(craft, s.alpha, s.flaps) - cushion + craft.cdIdle * (1 - s.thr)
    + waveDrag(craft, mach)
    + (c.brake ? craft.airbrake ?? 0 : 0)));
  if (s.airborne) force = add(force, s.right, -qS * 0.6 * beta);

  if (s.airborne) flyAttitude(s, c, beta, authority, dt, air, qS, s.y - Math.max(0, world.heightAt(s.x, s.z)));
  else rollAttitude(s, c, authority, dt);

  s.vel = add(s.vel, force, dt / craft.mass);
  if (!s.airborne) applyGear(s, c, force, dt, world);

  const before = s.y, restBefore = world.heightAt(s.x, s.z) + GEAR_HEIGHT;
  s.x += s.vel[0] * dt;
  s.y += s.vel[1] * dt;
  s.z += s.vel[2] * dt;

  const ground = world.heightAt(s.x, s.z), rest = ground + GEAR_HEIGHT;
  const rough = !world.onRunway(s.x, s.z) && (world.isWater(s.x, s.z) && ground > s.y - GEAR_HEIGHT - 1 || steepness(world, s.x, s.z) > 0.08);
  if (!s.airborne) {
    // the wheels follow the ground until lift raises them clear of it
    const clear = before - restBefore + s.vel[1] * dt;
    s.y = rest + Math.max(0, clear);
    if (rough) crash(s, ground < -0.5 ? 'Rolled into the water' : 'Rolled into rough ground');
    else if (clear > 0.03) {
      s.airborne = true;
      s.vel[1] += (rest - restBefore) / dt;
      s.msg = 'Airborne';
    }
  } else if (s.y <= rest) {
    if (ground < -0.5) crash(s, 'Ditched in the water');
    else if (rough) crash(s, 'Crashed into a hillside');
    else touchDown(s, world, (rest - restBefore) / dt);
    s.y = rest;
  }
  collide(s, world);
}

/** Rotate the body axes. Positive: roll right, nose up, nose right. */
function flyAttitude(s: State, c: Controls, beta: number, authority: number, dt: number, air: Vec3, qS: number, clear: number) {
  const craft = FLEET[s.plane];
  let rollTarget = s.aileron * FLEET[s.plane].rollRate * Math.min(1, authority);
  if (!c.roll && Math.abs(s.roll) < 45 * DEG) rollTarget = -0.35 * s.roll;
  if (craft.maxBank && Math.abs(s.roll) > craft.maxBank * DEG && Math.sign(c.roll) === Math.sign(s.roll)) rollTarget = 0;
  s.rollRate += (rollTarget - s.rollRate) * Math.min(1, 5 * dt);

  // The tail pulls the wing towards a wanted angle of attack.
  let wanted: number, pathRate = 0;
  const fbw = craft.fbw ?? (s.assist ? craft.assist : undefined);
  if (fbw) {
    // Fly-by-wire: hands off holds the flight path, the stick asks for more or less g.
    const V = Math.hypot(...air) || 1;
    const climb = Math.hypot(air[0], air[2]) / V, bank = Math.cos(s.roll);
    const level = Math.abs(bank) > 0.5 ? climb / bank : climb * bank * 4;
    const e = s.elevator * Math.abs(s.elevator);
    let g = level + (e > 0 ? (fbw.maxG - level) * e : (level - fbw.minG) * e);
    // too slow to hold this path: let the nose down to keep flying speed
    const slow = 1.3 * stallSpeed(craft, s.flaps) * Math.sqrt(RHO / airDensity(s.y)); // faster in thin air
    if (bank > 0.5 && V < slow) g -= ((slow - V) / slow) * 4 * (1 - Math.max(0, e));
    // with the stick released, the assist eases a climb the engine cannot keep up
    if (!craft.fbw && bank > 0.5 && e <= 0) g -= Math.max(0, Math.asin(clamp(air[1] / V, -1, 1)) - craft.assist!.maxClimb * DEG) * 3;
    // climb-out: with power on near the ground, hands off means a gentle climb, not skimming the runway
    if (s.thr > 0.7 && clear < 80 && e === 0 && bank > 0.5) g += Math.max(0, 6 * DEG - Math.asin(clamp(air[1] / V, -1, 1))) * 2.5;
    if (s.autopilot) g = level + clamp(((s.autopilot.climbAngle - Math.asin(clamp(air[1] / V, -1, 1))) * V) / (2 * G), -0.4, 0.6);
    const limit = stallAlpha(craft, s.flaps) - 3 * DEG;
    const base = craft.cl0 + craft.flapCl[s.flaps];
    wanted = clamp(((g * craft.mass * G) / Math.max(qS, 1) - base) / craft.clAlpha, -limit, limit);
    const reached = (qS * (base + craft.clAlpha * wanted)) / (craft.mass * G);
    pathRate = (G * (reached - s.up[1])) / Math.max(V, 40);
  } else {
    wanted = s.trim + s.elevator * (s.elevator > 0 ? craft.elevatorUp : craft.elevatorDown) * DEG;
    // a little automatic back pressure so that gentle turns do not lose height
    const bank = Math.cos(s.roll);
    if (bank > 0.6) wanted += (1 / bank - 1) * Math.max(0, craft.cl0 + craft.flapCl[s.flaps] + craft.clAlpha * s.alpha) / craft.clAlpha;
  }
  const stallDrop = Math.max(0, s.alpha - stallAlpha(craft, s.flaps)) * 8;
  s.pitchRate += (authority * craft.pitchStiffness * (wanted - s.alpha) - craft.pitchDamping * (s.pitchRate - pathRate) - stallDrop) * dt;
  // the nose follows the turn by itself, so that no rudder is needed to stay coordinated
  const turn = (G * Math.sin(s.roll) * Math.cos(s.pitch)) / Math.max(Math.hypot(...air), craft.refSpeed);
  const yawRate = turn + (3 * beta + s.rudder * 0.25) * Math.min(1, authority);

  let { fwd, right, up } = s;
  const p = s.rollRate * dt, q = s.pitchRate * dt, r = yawRate * dt;
  [right, up] = [add(right, up, -p), add(up, right, p)];
  [fwd, up] = [add(fwd, up, q), add(up, fwd, -q)];
  [fwd, right] = [add(fwd, right, r), add(right, fwd, -r)];
  s.fwd = unit(fwd);
  s.up = unit(add(up, s.fwd, -dot(up, s.fwd)));
  const [fx, fy, fz] = s.fwd, [ux, uy, uz] = s.up;
  s.right = [uy * fz - uz * fy, uz * fx - ux * fz, ux * fy - uy * fx];
  s.pitch = Math.asin(clamp(fy, -1, 1));
  s.yaw = Math.atan2(fx, fz);
  s.roll = Math.atan2(-s.right[1], s.up[1]);
}

/** On the wheels: steer, stay level, raise the nose only with the elevator. */
function rollAttitude(s: State, c: Controls, authority: number, dt: number) {
  const speed = Math.hypot(s.vel[0], s.vel[2]);
  // steering gets gentler with speed, so that the takeoff run stays straight
  const yaw = s.yaw + (clamp(s.aileron + s.rudder, -1, 1) * 0.5 * Math.min(1, speed / 8) * dt) / (1 + speed / 25);
  // A tap raises the nose and it stays there, until Down is countered or the aircraft slows.
  const pitch = speed < 20
    ? toward(s.pitch, 0, 8 * DEG * dt)
    : clamp(s.pitch + s.elevator * FLEET[s.plane].rotateRate * DEG * Math.min(1, authority) * dt, 0, FLEET[s.plane].groundPitch * DEG);
  setAttitude(s, yaw, pitch, 0);
  s.rollRate = s.pitchRate = 0;
}

function applyGear(s: State, c: Controls, force: Vec3, dt: number, world: World) {
  const hx = Math.sin(s.yaw), hz = Math.cos(s.yaw);
  const load = Math.max(0, -force[1]); // weight left on the wheels
  const drag = ((c.brake ? FLEET[s.plane].brakeGrip : 0.03) * load * dt) / FLEET[s.plane].mass;
  // gravity pulls along a sloping runway
  const slope = (world.heightAt(s.x + hx * 5, s.z + hz * 5) - world.heightAt(s.x - hx * 5, s.z - hz * 5)) / 10;
  let rolling = Math.max(0, s.vel[0] * hx + s.vel[2] * hz - drag - G * slope * dt); // tyres do not slide sideways
  if (s.thr < 0.05 && rolling < 0.5) rolling = 0; // parking brake
  s.vel = [hx * rolling, Math.max(0, s.vel[1]), hz * rolling];
}

function touchDown(s: State, world: World, groundRate: number) {
  const sink = groundRate - s.vel[1];
  if (s.autopilot?.mode !== 'land') s.autopilot = null; // an automatic landing rolls out by itself
  const speed = Math.hypot(s.vel[0], s.vel[2]);
  if (sink > 3) crash(s, `Crashed: touched down at ${sink.toFixed(1)} m/s sink`);
  else if (Math.abs(s.roll) > 12 * DEG) crash(s, 'Crashed: wing hit the ground');
  else if (s.pitch < -3 * DEG) crash(s, 'Crashed: landed on the nose wheel');
  else if (speed > FLEET[s.plane].maxTouchdown) crash(s, 'Crashed: far too fast to land');
  else {
    const grade = sink < 1 ? 'Smooth' : sink < 2 ? 'Good' : 'Hard';
    s.msg = world.onRunway(s.x, s.z) ? `${grade} landing (${sink.toFixed(1)} m/s). Space brakes` : `${grade} landing, off the runway`;
  }
  // a hop just after lifting off is not a landing
  if ((s.flown ?? 0) > 5) s.touch = { x: s.x, z: s.z, yaw: s.yaw, sink, speed, crashed: s.crashed };
  s.airborne = false;
  s.vel[1] = 0;
  setAttitude(s, s.yaw, Math.max(0, s.pitch), 0);
}

/** Rise of the ground per metre. */
const steepness = (world: World, x: number, z: number) =>
  Math.hypot(world.heightAt(x + 8, z) - world.heightAt(x - 8, z), world.heightAt(x, z + 8) - world.heightAt(x, z - 8)) / 16;

function collide(s: State, world: World) {
  for (const b of world.boxes)
    if (Math.abs(s.x - b.x) < b.w && Math.abs(s.z - b.z) < b.w && s.y < b.h) crash(s, 'Crashed into a building');
  world.rings.forEach((r, i) => {
    if (s.passed[i] || (world.ordered && i !== s.passed.indexOf(false)) || Math.hypot(s.x - r.x, s.y - r.y, s.z - r.z) >= 45) return;
    s.passed[i] = true;
    const n = s.passed.filter(Boolean).length;
    s.msg = n === world.rings.length ? 'All rings! Now land on the runway' : `Ring ${n} of ${world.rings.length}`;
  });
}
