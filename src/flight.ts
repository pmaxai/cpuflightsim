import type { World } from './world';

export const GEAR_HEIGHT = 2;
export const STALL_SPEED = 32; // m/s
export const STEP = 1 / 120;   // fixed physics step, s

export interface Controls {
  throttle: number; // -1..1, rate of change
  pitch: number;    // +1 nose up
  roll: number;     // +1 right
  rudder: number;   // +1 right
  brake: boolean;
}
export const neutral = (): Controls => ({ throttle: 0, pitch: 0, roll: 0, rudder: 0, brake: false });

export interface State {
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  v: number; thr: number;
  airborne: boolean;
  crashed: boolean;
  msg: string;
  passed: boolean[];
}

export const createState = (world: World): State => ({
  x: 0, y: GEAR_HEIGHT, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, thr: 0,
  airborne: false,
  crashed: false,
  msg: 'Hold W for throttle, then press Down arrow to lift off',
  passed: world.rings.map(() => false),
});

export const onGround = (s: State) => !s.airborne;
export const stalled = (s: State) => !onGround(s) && s.v < STALL_SPEED;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function crash(s: State, why: string) {
  s.crashed = true;
  s.msg = `${why}. Press R to restart`;
}

export function step(s: State, c: Controls, world: World, dt: number): void {
  if (s.crashed) return;
  s.thr = clamp(s.thr + c.throttle * dt * 0.5, 0, 1);
  const ground = onGround(s), authority = Math.min(1, s.v / 40);
  s.pitch = clamp(s.pitch + c.pitch * 0.6 * authority * dt, -1.2, 1.2);

  if (ground) {
    s.roll = 0;
    s.yaw += clamp(c.roll + c.rudder, -2, 2) * 0.4 * Math.min(1, s.v / 10) * dt;
    s.pitch = clamp(s.pitch, 0, 0.25);
  } else {
    s.roll = clamp(s.roll + c.roll * 1.4 * authority * dt, -1.3, 1.3);
    if (!c.roll) s.roll *= Math.exp(-0.6 * dt);
    if (!c.pitch) s.pitch *= Math.exp(-0.25 * dt);
    s.yaw += ((9.81 * Math.tan(s.roll)) / Math.max(s.v, 30) + c.rudder * 0.25) * dt;
  }

  const brake = ground && c.brake ? 8 : 0;
  const friction = ground && s.v > 0 ? 0.4 : 0;
  s.v = Math.max(0, s.v + (s.thr * 9 - 0.0009 * s.v * s.v - 9.81 * Math.sin(s.pitch) - friction - brake) * dt);
  if (stalled(s)) s.pitch -= 0.7 * dt;

  const vy = s.v * Math.sin(s.pitch) - (ground ? 0 : Math.max(0, 35 - s.v) * 0.8);
  const forward = s.v * Math.cos(s.pitch);
  s.x += Math.sin(s.yaw) * forward * dt;
  s.z += Math.cos(s.yaw) * forward * dt;
  s.y += vy * dt;

  if (s.y <= GEAR_HEIGHT) {
    if (s.airborne) {
      if (vy < -6 || Math.abs(s.roll) > 0.25 || s.pitch < -0.12 || s.v > 75) crash(s, 'Crashed: too hard, too fast or not level');
      else s.msg = world.onRunway(s.x, s.z) ? 'Nice landing! Space brakes' : 'Landed off the runway';
      s.pitch = Math.max(0, s.pitch);
      s.airborne = false;
    }
    s.y = GEAR_HEIGHT;
  } else if (!s.airborne && s.y > GEAR_HEIGHT + 0.01) {
    s.airborne = true;
    s.msg = 'Airborne. Fly through the orange rings';
  }
  collide(s, world);
}

function collide(s: State, world: World) {
  for (const b of world.boxes)
    if (Math.abs(s.x - b.x) < b.w && Math.abs(s.z - b.z) < b.w && s.y < b.h) crash(s, 'Crashed into a building');
  for (const m of world.peaks) {
    const d = Math.abs(s.x - m.x) + Math.abs(s.z - m.z);
    if (d < m.w && s.y < m.h * (1 - d / m.w)) crash(s, 'Crashed into a mountain');
  }
  world.rings.forEach((r, i) => {
    if (s.passed[i] || Math.hypot(s.x - r.x, s.y - r.y, s.z - r.z) >= 45) return;
    s.passed[i] = true;
    const n = s.passed.filter(Boolean).length;
    s.msg = n === world.rings.length ? 'All rings! Now land on the runway' : `Ring ${n} of ${world.rings.length}`;
  });
}
