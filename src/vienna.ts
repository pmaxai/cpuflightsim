import { nearRunway, onRunway, place, runwayHeight, local, type Airport } from './airports';
import { createBuilder, GROUND, hash, HALF, CELL, sample, SIZE, type Vec3, type World } from './world';

/*
 * Vienna and the eastern Alps, about 154 x 154 km.
 * Heights: Sonny's LiDAR terrain model of Europe (https://sonny.4lima.de), CC BY 4.0.
 * Rivers, lakes and towns: Natural Earth (public domain). See tools/make_terrain.py.
 */
const LAT0 = 47.95, LON0 = 16.25; // as in tools/make_terrain.py
export const at = (lat: number, lon: number): [number, number] =>
  [(lon - LON0) * 111320 * Math.cos((LAT0 * Math.PI) / 180), (lat - LAT0) * 111200];

/** Turns the unzipped data file into heights and cover. */
export interface RealData { height: Float32Array; cover: Uint8Array }
export function decodeTerrain(bytes: Uint8Array): RealData {
  const n = SIZE * SIZE, height = new Float32Array(n), column = new Int32Array(SIZE);
  for (let j = 0; j < SIZE; j++) {
    let sum = 0;
    for (let i = 0; i < SIZE; i++) {
      const k = j * SIZE + i, d = ((bytes[k] | (bytes[n + k] << 8)) << 16) >> 16;
      sum += d;            // along the row
      column[i] += sum;    // and up the rows
      height[k] = column[i];
    }
  }
  return { height, cover: bytes.slice(2 * n, 3 * n) };
}

/** A runway from the positions of its two thresholds; landing from `from` towards `to`. */
function runway(from: [number, number], to: [number, number], width: number): Airport {
  const [x, z] = at(...from), [x1, z1] = at(...to);
  return {
    code: '', name: '', x, z, heading: Math.atan2(x1 - x, z1 - z), length: Math.hypot(x1 - x, z1 - z), width,
    elevation: 0, slope: 0, runways: [0], glide: 3, start: { along: 60, reverse: false },
  };
}

