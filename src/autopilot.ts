import { neutral, type Controls, type State } from './flight';
import { steerTo } from './nav';

export interface Autopilot {
  mode: 'hold' | 'nav';
  altitude: number; heading: number; speed: number; // targets: m, rad, m/s
  climbAngle: number;                               // what the flight controls are asked to fly, rad
}
const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Off, then hold, then navigate to the destination, then off. Only in the air. */
export function cycleAutopilot(s: State): void {
  if (!s.autopilot) {
    if (s.airborne && !s.crashed) s.autopilot = { mode: 'hold', altitude: s.y, heading: s.yaw, speed: s.airspeed, climbAngle: 0 };
  } else if (s.autopilot.mode === 'hold') s.autopilot.mode = 'nav';
  else s.autopilot = null;
}

/** Turns the autopilot's targets into control inputs. The pilot's keys change the targets. */
export function autopilot(s: State, pilot: Controls, destination: number, dt: number): Controls {
  const ap = s.autopilot;
  if (!ap) return pilot;
  ap.altitude = Math.max(50, ap.altitude + pilot.pitch * 40 * dt);
  ap.speed = Math.max(25, ap.speed + pilot.throttle * 15 * dt);
  if (ap.mode === 'hold') ap.heading = wrap(ap.heading + pilot.roll * 15 * DEG * dt);
  else ap.heading = steerTo(s, destination).heading;
  ap.climbAngle = clamp((ap.altitude - s.y) * 0.0012, -5 * DEG, 8 * DEG);
  const bank = clamp(wrap(ap.heading - s.yaw) * 1.5, -25 * DEG, 25 * DEG);
  return {
    ...neutral(),
    roll: clamp((bank - s.roll) * 3, -1, 1),
    throttle: clamp((ap.speed - s.airspeed) * 0.15, -1, 1),
    brake: pilot.brake,
  };
}
