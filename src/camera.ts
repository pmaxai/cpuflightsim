import { FLEET } from './aircraft';
import type { State } from './flight';
import type { Vec3, World } from './world';

export const VIEWS = ['front', 'cockpit', 'chase'] as const;
export type View = (typeof VIEWS)[number];

export interface Camera { pos: Vec3; yaw: number; pitch: number; roll: number }

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const square = (up: Vec3, fwd: Vec3) => unit(add(up, fwd, -dot(up, fwd)));

/**
 * The chase camera follows with a little lag. It keeps its own "up", so that it goes smoothly over the
 * top of a loop, ignores rolls, and drifts back to level flight afterwards.
 */
export function createChase() {
  let fwd: Vec3 = [0, 0, 1], up: Vec3 = [0, 1, 0], plane = -1, last: State | null = null;
  return {
    orbit: 0, tilt: 0, // radians, set by the player
    camera(s: State, world: World, dt: number): Camera {
      if (s !== last || s.plane !== plane) { fwd = s.fwd; up = [0, 1, 0]; plane = s.plane; last = s; }
      fwd = unit(add(fwd, add(s.fwd, fwd, -1), Math.min(1, 7 * dt)));
      up = square(up, fwd);
      const level = square([0, 1, 0], fwd);
      // pull towards the horizon: quickly when upright, slowly when left inverted in level flight
      const upright = dot(up, level) > 0;
      if (Math.abs(fwd[1]) < (upright ? 0.9 : 0.35)) {
        const to = upright ? level : unit(add(level, cross(fwd, up), 1.5));
        up = square(add(up, add(to, up, -1), Math.min(1, (upright ? 2 : 1) * dt)), fwd);
      }

      const distance = FLEET[s.plane].chase;
      const side = cross(up, fwd);
      let dir = add([fwd[0] * Math.cos(this.orbit), fwd[1] * Math.cos(this.orbit), fwd[2] * Math.cos(this.orbit)], side, Math.sin(this.orbit));
      dir = unit(add([dir[0] * Math.cos(this.tilt), dir[1] * Math.cos(this.tilt), dir[2] * Math.cos(this.tilt)], up, -Math.sin(this.tilt)));
      const centre: Vec3 = [s.x, s.y, s.z];
      const pos = add(add(centre, dir, -distance), up, distance * 0.22);
      pos[1] = Math.max(pos[1], Math.max(0, world.heightAt(pos[0], pos[2])) + 1.5);
      const look = unit(add(add(centre, up, distance * 0.06), pos, -1));
      const top = square(up, look), right = cross(top, look);
      return { pos, yaw: Math.atan2(look[0], look[2]), pitch: Math.asin(Math.max(-1, Math.min(1, look[1]))), roll: Math.atan2(-right[1], top[1]) };
    },
  };
}

export const eyeCamera = (s: State): Camera => ({ pos: [s.x, s.y, s.z], yaw: s.yaw, pitch: s.pitch, roll: s.roll });
