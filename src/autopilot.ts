import { local, place, runwayHeight, type Airport } from './airports';
import { aimPoint, approachSpeed } from './landing';
import { FLEET } from './aircraft';
import { GEAR_HEIGHT, neutral, type Controls, type State } from './flight';
import { approachFrom, finalLength, steerTo } from './nav';
import type { World } from './world';

export interface Autopilot {
  mode: 'hold' | 'nav' | 'land';                    // land: as nav, and on down to the runway
  altitude: number; heading: number; speed: number; // targets: m, rad, m/s
  target?: number;                                  // the height aimed for now, on the way to an airport
  around?: boolean;                                 // flying out again, for another approach
  floor?: { height: number; age: number; ahead: number }; // what the land ahead asks for (ahead: on the course wanted), and how long ago that was looked at
  circle?: number;                                  // circling to gain height: which way, -1 or 1
  climbAngle: number;                               // what the flight controls are asked to fly, rad
}
const DEG = Math.PI / 180;
const CLIMB = 0.035;  // height gained per metre that can be counted on
/** Hills stand around this one: it has to be landed on by hand. */
const BY_HAND = new Set(['LOKL']);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Off, then hold, then navigate to the destination, then land there, then off. Only in the air. */
export function cycleAutopilot(s: State): void {
  if (FLEET[s.plane].rotor) s.msg = 'No autopilot: with the assist on (H) the helicopter holds height and speed';
  else if (!s.autopilot) {
    if (s.airborne && !s.crashed) s.autopilot = { mode: 'hold', altitude: s.y, heading: s.yaw, speed: s.airspeed, climbAngle: 0 };
  } else if (s.autopilot.mode === 'hold') s.autopilot.mode = 'nav';
  else if (s.autopilot.mode === 'nav') s.autopilot.mode = 'land';
  else s.autopilot = null;
}

/** Turns the autopilot's targets into control inputs. The pilot's keys change the targets. */
export function autopilot(s: State, pilot: Controls, field_: Airport, dt: number, world: World): Controls {
  const ap = s.autopilot;
  if (!ap) return pilot;
  const destination = approachFrom(field_);
  if (!s.airborne) return rollOut(s, destination);
  ap.altitude = Math.max(50, ap.altitude + pilot.pitch * 40 * dt);
  ap.speed = Math.max(25, ap.speed + pilot.throttle * 15 * dt);
  let goal = ap.altitude, speed = ap.speed;
  ap.target = undefined;
  if (ap.mode === 'hold') ap.heading = wrap(ap.heading + pilot.roll * 15 * DEG * dt);
  else {
    const FINAL = finalLength(destination);
    const p = local(destination, s.x, s.z), along = -p.along, field = runwayHeight(destination, 0);
    // over the field and not getting down (or only passing over): out again, or it would circle there for good
    const tooHigh = ap.mode === 'nav' ? p.along > -200 : (p.along > -600 && s.y > field + 140) || (p.along > aimPoint(destination) + 250 && s.y > field + 25);
    const near = p.along > -1500 && p.along < destination.length + 3000 && Math.abs(p.across) < 2000 && Math.cos(s.yaw - destination.heading) > 0.5;
    if (near && tooHigh) {
      if (!ap.around) s.msg = 'Flying out for another approach. Take over if hills are close';
      ap.around = true;
    }
    if (along > FINAL - 2000 || along < -12000) ap.around = false;
    const [fx, fz] = place(destination, -FINAL, 0);
    const steer = ap.around ? { heading: Math.atan2(fx - s.x, fz - s.z), onFinal: false } : steerTo(s, destination);
    ap.heading = steer.heading;
    // how far there is still to fly to the runway, by way of the start of the final approach
    const left = steer.onFinal ? along : FINAL + Math.hypot(fx - s.x, fz - s.z);
    // down along the glide path, but not below a height from which the pilot can take over
    goal = Math.min(goal, ap.around ? field + 500 : field + Math.max(150, (left + 300) * Math.tan(destination.glide * DEG)));
    // slow enough near the field to turn onto the approach without running wide
    if (steer.onFinal && along < 9000) speed = Math.min(speed, approachSpeed(s.plane) * 1.1);
    else if (ap.mode === 'land' && Math.hypot(destination.x - s.x, destination.z - s.z) < 20000) speed = Math.min(speed, approachSpeed(s.plane) * 1.3);
    // and over whatever lies in the way: far ridges are climbed towards in good time
    // (not beyond the point where the course turns on to the final approach: what lies there is never flown over)
    const reach = steer.onFinal ? Math.min(3000, along + 500) : Math.min(20000, Math.hypot(fx - s.x, fz - s.z) + 1500), above = steer.onFinal ? 100 : 300;
    // the land does not move: a few looks a second are plenty
    if (!ap.floor || (ap.floor.age += dt) > 0.25) {
      let height = 0, ahead = 0;
      for (const heading of [s.yaw, ap.heading])
        for (let d = 0; d <= reach; d += 400) {
          const ground = world.heightAt(s.x + Math.sin(heading) * d, s.z + Math.cos(heading) * d);
          height = Math.max(height, ground + above - Math.max(0, d - 1500) * CLIMB);
          // near ground on the course that cannot be out-climbed by flying straight at it
          if (heading === ap.heading && d < 8000) ahead = Math.max(ahead, ground + 100 - d * CLIMB * 1.4);
        }
      ap.floor = { height, age: 0, ahead };
    }
    // a mountain too steep to climb: circle where one is until high enough, turning to the lower side
    if (steer.onFinal) ap.circle = undefined;
    else if (!ap.circle && ap.floor.ahead > s.y) {
      const side = (turn: number) => Math.max(...[1, 2, 3].map(k => world.heightAt(s.x + Math.sin(s.yaw + turn * k * 0.5) * k * 500, s.z + Math.cos(s.yaw + turn * k * 0.5) * k * 500)));
      ap.circle = side(1) < side(-1) ? 1 : -1;
      s.msg = 'Circling to gain height';
    } else if (ap.circle && ap.floor.ahead < s.y - 60) ap.circle = undefined;
    if (ap.circle) {
      ap.heading = wrap(s.yaw + ap.circle * 1.2);
    }
    ap.target = goal = Math.max(goal, ap.floor.height);
  }
  ap.climbAngle = clamp((goal - s.y) * 0.0012, -5 * DEG, 8 * DEG);
  if (ap.mode === 'land' && BY_HAND.has(destination.code)) {
    ap.mode = 'nav';
    s.msg = `No automatic landing at ${destination.name}: there are hills in the approach`;
  }
  const down = ap.mode === 'land' && !ap.around ? landing(s, destination, world) : undefined;
  if (down) {
    ap.climbAngle = down.climbAngle;
    ap.heading = down.heading;
    ap.target = down.height;
    speed = down.speed;
  }
  // tighter turns in the narrow Inn valley
  const steepest = (ap.mode !== 'hold' && destination.code === 'LOWI' ? 38 : 25) * DEG;
  const bank = clamp(wrap(ap.heading - s.yaw) * 1.5, -steepest, steepest);
  return {
    ...neutral(),
    roll: clamp((bank - s.roll) * 3, -1, 1),
    throttle: down?.idle ? -1 : clamp((speed - s.airspeed) * (down ? 0.3 : 0.15), -1, 1),
    brake: pilot.brake || (!!down && s.airspeed > speed + 8),
  };
}

