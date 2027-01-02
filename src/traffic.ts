/* Other aircraft flying circuits at the airfields. They are only there to be seen. */
import { place, runwayHeight, type Airport } from './airports';
import { setAttitude, type State } from './flight';
import type { World } from './world';

// along the runway (from the landing threshold), across (to the right), height above the runway
type Point = [number, number, number];
const circuit = (length: number, k: number): Point[] => [
  [100, 0, 0], [length * 0.55, 0, 0], [length, 0, 40 * k], [length + 1500 * k, 0, 180 * k], [length + 2200 * k, -700 * k, 250 * k],
  [length + 1500 * k, -1500 * k, 300 * k], [length / 2, -1600 * k, 300 * k], [-1500 * k, -1500 * k, 280 * k], [-2600 * k, -700 * k, 200 * k],
  [-2200 * k, 0, 128 * k], [-900 * k, 0, 62 * k], [-250, 0, 24], [120, 0, 0], [320, 0, 0],
];
/** Who flies where: aircraft, size of the circuit, speed in m/s. */
const WHO: Record<string, [number, number, number]> = {
  LOAV: [0, 0.6, 42], LOWW: [3, 1.6, 80], LOXZ: [7, 1.3, 110], LOWG: [6, 1.2, 85], LOWK: [5, 1, 65],
  LOAN: [0, 0.6, 42], LOLW: [0, 0.6, 42], LOIJ: [0, 0.5, 40], LOKL: [0, 0.5, 40], LOGG: [0, 0.5, 40],
  LOWS: [5, 1, 65], LOWI: [3, 1.3, 75], LOWL: [6, 1.2, 80], LOGM: [1, 0.6, 50], LOIH: [0, 0.5, 40], LOWZ: [0, 0.5, 40], LIPB: [1, 0.6, 55],
  LIPQ: [5, 1, 65], LIPZ: [3, 1.6, 80], LIPV: [0, 0.5, 40],
  LEBL: [3, 1.6, 80], LELL: [0, 0.5, 40], LEGE: [3, 1.2, 70], LFMT: [3, 1.2, 70], LFML: [3, 1.4, 75], LFMN: [3, 1.5, 75], LIMJ: [3, 1.1, 70], LIMF: [3, 1.1, 70], LIML: [3, 1.3, 75], LSGG: [3, 1.6, 80],
  EDDB: [3, 1.6, 80], EDAY: [0, 0.5, 40], EDAZ: [0, 0.5, 40], EDDP: [3, 1.4, 75], EDDC: [3, 1.2, 70], LKPR: [3, 1.5, 75], EDDN: [3, 1.2, 70], EDDM: [3, 1.6, 80],
  LIRF: [3, 1.6, 80], LIRA: [6, 1.2, 80], LIRU: [0, 0.5, 40], LIRQ: [0, 0.5, 40], LIRP: [5, 1, 65], LIPE: [3, 1.3, 75], LIPY: [1, 0.6, 50],
};

/** Smoothly through the points, and round again. */
function along(points: Point[], at: number): Point {
  const n = points.length, i = Math.floor(at), t = at - i;
  const p = (k: number) => points[(i + k + n) % n];
  return [0, 1, 2].map(d => {
    const a = p(-1)[d], b = p(0)[d], c = p(1)[d], e = p(2)[d];
    // straight stretches stay straight where the heights and sides do not change
    const value = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t);
    return d === 1 && b === c && b === 0 ? 0 : d === 2 ? Math.max(0, b === 0 && c === 0 ? 0 : value) : value;
  }) as Point;
}

interface Route { points: Point[]; lengths: number[]; total: number }
const routes = new Map<string, Route>();
function route(a: Airport): Route | null {
  const who = WHO[a.code];
  if (!who) return null;
  let r = routes.get(a.code);
  if (!r) {
    const points = circuit(a.length, who[1]);
    const lengths = points.map((p, i) => {
      const q = points[(i + 1) % points.length];
      return Math.max(1, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    });
    routes.set(a.code, r = { points, lengths, total: lengths.reduce((s, l) => s + l, 0) });
  }
  return r;
}

/** Where the aircraft of this airfield is `time` seconds after the start, as something that can be drawn. */
export function trafficState(world: World, like: State, a: Airport, time: number): State | null {
  const r = route(a);
  if (!r) return null;
  const [plane, , speed] = WHO[a.code];
  const pose = (t: number) => {
    let d = (t * speed + r.total * 0.45) % r.total, i = 0;
    while (d > r.lengths[i]) d -= r.lengths[i++];
    const [u, v, h] = along(r.points, i + d / r.lengths[i]);
    const [x, z] = place(a, u, v);
    // hills in the circuit are flown over
    const y = runwayHeight(a, u) + h + 2;
    return { x, y: h > 40 ? Math.max(y, world.heightAt(x, z) + 60) : y, z, h };
  };
  const now = pose(time), soon = pose(time + 0.5), later = pose(time + 2);
  const yaw = Math.atan2(soon.x - now.x, soon.z - now.z), ahead = Math.hypot(soon.x - now.x, soon.z - now.z);
  const turn = Math.atan2(later.x - soon.x, later.z - soon.z) - yaw;
  const bank = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(turn), Math.cos(turn)) * speed / 9.81 / 1.0));
  const s: State = {
    ...like, plane, x: now.x, y: now.y, z: now.z, airborne: now.h > 1, gear: now.h < 120 ? 1 : 0, flaps: now.h < 100 ? 1 : 0,
    thr: now.h < 1 ? 0.3 : 0.6, afterburner: false, braking: false, elevator: 0, aileron: 0, rudder: 0, airspeed: speed, crashed: false,
  };
  setAttitude(s, yaw, now.h > 1 ? Math.atan2(soon.y - now.y, ahead || 1) + 0.04 : 0, bank);
  return s;
}
