import { local, nearRunway, onRunway, place, runwayHeight, type Airport } from './airports';
import { buildCircuit, type CircuitSpec } from './circuit';
import { createBuilder, GROUND, hash, HALF, CELL, sample, SIZE, type World } from './world';

/*
 * A world built from real data. What is special about one place is in places/<id>.json,
 * its heights, water and towns in data/<id>.bin, made by tools/make_terrain.py.
 */
type LatLon = number[];
export interface AirportSpec {
  code: string; name: string; note: string; width: number;
  short?: boolean;              // not for the jets
  runway?: LatLon[];            // the two thresholds: landing from the first towards the second
  middle?: LatLon; heading?: number; length?: number; // or: centre, direction in degrees, metres
  also?: LatLon[][];            // further runways
  sloped?: boolean;             // follows the land instead of being level
  takeoffReversed?: boolean;    // start at the far end, facing back
  glide?: number;
  buildings?: (number | string)[][]; // along, across, half width, height, style
}
export interface PlaceSpec {
  id: string; name: string; about: string; credit: string;
  center: number[];             // latitude and longitude of the middle of the map
  rock: number; snow: number;   // heights where bare rock and snow begin
  outside: number;              // height of the flat land beyond the map
  airports: AirportSpec[];
  landmarks: (string | number)[][]; // name, latitude, longitude, half width, height, style
  towns: (string | number)[][];     // name, latitude, longitude
  rings: number[][];                // latitude, longitude, height above ground
  circuit?: CircuitSpec;
  builtup?: number[][]; lakes?: number[][]; // only used by tools/make_terrain.py
}

const STYLES: Record<string, string[]> = {
  church: ['#b9ad95', '#9d927d', '#4a6b5a'], tower: ['#e0ddd2', '#c4c0b4', '#c0392b'], glass: ['#6f879d', '#566b80', '#a9bfd3'],
  red: ['#c0392b', '#96281b', '#e8e2d0'], terminal: ['#c9d1d9', '#a9b2bc', '#56687a'], castle: ['#f2efe6', '#d8d5cc', '#b5482f'],
  hangar: ['#b7bcc2', '#959aa0', '#5d6d7e'], hut: ['#8d5a3b', '#6f452d', '#4a2f20'],
};

/** Metres east and north of the middle of the map (the same formula as in the Python tool). */
export const projection = ([lat0, lon0]: number[]) => (lat: number, lon: number): [number, number] =>
  [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 111200];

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

function airport(spec: AirportSpec, at: ReturnType<typeof projection>): Airport {
  const strip = (x: number, z: number, heading: number, length: number): Airport => ({
    code: spec.code, name: spec.name, x, z, heading, length, width: spec.width,
    elevation: 0, slope: 0, runways: [0], glide: spec.glide ?? 3, start: { along: 60, reverse: false },
  });
  const between = ([from, to]: LatLon[]) => {
    const [x, z] = at(from[0], from[1]), [x1, z1] = at(to[0], to[1]);
    return strip(x, z, Math.atan2(x1 - x, z1 - z), Math.hypot(x1 - x, z1 - z));
  };
  let main: Airport;
  if (spec.runway) main = between(spec.runway);
  else {
    const [cx, cz] = at(spec.middle![0], spec.middle![1]), heading = (spec.heading! * Math.PI) / 180, length = spec.length!;
    main = strip(cx - (Math.sin(heading) * length) / 2, cz - (Math.cos(heading) * length) / 2, heading, length);
  }
  if (spec.takeoffReversed) main.start = { along: main.length - 30, reverse: true };
  else if (spec.sloped) main.start = { along: 25, reverse: false };
  if (spec.also) main.also = spec.also.map(between);
  return main;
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

/** The data is changed in place: give each world its own copy. */
export function createRealWorld(place_: PlaceSpec, data: RealData): World {
  const at = projection(place_.center);
  const fields = place_.airports.map(spec => airport(spec, at)), terrain = data;
  const grid = (x: number, z: number) => sample(terrain, x, z, place_.outside);
  const height = data.height;
  fields.forEach((a, n) => {
    const all = [a, ...(a.also ?? [])];
    if (place_.airports[n].sloped) {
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
  });

  const { faces, boxes, box, runways } = createBuilder();
  runways(fields);
  for (const [, lat, lon, w, h, style] of place_.landmarks) {
    const [x, z] = at(+lat, +lon);
    box(x, z, +w, +h, STYLES[style], grid(x, z));
  }
  fields.forEach((a, n) => {
    for (const [along, across, w, h, style] of place_.airports[n].buildings ?? []) {
      const [x, z] = place(a, +along, +across);
      box(x, z, +w, +h, STYLES[style], grid(x, z));
    }
  });

  const circuit = place_.circuit && buildCircuit(place_.circuit, at, height, data.cover, grid);
  if (circuit) {
    faces.push(...circuit.faces);
    boxes.push(...circuit.boxes);
  }

  const cell = (x: number, z: number) => {
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? 0 : data.cover[j * SIZE + i];
  };
  const wooded = (i: number, j: number, h: number, slope: number) =>
    h < place_.rock && (slope > 0.16 || (slope > 0.07 && hash(i >> 4, j >> 4) < 0.5) || hash(i >> 3, j >> 3) < 0.07);

  const rings = place_.rings.map(([lat, lon, above]) => {
    const [x, z] = at(lat, lon);
    return { x, y: grid(x, z) + above, z, heading: 0 };
  });
  // a lap of the circuit, flown through rings
  if (circuit)
    for (const f of [0.06, 0.2, 0.31, 0.45, 0.62, 0.76, 0.86, 0.985]) {
      const p = circuit.lap[Math.floor(f * circuit.lap.length)];
      rings.push({ x: p.x, y: p.y + 55, z: p.z, heading: p.heading });
    }

  return {
    name: place_.name, credit: place_.credit, track: circuit && { name: place_.circuit!.name, line: circuit.line }, airports: fields, faces, boxes, rings, terrain: { height },
    places: place_.towns.map(([name, lat, lon]) => { const [x, z] = at(+lat, +lon); return { name: String(name), x, z }; }),
    heightAt: grid,
    onRunway: (x, z) => onRunway(fields, x, z),
    isWater: (x, z) => cell(x, z) === 1,
    groundKind(i, j, h, slope) {
      const c = data.cover[j * SIZE + i];
      if (c === 1) return GROUND.water;
      if (h > place_.snow) return GROUND.snow;
      if (h > place_.rock || slope > 1.1) return GROUND.rock;
      // blocks of houses, darker ones and parks
      if (c === 2) return [GROUND.town, GROUND.town, GROUND.town2, GROUND.town2, GROUND.sand, GROUND.field3][Math.floor(hash(i >> 1, j >> 1) * 6)];
      return c !== 3 && wooded(i, j, h, slope) ? GROUND.forest : 1 + Math.floor(hash(i >> 2, j >> 2) * 3);
    },
    cover(x, z) {
      const c = cell(x, z);
      if (c === 1 || c === 3 || nearRunway(fields, x, z) || circuit?.near(x, z)) return null;
      if (c === 2) return 'house';
      const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
      const h = grid(x, z), slope = Math.hypot(grid(x + 40, z) - grid(x - 40, z), grid(x, z + 40) - grid(x, z - 40)) / 80;
      return wooded(i, j, h, slope) ? 'tree' : null;
    },
    outside: { height: place_.outside, kind: GROUND.field }, peaks: { rock: place_.rock, snow: place_.snow },
  };
}
