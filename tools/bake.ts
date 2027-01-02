/*
 * Turns the raw grid of tools/make_terrain.py and the descriptions in places/ into the game's
 * data: levels the airports, shapes the ground around the circuit, puts up the buildings, and
 * cuts the result into tiles. Usage (from the repository root): npm run bake -- area.raw
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import austria from '../places/austria.json';
import barcelona from '../places/barcelona.json';
import berlin from '../places/berlin.json';
import italy from '../places/italy.json';
import rome from '../places/rome.json';
import roadSpec from '../places/roads.json';
import south from '../places/south.json';
import southtyrol from '../places/southtyrol.json';
import styria from '../places/styria.json';
import vienna from '../places/vienna.json';
import west from '../places/west.json';
import { local, place, runwayHeight, type Airport } from '../src/airports';
import { airfield, levelled } from '../src/airfield';
import { encodeGrid } from '../src/codec';
import { convergence, project } from '../src/geo';
import type { Meta } from '../src/realworld';
import type { AirportSpec, PlaceSpec } from '../src/spec';
import { CELL, COARSE, createBuilder, TILE } from '../src/world';
import { buildCircuit } from './circuit';
import { landmark, type Built } from './landmarks';
import { packRoutes, type Route } from '../src/roads';
import { parts } from './osmdir';
import { routes } from './roads';
import { streams } from './streams';

const REGIONS = [vienna, styria, west, south, southtyrol, italy, rome, barcelona, berlin] as PlaceSpec[]; // the airports are listed in this order (see src/places.ts)
const OUT = `data/${austria.id}`;

export const at = project;

export interface Grid { height: Float32Array; cover: Uint8Array; i0: number; j0: number; cols: number; rows: number }

const raw = readFileSync(process.argv[2]), end = raw.indexOf(10);
const { i0, j0, cols, rows } = JSON.parse(raw.subarray(0, end).toString());
const n = cols * rows, heights = new Int16Array(raw.buffer.slice(raw.byteOffset + end + 1, raw.byteOffset + end + 1 + 2 * n));
const grid: Grid = { height: Float32Array.from(heights), cover: new Uint8Array(raw.subarray(end + 1 + 2 * n)), i0, j0, cols, rows };
/**
 * What OpenStreetMap says about the ground (tools/fetch_osm.py) takes the place of guesses:
 * cover 1 water, 2 town, 4 forest, 5 farmland, 6 grass, 7 other open land, 8 rock, 9 ice.
 */
if (process.argv[3]) {
  const known = new Uint8Array(cols * rows);
  for (const all of parts(process.argv[3], 'ground.bin.gz')) {
  const at = all.indexOf(10), g = JSON.parse(all.subarray(0, at).toString()) as Grid, cells = all.subarray(at + 1);
  const COVER = [0, 7, 4, 2, 2, 1, 5, 6, 8, 9]; // by the class there
  for (let j = Math.max(j0, g.j0); j < Math.min(j0 + rows, g.j0 + g.rows); j++)
    for (let i = Math.max(i0, g.i0); i < Math.min(i0 + cols, g.i0 + g.cols); i++) {
      const c = cells[(j - g.j0) * g.cols + i - g.i0], k = (j - j0) * cols + i - i0;
      // the sea stays sea, though borders reach out into it: only woods and built land in it count (islands)
      // "open" (1) only says that nothing is mapped: it does not undo water, or what a neighbouring extract knows
      if (c === 1 && (grid.cover[k] === 1 || known[k])) continue;
      if (c > 1) known[k] = 1;
      if (c && !(grid.cover[k] === 10 && !(c >= 2 && c <= 4))) grid.cover[k] = COVER[c];
    }
  }
  // where houses stand there is land, whatever an area of water drawn over them says (Venice and its lagoon)
  const houses = new Uint8Array(cols * rows), built = new Uint16Array(cols * rows); // and the ground they take, m2
  for (const list of parts(process.argv[3], 'buildings.bin.gz')) for (let p = 0; p + 12 <= list.length; p += 12) {
    const [x, z] = project(list.readInt32LE(p + 4) / 1e7, list.readInt32LE(p) / 1e7), i = Math.round(x / CELL) - i0, j = Math.round(z / CELL) - j0;
    if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
    if (houses[j * cols + i] < 3) houses[j * cols + i]++;
    built[j * cols + i] = Math.min(65535, built[j * cols + i] + list[p + 8] * list[p + 9]);
  }
  for (let k = 0; k < houses.length; k++)
    // and where they stand close with nothing mapped round them (the middle of Rome), it is town
    if (houses[k] >= 2 && (grid.cover[k] === 1 || grid.cover[k] === 10) || houses[k] === 3 && grid.cover[k] === 7) {
      grid.cover[k] = 2;
      grid.height[k] = Math.max(1, grid.height[k]);
    }
  // a city of large blocks has few houses to a cell: there the ground they cover around it counts
  for (let j = 1; j < rows - 1; j++)
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i;
      if (grid.cover[k] !== 7 && grid.cover[k] !== 6) continue;
      let area = 0;
      for (let y = -cols; y <= cols; y += cols) area += built[k + y - 1] + built[k + y] + built[k + y + 1];
      if (area > 9 * CELL * CELL * 0.12) grid.cover[k] = 2;
    }
  // ponds, pools and basins would each be a lake of 75 m: only water with water around it counts
  const was = grid.cover.slice();
  for (let j = 1; j < rows - 1; j++)
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i;
      if (was[k] !== 1) continue;
      let beside = 0;
      for (const d of [-cols - 1, -cols, -cols + 1, -1, 1, cols - 1, cols, cols + 1]) if (was[k + d] === 1) beside++;
      if (beside < 3) grid.cover[k] = 7;
    }
}
grid.cover.forEach((c, k) => { if (c === 10) grid.cover[k] = 1; });
const index = (i: number, j: number) => Math.max(0, Math.min(rows - 1, j - j0)) * cols + Math.max(0, Math.min(cols - 1, i - i0));

