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

export const CELL = 60;        // metres between height samples
export const SIZE = 1025;      // samples per side: about 61 km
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

/** 0 on the plain around the airport, rising to 1 where the hills are at full height. */
function wildness(x: number, z: number): number {
  const d = Math.hypot(Math.max(0, Math.abs(x - 400) - 2600), Math.max(0, Math.abs(z - 500) - 3800));
  return smooth(Math.min(1, d / 3500));
}

function createTerrain(): Terrain {
  const height = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF;
      const n = noise(i / 60, j / 60) * 0.65 + noise(i / 19, j / 19) * 0.25 + noise(i / 6, j / 6) * 0.1;
      const hills = n < 0.36 ? WATER : Math.max(0, n - 0.42) * 2100;
      const w = wildness(x, z);
      height[j * SIZE + i] = hills < 0 ? (w > 0.5 ? WATER : 0) : hills * w;
    }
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

  // fields
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 6000 + 400, z = (rnd() - 0.5) * 8000 + 500, s = 100 + rnd() * 300;
    quad(x, z, x + s, z + s, ['#4f8a3c', '#8aa04a', '#b3a055', '#3f7436'][i % 4], 0.001 + (i % 40) * 0.00002);
  }
  quad(1500, -3500, 1800, 4800, '#346ea8', 0.003);
  quad(-30, -100, 30, 3000, '#46484b', 0.004);
  for (let z = -60; z < 2960; z += 80) quad(-1.5, z, 1.5, z + 40, '#eeeeee', 0.006);

  function box(x: number, z: number, w: number, h: number, colors: string[]) {
    const base: Vec3[] = [[x - w, 0, z - w], [x + w, 0, z - w], [x + w, 0, z + w], [x - w, 0, z + w]];
    const up = (p: Vec3): Vec3 => [p[0], h, p[2]];
    base.forEach((p, i) => {
      const q = base[(i + 1) % 4];
      faces.push({ c: colors[p[0] === q[0] ? 1 : 0], p: [p, q, up(q), up(p)] });
    });
    faces.push({ c: colors[2], p: base.map(up) });
    boxes.push({ x, z, w, h });
  }
  for (let i = 0; i < 90; i++) {
    const x = -1300 + rnd() * 1000, z = 1800 + rnd() * 1100, w = 15 + rnd() * 20, h = 20 + rnd() * 100;
    box(x, z, w, h, [['#a9b2bc', '#8b95a0', '#d0d7de'], ['#c2a58c', '#a68b74', '#dcc6b2'], ['#8fa8bd', '#718aa0', '#bcd0e0']][i % 3]);
  }
  box(90, 200, 12, 35, ['#d8d0c0', '#b8b0a0', '#c0392b']);
  for (let i = 0; i < 4; i++) box(110, 420 + i * 90, 30, 14, ['#b7bcc2', '#959aa0', '#5d6d7e']); // hangars

  const heightAt = (x: number, z: number) => sample(terrain, x, z);
  const rings = ([[0, 130, 2400], [600, 220, 3900], [2600, 320, 2000], [2400, 300, -600], [0, 200, -2200], [0, 60, -900]] as Vec3[])
    .map(([x, y, z]) => ({ x, y: Math.max(y, heightAt(x, z) + 80), z }));

  return { heightAt, terrain, faces, boxes, rings, onRunway: (x, z) => Math.abs(x) < 30 && z > -100 && z < 3000 };
}
