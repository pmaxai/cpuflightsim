import { FLEET } from './aircraft';
import type { State } from './flight';
import type { Vec3 } from './world';

export const VIEWS = ['front', 'cockpit', 'chase'] as const;
export type View = (typeof VIEWS)[number];

export interface Camera { pos: Vec3; yaw: number; pitch: number; roll: number }

export function camera(view: View, s: State): Camera {
  if (view !== 'chase') return { pos: [s.x, s.y, s.z], yaw: s.yaw, pitch: s.pitch, roll: s.roll };
  const back = FLEET[s.plane].chase;
  // Behind and a little above, level with the horizon so that rolls can be seen.
  const pos: Vec3 = [s.x - s.fwd[0] * back, Math.max(1.5, s.y - s.fwd[1] * back + back * 0.23), s.z - s.fwd[2] * back];
  const pitch = Math.atan2(s.y + 1.5 - pos[1], Math.hypot(s.x - pos[0], s.z - pos[2]));
  return { pos, yaw: s.yaw, pitch, roll: 0 };
}