/** The height of the ground, as the game will draw it. */
const ground = (x: number, z: number) => {
  const fx = x / CELL, fz = z / CELL, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = grid.height;
  const a = h[index(i, j)], b = h[index(i + 1, j)], c = h[index(i, j + 1)], d = h[index(i + 1, j + 1)];
  return u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
};

type LatLon = number[];
function airport(spec: AirportSpec, project: typeof at): Airport {
  const strip = (x: number, z: number, heading: number, length: number): Airport => ({
    code: spec.code, name: spec.name, x, z, heading, length, width: spec.width,
    elevation: 0, slope: 0, runways: [0], glide: spec.glide ?? 3, start: { along: 60, reverse: false },
  });
  const between = ([from, to]: LatLon[]) => {
    const [x, z] = project(from[0], from[1]), [x1, z1] = project(to[0], to[1]);
    return strip(x, z, Math.atan2(x1 - x, z1 - z), Math.hypot(x1 - x, z1 - z));
  };
  let main: Airport;
  if (spec.runway) main = between(spec.runway);
  else {
    const [cx, cz] = project(spec.middle![0], spec.middle![1]), length = spec.length!;
    const heading = (spec.heading! * Math.PI) / 180 - convergence(cx, cz); // given from true north
    main = strip(cx - (Math.sin(heading) * length) / 2, cz - (Math.cos(heading) * length) / 2, heading, length);
  }
  if (spec.takeoffReversed) main.start = { along: main.length - 30, reverse: true };
  else if (spec.sloped) main.start = { along: 25, reverse: false };
  if (spec.also) main.also = spec.also.map(between);
  return main;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Levels the ground under and around a runway. */
function flatten({ height, cover, i0, j0, cols }: Grid, a: Airport) {
  const margin = 400, [left, right] = a.level ?? [-a.width / 2 - 60, a.width / 2 + 60];
  const [mx, mz] = place(a, a.length / 2, 0), reach = a.length / 2 + margin + 500;
  for (let j = Math.floor((mz - reach) / CELL); j <= (mz + reach) / CELL; j++)
    for (let i = Math.floor((mx - reach) / CELL); i <= (mx + reach) / CELL; i++) {
      const p = local(a, i * CELL, j * CELL);
      // one cell beyond the paving is fully level, then it blends into the land
      const away = Math.hypot(Math.max(0, -CELL - p.along, p.along - a.length - CELL), Math.max(0, left - CELL - p.across, p.across - right - CELL));
      if (away >= margin) continue;
      const w = smooth(away / margin), k = (j - j0) * cols + i - i0;
      height[k] = runwayHeight(a, p.along) * (1 - w) + height[k] * w;
      cover[k] = 3; // mown grass
    }
}

// airports: fit them to the land, then level the ground for them
const specs = REGIONS.flatMap(r => r.airports), airports = specs.map(spec => airport(spec, at));
airports.forEach((a, k) => {
  const all = [a, ...(a.also ?? [])];
  if (specs[k].sloped) {
    const [ex, ez] = place(a, a.length, 0);
    a.elevation = ground(a.x, a.z);
    a.slope = Math.max(-0.03, Math.min(0.03, (ground(ex, ez) - a.elevation) / a.length));
  } else {
    // one height for the whole field
    const ends = all.flatMap(r => [ground(r.x, r.z), ground(...place(r, r.length, 0))]);
    const level = Math.round(ends.reduce((s, h) => s + h, 0) / ends.length); // whole metres, as the land is stored
    for (const r of all) r.elevation = level;
  }
  if (specs[k].field) a.level = levelled(a, specs[k].field!);
  for (const r of all) flatten(grid, r);
});

// a sight on an islet too small for the map's cells (Barbana) gets ground to stand on
for (const [, lat, lon] of REGIONS.flatMap(r => r.landmarks)) {
  const [x, z] = at(+lat, +lon), ci = Math.round(x / CELL), cj = Math.round(z / CELL);
  if (grid.cover[index(ci, cj)] !== 1) continue;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      grid.cover[index(i, j)] = 7;
      grid.height[index(i, j)] = Math.max(1, grid.height[index(i, j)]);
    }
}

