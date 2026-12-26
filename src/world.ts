import { AIRPORTS, local, onRunway, place, runwayHeight, type Airport } from './airports';

export type Vec3 = [number, number, number]; // metres: x east, y up, z north
/** A flat, convex polygon. `bias` lifts decals (runway, river) above the ground in the depth test. */
export interface Face { c: string; p: Vec3[]; bias?: number; shadow?: boolean } // shadows darken what is below
export interface Box { x: number; z: number; w: number; h: number }
export interface Ring { x: number; y: number; z: number }
export interface World {
  /** Ground height; the airport plain is 0, water is below 0. */
  heightAt(x: number, z: number): number;
  terrain: Terrain | null;
  faces: Face[];          // buildings, runway and other fixed things
  boxes: Box[];
  rings: Ring[];
  onRunway(x: number, z: number): boolean;
}

export const CELL = 75;        // metres between height samples
export const SIZE = 2049;      // samples per side: about 154 km
export const HALF = ((SIZE - 1) * CELL) / 2;
export const WATER = -4;
export interface Terrain { height: Float32Array }

export const hash = (x: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), tx = smooth(x - ix), tz = smooth(z - iz);
  const a = hash(ix, iz) + (hash(ix + 1, iz) - hash(ix, iz)) * tx;
  const b = hash(ix, iz + 1) + (hash(ix + 1, iz + 1) - hash(ix, iz + 1)) * tx;
  return a + (b - a) * tz;
}

const ramp = (d: number, over: number) => smooth(Math.max(0, Math.min(1, d / over)));
/** Distance outside a rectangle aligned with an airport's runway. */
function outside(a: Airport, x: number, z: number, from: number, to: number, halfWidth: number) {
  const p = local(a, x, z);
  return Math.hypot(Math.max(0, from - p.along, p.along - to), Math.max(0, Math.abs(p.across - a.runways[a.runways.length - 1] / 2) - halfWidth));
}

function groundHeight(x: number, z: number): number {
  const n = noise(x / 3600, z / 3600) * 0.65 + noise(x / 1140, z / 1140) * 0.25 + noise(x / 360, z / 360) * 0.1;
  let h = n < 0.36 ? WATER : Math.max(0, n - 0.42) * 2100;
  const [valley, coast, mountain] = AIRPORTS;

  // high mountains around the strip
  const massif = smooth(Math.max(0, 1 - Math.hypot(x - mountain.x, z - mountain.z) / 17000));
  if (massif > 0) h = Math.max(0, h) + massif * (500 + noise(x / 2300, z / 2300) * 1900);

  // flat land around the lowland airports, long enough for an airliner's approach
  for (const [a, from, to, half, blend] of [[valley, -3800, 6500, 2600, 3500], [coast, -18000, 22000, 1800, 4000]] as const) {
    const w = ramp(outside(a, x, z, from, to, half), blend);
    if (h < 0) h = w > 0.5 ? h : 0;
    else h *= w;
  }

  // open sea to the south
  if (z < -27000 + (noise(x / 6000, 3) - 0.5) * 5000) return WATER;

  // the mountain strip: a clear valley to the south, and a sloping pad
  const p = local(mountain, x, z);
  if (p.along < 0 && p.along > -16000) {
    const cap = mountain.elevation + Math.max(0, -p.along - 300) * 0.028;
    const w = ramp(Math.abs(p.across) - 500, 1800);
    h = Math.min(h, cap) * (1 - w) + h * w;
  }
  const pad = ramp(outside(mountain, x, z, -200, mountain.length + 150, 170), 900);
  if (pad < 1) h = runwayHeight(mountain, p.along) * (1 - pad) + h * pad;
  return h;
}

function createTerrain(): Terrain {
  const height = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) height[j * SIZE + i] = groundHeight(i * CELL - HALF, j * CELL - HALF);
  return { height };
}

function sample({ height }: Terrain, x: number, z: number): number {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= SIZE - 1 || j >= SIZE - 1) return WATER; // open sea all round
  const u = fx - i, v = fz - j, n = j * SIZE + i;
  const a = height[n], d = height[n + SIZE + 1];
  // the same two triangles per cell that are drawn
  return u > v
    ? a + (height[n + 1] - a) * u + (d - height[n + 1]) * v
    : a + (d - height[n + SIZE]) * u + (height[n + SIZE] - a) * v;
}

