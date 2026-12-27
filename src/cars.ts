/* Race cars lapping the circuit: braking into the corners, pulling away out of them. */
import { hash, type Face, type Vec3, type World } from './world';

const COUNT = 20, TOP = 85, GRIP = 30, BRAKES = 35, POWER = 14; // m/s, m/s²
const COLOURS = ['#d8232a', '#1546a0', '#f2a900', '#0a8f5b', '#e8e8e8', '#222428', '#ff6a13'];

interface Lap { points: [number, number, number][]; time: number[]; total: number }
const laps = new WeakMap<object, Lap>();

/** How long after the start line each point of the lap is reached. */
export function timed(points: [number, number, number][]): Lap {
  const n = points.length, at = (i: number) => points[((i % n) + n) % n];
  const gap = points.map((p, i) => Math.hypot(at(i + 1)[0] - p[0], at(i + 1)[2] - p[2]));
  const heading = points.map((_, i) => Math.atan2(at(i + 1)[0] - at(i - 1)[0], at(i + 1)[2] - at(i - 1)[2]));
  const speed = points.map((_, i) => {
    const d = heading[(i + 2) % n] - heading[(i - 2 + n) % n];
    const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / (4 * (gap[i] || 1));
    return Math.min(TOP, Math.sqrt(GRIP / Math.max(turn, 1e-6)));
  });
  // cars cannot slow or gain speed at once: twice round, backwards and forwards
  for (let k = 2 * n; k >= 0; k--) speed[k % n] = Math.min(speed[k % n], Math.sqrt(speed[(k + 1) % n] ** 2 + 2 * BRAKES * gap[k % n]));
  for (let k = 0; k <= 2 * n; k++) speed[(k + 1) % n] = Math.min(speed[(k + 1) % n], Math.sqrt(speed[k % n] ** 2 + 2 * POWER * gap[k % n]));
  const time = [0];
  for (let i = 0; i < n; i++) time.push(time[i] + gap[i] / Math.max(5, (speed[i] + speed[(i + 1) % n]) / 2));
  return { points, time, total: time[n] };
}

/** Where a car is, and which way it points, `t` seconds after crossing the line. */
export function onLap(lap: Lap, t: number): { pos: [number, number, number]; heading: number } {
  const u = ((t % lap.total) + lap.total) % lap.total, n = lap.points.length;
  let low = 0, high = n;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (lap.time[mid] <= u) low = mid; else high = mid;
  }
  const a = lap.points[low], b = lap.points[(low + 1) % n], f = (u - lap.time[low]) / (lap.time[low + 1] - lap.time[low] || 1);
  return { pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], heading: Math.atan2(b[0] - a[0], b[2] - a[2]) };
}

/** The cars, if the viewer is near enough to see them. */
export function carFaces(world: World, time: number, x: number, z: number): Face[] {
  const track = world.track;
  if (!track?.lap || Math.hypot(track.lap[0][0] - x, track.lap[0][2] - z) > 3500) return [];
  let lap = laps.get(track);
  if (!lap) laps.set(track, lap = timed(track.lap));
  const faces: Face[] = [];
  for (let n = 0; n < COUNT; n++) {
    // the quicker ones gain on the others, so the order keeps changing
    const { pos, heading } = onLap(lap, time * (0.95 + 0.05 * hash(n, 3)) + n * (lap.total / COUNT) + hash(n, 5) * 2);
    const s = Math.sin(heading), c = Math.cos(heading), side = (n % 2 ? 1 : -1) * 1.8;
    const at = (right: number, up: number, ahead: number): Vec3 => { // a little larger than life, to be seen from above
      const r = right * 1.35 + side, a = ahead * 1.35;
      return [pos[0] + r * c + a * s, pos[1] + up * 1.35, pos[2] - r * s + a * c];
    };
    const face = (colour: string, ...p: Vec3[]) => faces.push({ c: colour, bias: 0.006, p });
    const body = COLOURS[n % COLOURS.length];
    // nose to tail: a wedge of a body, wide wheels, two wings
    face(body, at(-0.35, 0.55, 2.8), at(0.35, 0.55, 2.8), at(0.8, 0.9, -1.8), at(-0.8, 0.9, -1.8));
    for (const x of [-1, 1]) {
      face(body, at(x * 0.35, 0.25, 2.8), at(x * 0.35, 0.55, 2.8), at(x * 0.8, 0.9, -1.8), at(x * 0.8, 0.25, -1.8));
      for (const along of [1.6, -1.5]) face('#17181a', at(x * 1.15, 0.05, along - 0.5), at(x * 1.15, 0.05, along + 0.5), at(x * 1.15, 0.8, along + 0.4), at(x * 1.15, 0.8, along - 0.4));
      for (const along of [1.6, -1.5]) face('#26282b', at(x * 0.7, 0.8, along - 0.4), at(x * 1.15, 0.8, along - 0.4), at(x * 1.15, 0.8, along + 0.4), at(x * 0.7, 0.8, along + 0.4));
    }
    face('#e8e8e8', at(-1.2, 0.2, 3.1), at(1.2, 0.2, 3.1), at(1.2, 0.25, 2.5), at(-1.2, 0.25, 2.5));
    face(body, at(-1.0, 1.15, -2.0), at(1.0, 1.15, -2.0), at(1.0, 1.15, -2.6), at(-1.0, 1.15, -2.6));
    face('#f4f4f4', at(-0.25, 1.05, -0.2), at(0.25, 1.05, -0.2), at(0.25, 1.05, 0.4), at(-0.25, 1.05, 0.4));
  }
  return faces;
}