const { faces, boxes } = createBuilder();
const built: Built = { faces, boxes };
const marks = REGIONS.flatMap(r => r.landmarks).map(([, lat, lon, w, h, style], n) => {
  const [x, z] = at(+lat, +lon);
  landmark(String(style), x, z, +w, +h, ground(x, z), n, built);
  return [x, z] as const;
});
// a church in every town and village, where there is flat ground clear of landmarks and runways
const clear = (x: number, z: number) =>
  marks.every(([mx, mz]) => Math.hypot(x - mx, z - mz) > 450)
  && airports.flatMap(a => [a, ...(a.also ?? [])]).every(a => { const p = local(a, x, z); return p.along < -900 || p.along > a.length + 900 || Math.abs(p.across) > 450; })
  && grid.cover[index(Math.round(x / CELL), Math.round(z / CELL))] !== 1
  && Math.max(Math.abs(ground(x + 30, z) - ground(x - 30, z)), Math.abs(ground(x, z + 30) - ground(x, z - 30))) < 8;
let churches = 0;
for (const [n, [name, lat, lon]] of REGIONS.flatMap(r => r.towns).entries()) {
  // passes and mountains in the list of names are not places
  if (ground(...at(+lat, +lon)) > 1500 || /berg$|Glockner|pass/i.test(String(name)) && ground(...at(+lat, +lon)) > 900) continue;
  const [x0, z0] = at(+lat, +lon);
  for (let k = 0; k < 40; k++) {
    const r = 90 + k * 14, x = x0 + Math.cos(k * 2.4) * r, z = z0 + Math.sin(k * 2.4) * r;
    if (!clear(x, z)) continue;
    landmark('village', x, z, 8, 42 + (n % 4) * 5, ground(x, z), n, built);
    churches++;
    break;
  }
}
airports.forEach((a, k) => {
  const made = airfield(a, specs[k].field, ground);
  faces.push(...made.faces);
  boxes.push(...made.boxes);
});

let track: Meta['track'];
const rings: Meta['rings'] = [];
const laps: Meta['rings'] = [];
for (const region of REGIONS) {
  const circuit = region.circuit && buildCircuit(region.circuit, at, grid, ground);
  if (circuit) {
    faces.push(...circuit.faces);
    boxes.push(...circuit.boxes);
    track = { name: region.circuit!.name, line: circuit.line, lap: circuit.lap.map((p): [number, number, number] => [p.x, p.y, p.z]) };
    // a lap of the circuit, flown through rings
    for (const f of [0.06, 0.2, 0.31, 0.45, 0.62, 0.76, 0.86, 0.985]) {
      const p = circuit.lap[Math.floor(f * circuit.lap.length)];
      laps.push({ x: p.x, y: p.y + 55, z: p.z, heading: p.heading });
    }
  }
}
for (const [lat, lon, above] of REGIONS.flatMap(r => r.rings)) {
  const [x, z] = at(lat, lon);
  rings.push({ x, y: ground(x, z) + above, z, heading: 0 });
}

