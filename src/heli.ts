/*
 * The helicopter. With the assist on (H) the keys say what it should do: climb, fly this fast,
 * turn, step aside; hands off, it holds height and speed. With the assist off the arrows tilt
 * the rotor and W and S set its pull, and keeping it still is up to the pilot.
 */
import { G } from './aircraft';
import { GEAR_HEIGHT, setAttitude, windVector, type Controls, type State } from './flight';
import type { World } from './world';

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const toward = (v: number, target: number, max: number) => v + clamp(target - v, -max, max);

export const TOP_SPEED = 70;           // m/s
const DRAG = G * Math.tan(20 * DEG) / (TOP_SPEED * TOP_SPEED);
const MOST = 1.9;                      // the rotor can pull this many times the weight
const HOVER = 1 / MOST;

export interface HeliMemory { forward: number; side: number; turn: number } // what the assist is holding

export function stepHeli(s: State, c: Controls, world: World, dt: number): void {
  const m = (s.heli ??= { forward: 0, side: 0, turn: 0 });
  const ground = world.heightAt(s.x, s.z), agl = s.y - GEAR_HEIGHT - Math.max(0, ground);
  const wind = windVector(s.wind);
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  // velocity over the ground, ahead and to the right
  let ahead = s.vel[0] * sy + s.vel[2] * cy, right = s.vel[0] * cy - s.vel[2] * sy;
  let climb = s.vel[1], yaw = s.yaw, pitch = s.pitch, roll = s.roll;
  s.flown = s.airborne ? (s.flown ?? 0) + dt : 0;

  // without an engine the rotor turns on in the falling air; its last swing can soften the touchdown
  const dead = s.fuel === 0 || s.power === 0;
  if (s.assist || dead) {
    const wanted = dead ? (c.throttle > 0 && agl < 30 ? -2 : -8) : c.throttle > 0 ? 9 : c.throttle < 0 ? -8 : 0;
    // close to the ground it lets itself down gently
    const target = dead ? wanted : Math.max(wanted, agl < 25 ? -0.8 - agl * 0.08 : -8);
    if (!s.airborne) {
      m.forward = m.side = 0;
      if (c.throttle > 0 && !dead) { s.airborne = true; climb = 1; }
    } else {
      m.forward = clamp(m.forward - c.pitch * 9 * dt, -12, TOP_SPEED);
      // near the hover, Down stops at standstill before it goes backwards
      if (!c.pitch && Math.abs(m.forward) < 1.5) m.forward = 0;
      m.side = c.rudder * 9;
    }
    const gain = dt * 1.2, was = ahead;
    ahead += clamp((m.forward - ahead) * gain, -5 * dt, 5 * dt);
    right += clamp((m.side - right) * gain * 1.5, -5 * dt, 5 * dt);
    climb += clamp((s.airborne ? target - climb : 0) * dt * 2, -6 * dt, 6 * dt);
    m.turn = toward(m.turn, s.airborne ? c.roll * clamp(2.2 * G / Math.max(Math.abs(ahead), 30), 0.2, 0.7) : c.roll * 0.3, 2 * dt);
    yaw += m.turn * dt;
    // it leans as the forces demand: nose down to gain speed and to hold it, into the turn
    const push = (ahead - was) / dt + DRAG * ahead * Math.abs(ahead);
    pitch += (clamp(-push / G, -20 * DEG, 20 * DEG) - pitch) * Math.min(1, 3 * dt);
    const bank = s.airborne ? clamp(Math.atan2(ahead * m.turn, G) + (m.side - right) * 0.03, -35 * DEG, 35 * DEG) : 0;
    roll += (bank - roll) * Math.min(1, 3 * dt);
    if (!s.airborne) pitch = roll = 0;
    s.thr = clamp(HOVER + (target - climb) * 0.04 + climb * 0.02, 0.05, 1);
  } else {
    s.thr = clamp(s.thr + c.throttle * dt * 0.35, 0, 1);
    // the stick tilts; a little stability brings it back by itself, slowly
    const q = c.pitch * 30 * DEG - (c.pitch ? 0 : pitch * 0.4), p = c.roll * 45 * DEG - (c.roll ? 0 : roll * 0.4);
    if (s.airborne) {
      pitch = clamp(pitch + q * dt, -40 * DEG, 40 * DEG);
      roll = clamp(roll + p * dt, -60 * DEG, 60 * DEG);
    } else pitch = roll = 0;
    m.turn = toward(m.turn, c.rudder * 0.8 + (s.airborne && Math.abs(ahead) > 15 ? (G * Math.tan(roll)) / Math.abs(ahead) : 0), 4 * dt);
    yaw += m.turn * dt;
    // the ground holds the air under the rotor: a little more lift
    const cushion = 1 + Math.max(0, 1 - agl / 8) * 0.08;
    const pull = s.thr * MOST * G * cushion * Math.exp(-Math.max(0, s.y - 1500) / 12000);
    const relative = [s.vel[0] - wind[0], s.vel[2] - wind[2]], speed = Math.hypot(relative[0], relative[1]);
    const airAhead = relative[0] * sy + relative[1] * cy, airRight = relative[0] * cy - relative[1] * sy;
    ahead += (-pull * Math.sin(pitch) * Math.cos(roll) - DRAG * speed * airAhead) * dt;
    right += (pull * Math.sin(roll) - DRAG * speed * airRight * 3) * dt;
    climb += (pull * Math.cos(pitch) * Math.cos(roll) - G - 0.25 * climb) * dt;
    if (!s.airborne) {
      ahead = right = 0;
      if (climb > 0) { s.airborne = true; } else climb = 0;
    }
    m.forward = ahead;
    m.side = 0;
  }

  setAttitude(s, yaw, pitch, roll);
  const ns = Math.sin(yaw), nc = Math.cos(yaw);
  s.vel = [ahead * ns + right * nc, climb, ahead * nc - right * ns];
  s.airspeed = Math.hypot(s.vel[0] - wind[0], s.vel[2] - wind[2]);
  s.alpha = 0;
  s.mach = s.airspeed / 340;
  s.gear = 1;
  s.braking = false;
  s.elevator = s.aileron = s.rudder = 0;
  s.x += s.vel[0] * dt;
  s.z += s.vel[2] * dt;
  s.y += s.vel[1] * dt;

  const under = world.heightAt(s.x, s.z), rest = Math.max(under, 0) + GEAR_HEIGHT;
  if (!s.airborne) { s.y = rest; return; }
  if (s.y > rest) return;
  // down
  const sink = -s.vel[1], drift = Math.hypot(s.vel[0], s.vel[2]);
  const slope = Math.hypot(world.heightAt(s.x + 4, s.z) - world.heightAt(s.x - 4, s.z), world.heightAt(s.x, s.z + 4) - world.heightAt(s.x, s.z - 4)) / 8;
  const why = world.isWater(s.x, s.z) && under < s.y ? 'Ditched in the water' : sink > 3.5 ? `Crashed: touched down at ${sink.toFixed(1)} m/s sink`
    : drift > 7 ? 'Crashed: moving too fast sideways or ahead' : slope > 0.3 ? 'Crashed: too steep to set down here'
      : Math.abs(s.roll) > 15 * DEG || Math.abs(s.pitch) > 15 * DEG ? 'Crashed: the rotor hit the ground' : '';
  if ((s.flown ?? 0) > 5) s.touch = { x: s.x, z: s.z, yaw: s.yaw, sink, speed: drift, crashed: !!why };
  s.y = rest;
  if (why) {
    s.crashed = true;
    s.msg = `${why}. Press R to restart`;
    return;
  }
  s.msg = `${sink < 1 ? 'Smooth' : sink < 2 ? 'Good' : 'Hard'} touchdown. Hold W to lift off again`;
  s.airborne = false;
  s.vel = [0, 0, 0];
  s.thr = 0.1;
  setAttitude(s, s.yaw, 0, 0);
}
