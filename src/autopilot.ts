import { local, place, runwayHeight, type Airport } from './airports';
import { approachSpeed } from './landing';
import { FLEET } from './aircraft';
import { neutral, type Controls, type State } from './flight';
import { steerTo } from './nav';
import type { World } from './world';

export interface Autopilot {
  mode: 'hold' | 'nav';
  altitude: number; heading: number; speed: number; // targets: m, rad, m/s
  target?: number;                                  // the height aimed for now, on the way to an airport
  floor?: { height: number; age: number };          // what the land ahead asks for, and how long ago that was looked at
  climbAngle: number;                               // what the flight controls are asked to fly, rad
}
const DEG = Math.PI / 180;
const FINAL = 12000;  // where the autopilot joins the final approach, m before the threshold
const CLIMB = 0.035;  // height gained per metre that can be counted on
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Off, then hold, then navigate to the destination, then off. Only in the air. */
export function cycleAutopilot(s: State): void {
  if (FLEET[s.plane].rotor) s.msg = 'No autopilot: with the assist on (H) the helicopter holds height and speed';
  else if (!s.autopilot) {
    if (s.airborne && !s.crashed) s.autopilot = { mode: 'hold', altitude: s.y, heading: s.yaw, speed: s.airspeed, climbAngle: 0 };
  } else if (s.autopilot.mode === 'hold') s.autopilot.mode = 'nav';
  else s.autopilot = null;
}

/** Turns the autopilot's targets into control inputs. The pilot's keys change the targets. */
export function autopilot(s: State, pilot: Controls, destination: Airport, dt: number, world: World): Controls {
  const ap = s.autopilot;
  if (!ap) return pilot;
  ap.altitude = Math.max(50, ap.altitude + pilot.pitch * 40 * dt);
  ap.speed = Math.max(25, ap.speed + pilot.throttle * 15 * dt);
  let goal = ap.altitude, speed = ap.speed;
  ap.target = undefined;
  if (ap.mode === 'hold') ap.heading = wrap(ap.heading + pilot.roll * 15 * DEG * dt);
  else {
    const steer = steerTo(s, destination);
    ap.heading = steer.heading;
    const along = -local(destination, s.x, s.z).along;
    // how far there is still to fly to the runway, by way of the start of the final approach
    const [fx, fz] = place(destination, -FINAL, 0);
    const left = steer.onFinal ? along : FINAL + Math.hypot(fx - s.x, fz - s.z);
    // down along the glide path, but not below a height from which the pilot can take over
    goal = Math.min(goal, runwayHeight(destination, 0) + Math.max(150, (left + 300) * Math.tan(destination.glide * DEG)));
    if (steer.onFinal && along < 9000) speed = Math.min(speed, approachSpeed(s.plane) * 1.1);
    // and over whatever lies in the way: far ridges are climbed towards in good time
    const reach = steer.onFinal ? Math.min(3000, along - 1500) : 20000, above = steer.onFinal ? 100 : 300;
    // the land does not move: a few looks a second are plenty
    if (!ap.floor || (ap.floor.age += dt) > 0.25) {
      let height = 0;
      for (const heading of [s.yaw, ap.heading])
        for (let d = 0; d <= reach; d += 400)
          height = Math.max(height, world.heightAt(s.x + Math.sin(heading) * d, s.z + Math.cos(heading) * d) + above - Math.max(0, d - 1500) * CLIMB);
      ap.floor = { height, age: 0 };
    }
    ap.target = goal = Math.max(goal, ap.floor.height);
  }
  ap.climbAngle = clamp((goal - s.y) * 0.0012, -5 * DEG, 8 * DEG);
  const bank = clamp(wrap(ap.heading - s.yaw) * 1.5, -25 * DEG, 25 * DEG);
  return {
    ...neutral(),
    roll: clamp((bank - s.roll) * 3, -1, 1),
    throttle: clamp((speed - s.airspeed) * 0.15, -1, 1),
    brake: pilot.brake,
  };
}
