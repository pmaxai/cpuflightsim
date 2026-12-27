/*
 * Main roads and railways, found by tools/roads.ts: what lies on the ground, and the traffic on them.
 */
import { hash, type Face, type Vec3 } from './world';

export interface Route { kind: number; p: number[]; oneway?: boolean } // kind 0 motorway, 1 railway, 2 country road, 3 to 5 rivers; p: x, y, z of each point

export const SEEN = [13000, 8000, 4500, 7000, 11000, 15000, 2000];
const WIDTH = [22, 9, 8, 12, 22, 36, 6];
const COLOUR = ['#8a8c8e', '#776658', '#7d7f82', '#41708c', '#3d6b8a', '#3a6786', '#85868a'];
export const isRiver = (r: Route) => r.kind >= 3 && r.kind <= 5;

const point = (r: Route, n: number): Vec3 => [r.p[n * 3], r.p[n * 3 + 1], r.p[n * 3 + 2]];
/** Half the width to the right of the way from a to b. */
function right(a: Vec3, b: Vec3, by: number): [number, number] {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  return [(dz / l) * by, (-dx / l) * by];
}

/**
 * For the download each number is kept as the step from the point before, which packs to less than half.
 * Whole metres east and north, tenths of a metre in height: all in integers, so nothing drifts.
 */
export function packRoutes(routes: Route[]): Route[] {
  return routes.map(({ kind, p }) => {
    const last = [0, 0, 0];
    return { kind, p: p.map((v, n) => { const k = n % 3, u = Math.round(k === 1 ? v * 10 : v), step = u - last[k]; last[k] = u; return step; }) };
  });
}
export function unpackRoutes(routes: Route[] = []): Route[] {
  return routes.map(({ kind, p }) => {
    const last = [0, 0, 0];
    return { kind, p: p.map((step, n) => (n % 3 === 1 ? (last[1] += step) / 10 : (last[n % 3] += step))) };
  });
}

export function roadFaces(routes: Route[]): Face[] {
  const faces: Face[] = [];
  for (const r of routes)
    for (let n = 0; n + 1 < r.p.length / 3; n++) {
      const a = point(r, n), b = point(r, n + 1);
      const strip = (from: number, to: number, c: string, bias: number, near: number) => {
        const [fx, fz] = right(a, b, from), [tx, tz] = right(a, b, to);
        faces.push({ c, bias, near, p: [[a[0] + fx, a[1], a[2] + fz], [b[0] + fx, b[1], b[2] + fz], [b[0] + tx, b[1], b[2] + tz], [a[0] + tx, a[1], a[2] + tz]] });
      };
      const wide = r.oneway ? 12 : WIDTH[r.kind]; // a motorway mapped as two carriageways
      strip(-wide / 2, wide / 2, COLOUR[r.kind], isRiver(r) ? 0.002 : 0.003, SEEN[r.kind]); // roads cross above rivers
      if (r.kind === 0 && !r.oneway) strip(-0.8, 0.8, '#c9ccc4', 0.0045, 1800); // the barrier down the middle
      else if (r.kind === 1) for (const side of [-1.6, 1.6]) strip(side - 0.25, side + 0.25, '#b7bcc2', 0.0045, 900); // rails
    }
  return faces;
}

/** The number of the 40 m cell at a place (whole numbers: a set of them is quick to fill). */
export const roadCell = (i: number, j: number): number => (i + 16384) * 32768 + (j + 16384);

/** Cells of 40 m that a road, railway or river crosses: nothing grows there. */
export function roadCells(routes: Route[]): Set<number> {
  const into = new Set<number>();
  for (const r of routes) {
    const p = r.p, by = isRiver(r) ? 0 : 1; // trees may stand close to a river
    let last = -1;
    for (let n = 0; n + 5 < p.length; n += 3) {
      const x = p[n], z = p[n + 2], dx = p[n + 3] - x, dz = p[n + 5] - z, steps = Math.ceil(Math.hypot(dx, dz) / 30);
      for (let k = 0; k <= steps; k++) {
        const i = Math.floor((x + (dx * k) / steps) / 40), j = Math.floor((z + (dz * k) / steps) / 40), here = roadCell(i, j);
        if (here === last) continue;
        last = here;
        for (let di = -by; di <= by; di++) for (let dj = -by; dj <= by; dj++) into.add(roadCell(i + di, j + dj));
      }
    }
  }
  return into;
}

/* ---------- traffic ---------- */

const SQUARE = 3000;
interface Stretch { route: number; a: Vec3; b: Vec3; from: number; to: number } // from, to: metres along the route
interface Index { squares: Map<string, Stretch[]> }
const indexes = new WeakMap<Route[], Index>();

function indexOf(routes: Route[]): Index {
  let index = indexes.get(routes);
  if (index) return index;
  const squares = new Map<string, Stretch[]>();
  routes.forEach((r, route) => {
    if (isRiver(r)) return; // nothing drives on them
    let from = 0;
    for (let n = 0; n + 1 < r.p.length / 3; n++) {
      const a = point(r, n), b = point(r, n + 1), to = from + Math.hypot(b[0] - a[0], b[2] - a[2]);
      const key = `${Math.floor(a[0] / SQUARE)},${Math.floor(a[2] / SQUARE)}`;
      let list = squares.get(key);
      if (!list) squares.set(key, list = []);
      list.push({ route, a, b, from, to });
      from = to;
    }
  });
  indexes.set(routes, index = { squares });
  return index;
}

