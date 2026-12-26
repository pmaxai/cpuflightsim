import { AIRPORTS, local, nearRunway, onRunway, place, runwayHeight, type Airport } from './airports';

export type Vec3 = [number, number, number]; // metres: x east, y up, z north
/** A flat, convex polygon. `bias` lifts decals (runway, river) above the ground in the depth test. */
export interface Face { c: string; p: Vec3[]; bias?: number; shadow?: boolean; near?: number } // near: only drawn this close // shadows darken what is below
export interface Box { x: number; z: number; w: number; h: number }
export interface Ring { x: number; y: number; z: number; heading?: number } // flown through this way
export interface World {
  name: string;
  airports: Airport[];
  places: { name: string; x: number; z: number }[]; // towns, for the map
  /** Ground height above sea level. */
  heightAt(x: number, z: number): number;
  terrain: Terrain;
  faces: Face[];          // buildings, runway and other fixed things
  boxes: Box[];
  rings: Ring[];
  onRunway(x: number, z: number): boolean;
  isWater(x: number, z: number): boolean;
  /** Colour of a ground cell (index into GROUND), from its place, height and slope. */
  groundKind(i: number, j: number, height: number, slope: number): number;
  /** What stands on the ground here: nothing, a tree or a house. */
  cover(x: number, z: number): 'tree' | 'house' | null;
  outside: { height: number; kind: number }; // beyond the edge of a map that has no overview
  peaks: { rock: number; snow: number };     // heights where the map turns grey and white
  credit?: string;                           // whose data the map shows
  track?: { name: string; line: [number, number][] }; // a race circuit, for the map
}

export const GROUND = {
  water: 0, field: 1, field2: 2, field3: 3, rock: 4, snow: 5, sand: 6, forest: 7, town: 8, town2: 9,
};

export const CELL = 75;        // metres between height samples; cell (i, j) is at i * CELL east, j * CELL north
export const TILE = 256;       // cells per side of a terrain tile
export const COARSE = 8;       // the overview holds every 8th sample
export const WATER = -4;

/** (TILE + 1) x (TILE + 1) samples, so neighbours share their edges. */
export interface Tile { height: ArrayLike<number>; cover: ArrayLike<number> } // cover: 0 land, 1 water, 2 town, 3 meadow

export interface Terrain {
  i0: number; j0: number; cols: number; rows: number; // the extent of the map, in cells
  /** A tile in full detail, if it is here. Tile (ti, tj) starts at cell (ti * TILE, tj * TILE). */
  tile(ti: number, tj: number): Tile | undefined;
  /** The whole map at every COARSE-th sample, for what is far away. Without it, tile() always answers. */
  coarse?: { height(i: number, j: number): number; cover(i: number, j: number): number };
}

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

/** Tiles of the fictional world, worked out when first needed. */
function createTerrain(): Terrain {
  const tiles = new Map<string, Tile>();
  return {
    i0: -1024, j0: -1024, cols: 2048, rows: 2048,
    tile(ti, tj) {
      let tile = tiles.get(`${ti},${tj}`);
      if (!tile) {
        const n = TILE + 1, height = new Float32Array(n * n);
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) height[j * n + i] = groundHeight((ti * TILE + i) * CELL, (tj * TILE + j) * CELL);
        tiles.set(`${ti},${tj}`, tile = { height, cover: new Uint8Array(n * n) });
      }
      return tile;
    },
  };
}