/** The last kilometres: down the glide path, level out just above the runway, and let it settle. */
function landing(s: State, a: Airport, world: World) {
  const p = local(a, s.x, s.z), aim = aimPoint(a);
  if (p.along > a.length * 0.6 || p.along < -6000 || Math.abs(p.across) > 400 || Math.cos(s.yaw - a.heading) < 0.7) return undefined;
  const slope = Math.tan(a.glide * DEG);
  let height = runwayHeight(a, aim) + Math.max(0, aim - p.along) * slope + GEAR_HEIGHT;
  // too high to get down from here: keep flying as before, and come round again
  if (s.y > height + 60 + Math.max(0, aim - p.along) * 0.03) return undefined;
  // close in and still beside the runway: better go round than put it down on the grass
  if (p.along > -300 && p.along < aim && Math.abs(p.across) > a.width) return undefined;
  // a rise in the ground short of the runway: stay above it
  for (let d = 0; d <= 900 && p.along + d < -250; d += 150)
    height = Math.max(height, world.heightAt(s.x + Math.sin(s.yaw) * d, s.z + Math.cos(s.yaw) * d) + Math.min(25, -(p.along + d) * 0.02) - d * slope * 0.5);
  const agl = s.y - GEAR_HEIGHT - runwayHeight(a, p.along), V = Math.max(20, Math.hypot(s.vel[0], s.vel[2]));
  const flare = agl < 14 && p.along > -200;
  // the path's own angle, and a correction towards it
  const climbAngle = flare ? -Math.atan2(Math.max(0.5, agl * 0.16), V) : clamp(-a.glide * DEG + (height - s.y) * 0.004, -7 * DEG, 2 * DEG);
  const craft = FLEET[s.plane];
  if (p.along > -5000) s.flaps = Math.max(s.flaps, craft.flapDegrees.length - 1);
  // towards the runway line, going by the way the aircraft actually moves over the ground
  const track = Math.atan2(s.vel[0], s.vel[2]), wanted = a.heading - clamp(p.across / 250, -0.5, 0.5);
  return {
    climbAngle, height, speed: approachSpeed(s.plane) * (flare ? 0.95 : 1.08), idle: flare && agl < 6,
    heading: s.yaw + wrap(wanted - track),
  };
}

/** On the wheels after landing: straight down the runway and stop. */
function rollOut(s: State, a: Airport): Controls {
  if (s.autopilot!.mode !== 'land') return neutral();
  const p = local(a, s.x, s.z), speed = Math.hypot(s.vel[0], s.vel[2]);
  if (speed < 1) {
    s.autopilot = null;
    s.msg = `Arrived at ${a.name}`;
    return neutral();
  }
  const off = wrap(a.heading - clamp(p.across / 40, -0.2, 0.2) - s.yaw);
  return { ...neutral(), roll: clamp(off * 6, -1, 1), throttle: -1, brake: true };
}