function airports(): Airport[] {
  // Vöslau is approached from the flat south-east and left the same way
  const voslau = runway([47.96183, 16.26583], [47.96733, 16.256], 30);
  Object.assign(voslau, { code: 'LOAV', name: 'Voslau', start: { along: voslau.length - 30, reverse: true } });
  const vienna = runway([48.1198, 16.5782], [48.0886, 16.5913], 60);
  Object.assign(vienna, { code: 'LOWW', name: 'Vienna Schwechat', also: [runway([48.109, 16.5756], [48.1228, 16.5334], 60)] });
  // a short strip in the mountains, 700 m, on a slope
  const [cx, cz] = at(47.7895, 15.3007), heading = (147 * Math.PI) / 180, length = 700;
  const mariazell: Airport = {
    code: 'LOGM', name: 'Mariazell', x: cx - Math.sin(heading) * length / 2, z: cz - Math.cos(heading) * length / 2,
    heading, length, width: 30, elevation: 0, slope: 0, runways: [0], glide: 5, start: { along: 25, reverse: false },
  };
  return [voslau, vienna, mariazell];
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Levels the ground under and around a runway. */
function flatten({ height, cover }: RealData, a: Airport) {
  const margin = 400, side = a.width / 2 + 60;
  const [mx, mz] = place(a, a.length / 2, 0), reach = a.length / 2 + margin + 200;
  for (let j = Math.floor((mz - reach + HALF) / CELL); j <= (mz + reach + HALF) / CELL; j++)
    for (let i = Math.floor((mx - reach + HALF) / CELL); i <= (mx + reach + HALF) / CELL; i++) {
      const p = local(a, i * CELL - HALF, j * CELL - HALF);
      // one cell beyond the paving is fully level, then it blends into the land
      const away = Math.hypot(Math.max(0, -CELL - p.along, p.along - a.length - CELL), Math.max(0, Math.abs(p.across) - side - CELL));
      if (away >= margin) continue;
      const w = smooth(away / margin), k = j * SIZE + i;
      height[k] = runwayHeight(a, p.along) * (1 - w) + height[k] * w;
      cover[k] = 0;
    }
}

const LANDMARKS: [string, number, number, number, number, string[]][] = [
  // name, latitude, longitude, half width, height, colours
  ['Stephansdom', 48.2085, 16.3731, 9, 136, ['#b9ad95', '#9d927d', '#4a6b5a']],
  ['Donauturm', 48.2404, 16.41, 7, 252, ['#c9ced3', '#a7adb4', '#c0392b']],
  ['DC Tower', 48.2322, 16.4132, 22, 220, ['#4b5c6e', '#394858', '#6d8399']],
  ['Millennium Tower', 48.2405, 16.3855, 18, 171, ['#8fa8bd', '#718aa0', '#bcd0e0']],
  ['Riesenrad', 48.2166, 16.3959, 6, 65, ['#c0392b', '#96281b', '#e8e2d0']],
  ['Rathaus', 48.2108, 16.3573, 30, 60, ['#cfc3a8', '#b3a78e', '#8a8070']],
  ['AKH', 48.2206, 16.3470, 45, 85, ['#d5d8dc', '#b4b8bd', '#7f8c8d']],
  ['Bratislava Castle', 48.1421, 17.1, 40, 40, ['#f2efe6', '#d8d5cc', '#b5482f']],
];
const PLACES: [string, number, number][] = [
  ['Wien', 48.2085, 16.3731], ['Bratislava', 48.145, 17.107], ['St. Polten', 48.204, 15.624], ['Wr. Neustadt', 47.813, 16.245],
  ['Eisenstadt', 47.846, 16.525], ['Sopron', 47.685, 16.59], ['Krems', 48.41, 15.61], ['Schneeberg', 47.767, 15.807], ['Semmering', 47.632, 15.828],
];

/** The data is changed in place: give each world its own copy. */
export function createRealWorld(data: RealData): World {
  const fields = airports(), terrain = data;
  const grid = (x: number, z: number) => sample(terrain, x, z, 120);
  const height = data.height;
  for (const a of fields) {
    const all = [a, ...(a.also ?? [])];
    if (a.code === 'LOGM') {
      const [ex, ez] = place(a, a.length, 0);
      a.elevation = grid(a.x, a.z);
      a.slope = Math.max(-0.03, Math.min(0.03, (grid(ex, ez) - a.elevation) / a.length));
    } else {
      // one height for the whole field
      const ends = all.flatMap(r => [grid(r.x, r.z), grid(...place(r, r.length, 0))]);
      const level = ends.reduce((s, h) => s + h, 0) / ends.length;
      for (const r of all) r.elevation = level;
    }
    for (const r of all) flatten(data, r);
  }

  const { faces, boxes, box, runways } = createBuilder();
  runways(fields);
  const [voslau, vienna, mariazell] = fields;
  for (const [, lat, lon, w, h, colors] of LANDMARKS) {
    const [x, z] = at(lat, lon);
    box(x, z, w, h, colors, grid(x, z));
  }
  /** A building beside a runway, given in the airport's coordinates. */
  const beside = (a: Airport, along: number, across: number, w: number, h: number, colors: string[]) => {
    const [x, z] = place(a, along, across);
    box(x, z, w, h, colors, grid(x, z));
  };
  for (let i = 0; i < 3; i++) beside(voslau, 300 + i * 90, 110, 25, 10, ['#b7bcc2', '#959aa0', '#5d6d7e']);
  for (let i = 0; i < 7; i++) beside(vienna, 600 + i * 150, 420, 60, 22, ['#c9d1d9', '#a9b2bc', '#56687a']);
  beside(vienna, 1800, 560, 12, 109, ['#e0ddd2', '#c4c0b4', '#c0392b']); // the tower
  beside(mariazell, 90, 60, 9, 7, ['#8d5a3b', '#6f452d', '#4a2f20']);

  const cell = (x: number, z: number) => {
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? 0 : data.cover[j * SIZE + i];
  };
  const wooded = (i: number, j: number, h: number, slope: number) =>
    h < 1750 && (slope > 0.16 || (h > 250 && hash(i >> 4, j >> 4) < 0.35) || hash(i >> 3, j >> 3) < 0.07);

  // a course over the Vienna Woods, the city and the airport
  const rings = ([[47.945, 16.3, 180], [48.03, 16.25, 300], [48.2, 16.29, 250], [48.228, 16.392, 200], [48.17, 16.47, 200], [48.135, 16.572, 150]] as Vec3[])
    .map(([lat, lon, above]) => {
      const [x, z] = at(lat, lon);
      return { x, y: grid(x, z) + above, z };
    });

  return {
    name: 'Vienna and the eastern Alps', credit: 'Terrain: sonny.4lima.de (CC BY 4.0)', airports: fields, faces, boxes, rings, terrain: { height },
    places: PLACES.map(([name, lat, lon]) => { const [x, z] = at(lat, lon); return { name, x, z }; }),
    heightAt: grid,
    onRunway: (x, z) => onRunway(fields, x, z),
    isWater: (x, z) => cell(x, z) === 1,
    groundKind(i, j, h, slope) {
      const c = data.cover[j * SIZE + i];
      if (c === 1) return GROUND.water;
      if (h > 1950) return GROUND.snow;
      if (h > 1750 || slope > 1.1) return GROUND.rock;
      // blocks of houses, darker ones and parks
      if (c === 2) return [GROUND.town, GROUND.town, GROUND.town2, GROUND.town2, GROUND.sand, GROUND.field3][Math.floor(hash(i >> 1, j >> 1) * 6)];
      return wooded(i, j, h, slope) ? GROUND.forest : 1 + Math.floor(hash(i >> 2, j >> 2) * 3);
    },
    cover(x, z) {
      const c = cell(x, z);
      if (c === 1 || nearRunway(fields, x, z)) return null;
      if (c === 2) return 'house';
      const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
      const h = grid(x, z), slope = Math.hypot(grid(x + 40, z) - grid(x - 40, z), grid(x, z + 40) - grid(x, z - 40)) / 80;
      return wooded(i, j, h, slope) ? 'tree' : null;
    },
    outside: { height: 120, kind: GROUND.field }, peaks: { rock: 1750, snow: 1950 },
  };
}
