/*
 * Smooth motion. The flight is worked out in fixed steps, which never fit a whole number of times
 * into the time between two pictures: drawn as they are, the aircraft moves two steps in one
 * picture and three in the next. So the picture shows a place between the last two steps. And
 * pictures that take unequal times look jerky however fast they are, so they are paced.
 */
import type { State } from './flight';
import type { Vec3 } from './world';

/** What of the aircraft is seen to move. */
export type Pose = Pick<State, 'x' | 'y' | 'z' | 'fwd' | 'right' | 'up' | 'yaw' | 'pitch' | 'roll'>;
export const pose = ({ x, y, z, fwd, right, up, yaw, pitch, roll }: State): Pose => ({ x, y, z, fwd: [...fwd], right: [...right], up: [...up], yaw, pitch, roll });

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function axis(a: Vec3, b: Vec3, t: number): Vec3 {
  const x = mix(a[0], b[0], t), y = mix(a[1], b[1], t), z = mix(a[2], b[2], t), l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
/** The short way round. Going over the top, heading and bank swap sides at once: then the newer one counts. */
function angle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return Math.abs(d) > 1 ? b : a + d * t;
}

/**
 * The aircraft as it was a share `t` of the way from `before` to `now`, written into `into`. The same
 * object is filled every time, as the outside camera takes a new one for a new flight.
 */
export function between(before: Pose, now: State, t: number, into: State): State {
  Object.assign(into, now);
  // a jump (a restart, a place put elsewhere) is not drawn out
  if (Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) > 50) return into;
  into.x = mix(before.x, now.x, t);
  into.y = mix(before.y, now.y, t);
  into.z = mix(before.z, now.z, t);
  into.fwd = axis(before.fwd, now.fwd, t);
  into.right = axis(before.right, now.right, t);
  into.up = axis(before.up, now.up, t);
  into.yaw = angle(before.yaw, now.yaw, t);
  into.pitch = angle(before.pitch, now.pitch, t);
  into.roll = angle(before.roll, now.roll, t);
  return into;
}

/**
 * Decides for how many screen refreshes each picture is shown: the smallest number that nearly every
 * picture can be made in, but never so many that there are fewer than 30 a second: a few late pictures
 * are less bad than a slow pace all the time. It slows down at once and speeds up after spare time.
 */
export function createPacer() {
  let refresh = 1000 / 60, every = 1, spare = 0;
  const works: number[] = [];
  return {
    get every() { return every; },
    get refresh() { return refresh; },
    /** Two calls of the screen with nothing in between: that is one refresh. */
    idle(ms: number) { if (ms > 3 && ms < 40) refresh += (ms - refresh) * 0.1; },
    /** How long the last picture took to make, ms. */
    made(ms: number) {
      works.push(ms);
      if (works.length < 30) return;
      // all but the slowest few, so that a single hitch changes nothing
      const slow = works.sort((a, b) => a - b)[26];
      works.length = 0;
      const most = Math.max(1, Math.round(1000 / 30 / refresh));
      const needed = Math.min(most, Math.max(1, Math.ceil(slow / (refresh * 0.9))));
      if (needed > every) { every = needed; spare = 0; }
      else if (needed < every && slow < refresh * (every - 1) * 0.75) { if (++spare >= 6) { every--; spare = 0; } }
      else spare = 0;
    },
    /** Is it too early for the next picture, `ms` after the last one? */
    wait(ms: number) { return ms < (every - 0.5) * refresh; },
  };
}