/** Height of the ground at (x, z), from the same two triangles per cell that are drawn. */
export function sample(terrain: Terrain, x: number, z: number, beyond = WATER): number {
  const { i0, j0, cols, rows, coarse } = terrain;
  let fx = x / CELL, fz = z / CELL;
  if (fx < i0 || fz < j0 || fx >= i0 + cols || fz >= j0 + rows) {
    if (!coarse) return beyond;
    fx = Math.max(i0, Math.min(i0 + cols - 0.001, fx)); // the land at the edge goes on
    fz = Math.max(j0, Math.min(j0 + rows - 0.001, fz));
  }
  let i = Math.floor(fx), j = Math.floor(fz);
  const ti = Math.floor(i / TILE), tj = Math.floor(j / TILE), tile = terrain.tile(ti, tj);
  let a: number, b: number, c: number, d: number, u: number, v: number;
  if (tile) {
    const n = (j - tj * TILE) * (TILE + 1) + i - ti * TILE, h = tile.height;
    a = h[n]; b = h[n + 1]; c = h[n + TILE + 1]; d = h[n + TILE + 2];
    u = fx - i; v = fz - j;
  } else {
    i = Math.floor(fx / COARSE) * COARSE; j = Math.floor(fz / COARSE) * COARSE;
    a = coarse!.height(i, j); b = coarse!.height(i + COARSE, j); c = coarse!.height(i, j + COARSE); d = coarse!.height(i + COARSE, j + COARSE);
    u = (fx - i) / COARSE; v = (fz - j) / COARSE;
  }
  return u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
}

/** Collects the fixed things of a world: flat decals, runways and buildings. */
export function createBuilder() {
  const faces: Face[] = [], boxes: Box[] = [];
  /** A rectangle in an airport's own coordinates, following the runway's slope. */
  const paint = (a: Airport, from: number, to: number, left: number, right: number, c: string, bias: number) => {
    for (let s = from; s < to; s += 100) { // in pieces, so that the depth test stays accurate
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
  function runways(airports: Airport[]) {
    for (const a of airports.flatMap(a => [a, ...(a.also ?? [])])) {
      const half = a.width / 2;
      for (const o of a.runways) {
        paint(a, 0, a.length, o - half, o + half, '#46484b', 0.004);
        for (let s = 40; s < a.length - 40; s += 80) paint(a, s, s + 40, o - 1.5, o + 1.5, '#eeeeee', 0.006);
        for (const end of [8, a.length - 38])
          for (let k = -3; k <= 3; k += 2) paint(a, end, end + 30, o + (k * a.width) / 9 - 1.5, o + (k * a.width) / 9 + 1.5, '#eeeeee', 0.006);
      }
    }
  }
  return { faces, boxes, box, runways };
}

/** The fictional world. A real-terrain world only has to return the same shape. */
export function createWorld(): World {
  const terrain = createTerrain();
  const { faces, boxes, box, runways } = createBuilder();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const quad = (x0: number, z0: number, x1: number, z1: number, c: string, bias: number) => {
    // cut long strips into pieces so that the depth test stays accurate
    for (let z = z0; z < z1; z += 200)
      faces.push({ c, bias, p: [[x0, 0, z], [x1, 0, z], [x1, 0, Math.min(z + 200, z1)], [x0, 0, Math.min(z + 200, z1)]] });
  };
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

  runways(AIRPORTS);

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

  return {
    name: 'Fictional world', airports: AIRPORTS, places: [], heightAt, terrain, faces, boxes, rings,
    onRunway: (x, z) => onRunway(AIRPORTS, x, z),
    isWater: (x, z) => heightAt(x, z) < -0.5,
    groundKind: (i, j, h) => h < -1 ? GROUND.water : h > 1500 ? GROUND.snow : h > 700 ? GROUND.rock : h < -0.01 ? GROUND.sand : 1 + Math.floor(hash(i >> 2, j >> 2) * 3),
    cover(x, z) {
      const y = heightAt(x, z), valley = x > -1400 && x < 250 && z > -600 && z < 3000, river = x > 1480 && x < 1820 && z > -3500 && z < 4800;
      return y >= 0 && y < 1100 && !valley && !river && !nearRunway(AIRPORTS, x, z) ? 'tree' : null;
    },
    outside: { height: WATER, kind: GROUND.water }, peaks: { rock: 700, snow: 1500 },
  };
}