const PAINT = ['#d8d8da', '#2b2d31', '#a3262a', '#1d4e89', '#e9e9e4', '#8d9299'];

/** A box on the way, `ahead` of the middle of a stretch's point: long, wide, high and in one colour. */
function vehicle(faces: Face[], at: Vec3, s: number, c: number, long: number, wide: number, high: number, colour: string, roof: string) {
  const p = (r: number, u: number, a: number): Vec3 => [at[0] + r * c + a * s, at[1] + u, at[2] - r * s + a * c];
  const w = wide / 2, l = long / 2;
  for (const side of [-w, w]) faces.push({ c: colour, bias: 0.006, p: [p(side, 0.3, -l), p(side, 0.3, l), p(side, high, l), p(side, high, -l)] });
  for (const end of [-l, l]) faces.push({ c: colour, bias: 0.006, p: [p(-w, 0.3, end), p(w, 0.3, end), p(w, high, end), p(-w, high, end)] });
  faces.push({ c: roof, bias: 0.007, p: [p(-w, high, -l), p(w, high, -l), p(w, high, l), p(-w, high, l)] });
}

/** Most cars, lorries and railway carriages at once: every face of them is sent to every thread each frame. */
export const MOST_VEHICLES = 48;

/** Cars, lorries and trains near the viewer: the nearest of them. */
export function trafficOnRoutes(routes: Route[] | undefined, time: number, x: number, y: number, z: number, night = false): Face[] {
  const faces: Face[] = [];
  if (!routes) return faces;
  const { squares } = indexOf(routes);
  const found: { away: number; faces: () => void }[] = [];
  const ci = Math.floor(x / SQUARE), cj = Math.floor(z / SQUARE);
  // at night their lamps are seen from much further off
  const around = night ? 2 : 1;
  for (let i = ci - around; i <= ci + around; i++)
    for (let j = cj - around; j <= cj + around; j++)
      for (const t of squares.get(`${i},${j}`) ?? []) {
        const rail = routes[t.route].kind === 1;
        // a car further off than this is hardly a dot; on lesser roads none are shown
        const reach = night ? 4000 : rail ? 3000 : 1200;
        if (routes[t.route].kind === 6 || Math.hypot(t.a[0] - x, t.a[1] - y, t.a[2] - z) > reach) continue;
        // on the right of the road each way; a railway has one train now and then
        const oneway = routes[t.route].oneway;
        for (const way of rail ? [t.route % 2 ? 1 : -1] : oneway ? [1] : [1, -1]) {
          const lane = routes[t.route].kind === 2;
          const speed = (rail ? 33 : lane ? 18 : 30) * way, gap = rail ? 9000 : lane ? 700 : 260, cars = rail ? 7 : 1, length = rail ? 26 : 0;
          const lo = t.from - speed * time, hi = t.to - speed * time;
          for (let n = Math.ceil(lo / gap); n * gap < hi + cars * length; n++)
            for (let k = 0; k < cars; k++) {
              const along = n * gap - k * length + speed * time + (rail ? 0 : hash(n, t.route + way) * gap * 0.7);
              if (along < t.from || along >= t.to) continue;
              const f = (along - t.from) / (t.to - t.from);
              const s = (t.b[0] - t.a[0]) / (t.to - t.from), c = (t.b[2] - t.a[2]) / (t.to - t.from);
              const off = rail || oneway ? 0 : way * (lane ? 2 : 5.5);
              const at: Vec3 = [t.a[0] + (t.b[0] - t.a[0]) * f + c * off, t.a[1] + (t.b[1] - t.a[1]) * f, t.a[2] + (t.b[2] - t.a[2]) * f - s * off];
              found.push({ away: Math.hypot(at[0] - x, at[1] - y, at[2] - z), faces: () => {
                const pick = hash(n, t.route * 7 + way + 3);
                if (night) {
                  // head lamps to the front, red to the back; nothing else is seen of them
                  const lamp = (u: number, colour: string) => faces.push({ c: colour, glow: true, bias: 0.008, p: [[at[0] + s * u - c * 0.9, at[1] + 1, at[2] + c * u + s * 0.9], [at[0] + s * u + c * 0.9, at[1] + 1, at[2] + c * u - s * 0.9], [at[0] + s * u + c * 0.9, at[1] + 1.8, at[2] + c * u - s * 0.9], [at[0] + s * u - c * 0.9, at[1] + 1.8, at[2] + c * u + s * 0.9]] });
                  if (rail) lamp(way * 12, k === 0 ? '#fff4c0' : '#e8d890');
                  else { lamp(way * 2.6, '#fff4c0'); lamp(-way * 2.6, '#ff2a1a'); }
                } else if (rail) vehicle(faces, at, s, c, 24, 3.2, 4, k === 0 ? '#b3202a' : '#d9dadc', '#7d8188');
                else if (pick > (lane ? 0.93 : 0.78)) vehicle(faces, at, s, c, 16, 3, 4, PAINT[Math.floor(pick * 40) % PAINT.length], '#e4e4e0');
                else vehicle(faces, at, s, c, 5, 2.2, 1.6, PAINT[Math.floor(pick * 60) % PAINT.length], '#9aa3ad');
              } });
            }
        }
      }
  for (const v of found.sort((p, q) => p.away - q.away).slice(0, night ? MOST_VEHICLES * 2 : MOST_VEHICLES)) v.faces();
  return faces;
}