/** The fictional world. A real-terrain world only has to return the same shape. */
export function createWorld(): World {
  const terrain = createTerrain();
  const faces: Face[] = [], boxes: Box[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const quad = (x0: number, z0: number, x1: number, z1: number, c: string, bias: number) => {
    // cut long strips into pieces so that the depth test stays accurate
    for (let z = z0; z < z1; z += 200)
      faces.push({ c, bias, p: [[x0, 0, z], [x1, 0, z], [x1, 0, Math.min(z + 200, z1)], [x0, 0, Math.min(z + 200, z1)]] });
  };
  /** A rectangle in an airport's own coordinates, following the runway's slope. */
  const paint = (a: Airport, from: number, to: number, left: number, right: number, c: string, bias: number) => {
    for (let s = from; s < to; s += 100) {
      const e = Math.min(to, s + 100);
      const at = (along: number, across: number): Vec3 => {
        const [x, z] = place(a, along, across);
        return [x, runwayHeight(a, along), z];
      };
      faces.push({ c, bias, p: [at(s, left), at(s, right), at(e, right), at(e, left)] });
    }
  };
  function box(x: number, z: number, w: number, h: number, colors: string[], base0 = 0) {
    const base: Vec3[] = [[x - w, base0, z - w], [x + w, base0, z - w], [x + w, base0, z + w], [x - w, base0, z + w]];
    const up = (p: Vec3): Vec3 => [p[0], base0 + h, p[2]];
    base.forEach((p, i) => {
      const q = base[(i + 1) % 4];
      faces.push({ c: colors[p[0] === q[0] ? 1 : 0], p: [p, q, up(q), up(p)] });
    });
    faces.push({ c: colors[2], p: base.map(up) });
    boxes.push({ x, z, w, h: base0 + h });
  }
  const WALLS = [['#a9b2bc', '#8b95a0', '#d0d7de'], ['#c2a58c', '#a68b74', '#dcc6b2'], ['#8fa8bd', '#718aa0', '#bcd0e0']];
  const town = (cx: number, cz: number, spread: number, count: number, tallest: number) => {
    for (let i = 0; i < count; i++)
      box(cx + (rnd() - 0.5) * spread, cz + (rnd() - 0.5) * spread, 15 + rnd() * 20, 20 + rnd() * tallest, WALLS[i % 3]);
  };

  // fields around the two lowland airports
  for (const [cx, cz] of [[400, 500], [40000, -19000]])
    for (let i = 0; i < 260; i++) {
      const x = cx + (rnd() - 0.5) * 6000, z = cz + (rnd() - 0.5) * 8000, s = 100 + rnd() * 300;
      quad(x, z, x + s, z + s, ['#4f8a3c', '#8aa04a', '#b3a055', '#3f7436'][i % 4], 0.001 + (i % 40) * 0.00002);
    }
  quad(1500, -3500, 1800, 4800, '#346ea8', 0.003);

  for (const a of AIRPORTS) {
    const half = a.width / 2;
    for (const o of a.runways) {
      paint(a, 0, a.length, o - half, o + half, '#46484b', 0.004);
      for (let s = 40; s < a.length - 40; s += 80) paint(a, s, s + 40, o - 1.5, o + 1.5, '#eeeeee', 0.006);
      for (const end of [8, a.length - 38])
        for (let k = -3; k <= 3; k += 2) paint(a, end, end + 30, o + (k * a.width) / 9 - 1.5, o + (k * a.width) / 9 + 1.5, '#eeeeee', 0.006);
    }
  }

  town(-800, 2350, 1000, 90, 100);
  box(90, 200, 12, 35, ['#d8d0c0', '#b8b0a0', '#c0392b']);
  for (let i = 0; i < 4; i++) box(110, 420 + i * 90, 30, 14, ['#b7bcc2', '#959aa0', '#5d6d7e']); // hangars

  // Coast International: terminal north of the runways, tower, and a city behind
  for (let i = 0; i < 6; i++) box(39000 + i * 170, -19780, 70, 22, ['#c9d1d9', '#a9b2bc', '#56687a']);
  box(40200, -19700, 14, 80, ['#e0ddd2', '#c4c0b4', '#c0392b']);
  town(42000, -15500, 2600, 160, 160);
  // the mountain strip has one hut
  const mountain = AIRPORTS[2];
  box(mountain.x + 60, mountain.z + 640, 9, 8, ['#8d5a3b', '#6f452d', '#4a2f20'], runwayHeight(mountain, 640));

  const heightAt = (x: number, z: number) => sample(terrain, x, z);
  const rings = ([[0, 130, 2400], [600, 220, 3900], [2600, 320, 2000], [2400, 300, -600], [0, 200, -2200], [0, 60, -900]] as Vec3[])
    .map(([x, y, z]) => ({ x, y: Math.max(y, heightAt(x, z) + 80), z }));

  return { heightAt, terrain, faces, boxes, rings, onRunway };
}