// with OpenStreetMap, roads and rivers come with the tiles (tools/osm.ts); only the map's main ones are kept here.
// Without it, they are worked out from the heights.
const roads = process.argv[3] ? [] : routes(roadSpec, at, grid, ground, airports, track?.line).concat(streams(grid, ground, airports, track?.line));
const mapRoads = process.argv[3] ? mapLines(process.argv[3]) : undefined;

/** Motorways, railways and rivers, coarsely. */
function mapLines(dir: string): Route[] {
  const out: Route[] = [];
  for (const part of parts(dir, 'lines.json.gz')) for (const line of JSON.parse(part.toString()) as number[][]) {
    const kind = [0, 1, -1, -1, 4][line[0]];
    if (kind < 0) continue;
    const p: number[] = [];
    for (let k = 1; k < line.length; k += 2) {
      const [x, z] = at(line[k + 1] / 1e5, line[k] / 1e5);
      if (!p.length || k + 2 >= line.length || Math.hypot(x - p[p.length - 3], z - p[p.length - 1]) > 250) p.push(Math.round(x), 0, Math.round(z));
    }
    if (p.length > 6 || Math.hypot(p[p.length - 3] - p[0], p[p.length - 1] - p[2]) > 200) out.push({ kind, p });
  }
  return out;
}

const meta: Meta = {
  name: austria.name, credit: austria.credit, i0, j0, cols, rows, rock: austria.rock, snow: austria.snow,
  airports, rings: [...rings, ...laps], boxes, track, roads: packRoutes(roads),
  places: REGIONS.flatMap(r => r.towns).map(([name, lat, lon]) => { const [x, z] = at(+lat, +lon); return { name: String(name), x, z }; }),
};

/** A part of the grid, every step-th cell. Heights are rounded down so that nothing pokes through the track. */
function cut(fromI: number, fromJ: number, wide: number, high: number, step: number, coverAt: number) {
  const height = new Int16Array(wide * high), cover = new Uint8Array(wide * high);
  for (let j = 0; j < high; j++)
    for (let i = 0; i < wide; i++) {
      height[j * wide + i] = Math.floor(grid.height[index(fromI + i * step, fromJ + j * step)] + 0.01);
      cover[j * wide + i] = grid.cover[index(fromI + i * step + coverAt, fromJ + j * step + coverAt)];
    }
  return encodeGrid(height, cover, wide);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let total = 0;
const save = (name: string, bytes: Uint8Array) => {
  const packed = gzipSync(bytes, { level: 9 });
  total += packed.length;
  writeFileSync(`${OUT}/${name}.bin`, packed);
};
const overview = cut(i0, j0, cols / COARSE + 1, rows / COARSE + 1, COARSE, COARSE / 2);
const text = (value: unknown) => Buffer.from(JSON.stringify(value, (_, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
save('base', Buffer.concat([text(meta), Buffer.from('\n'), overview]));
// What is only wanted later is kept out of base.bin, so that starting does not slow down as the map
// grows: the fixed shapes of each tile, and the lines of the big map.
const scenery = new Map<string, typeof faces>();
for (const f of faces) {
  const id = `${Math.floor(f.p[0][0] / (TILE * CELL))}_${Math.floor(f.p[0][2] / (TILE * CELL))}`;
  let list = scenery.get(id);
  if (!list) scenery.set(id, list = []);
  list.push(f);
}
for (const [id, list] of scenery) save(`f_${id}`, text(list));
if (mapRoads) save('lines', text(packRoutes(mapRoads)));
for (let tj = j0 / TILE; tj < (j0 + rows) / TILE; tj++)
  for (let ti = i0 / TILE; ti < (i0 + cols) / TILE; ti++) save(`${ti}_${tj}`, cut(ti * TILE, tj * TILE, TILE + 1, TILE + 1, 1, 0));
console.log(`${OUT}: ${(total / 1e6).toFixed(1)} MB, ${faces.length} faces, ${churches} village churches, ${[...roads, ...mapRoads ?? []].reduce((s, r) => s + r.p.length / 3, 0)} points of road, rail and river`);
