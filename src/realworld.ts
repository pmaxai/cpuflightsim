import type { Airport } from './airports';
import { local, nearRunway, onRunway, runwayHeight } from './airports';
import { decodeGrid } from './codec';
import { CHUNK_SIDE, decodeDetail, squareId, type Detail } from './osm';
import { roadCell, roadCells, roadFaces, unpackRoutes, type Route } from './roads';
import { CELL, COARSE, GROUND, hash, sample, TILE, type Box, type Face, type Ring, type Terrain, type Tile, type World } from './world';

/*
 * A world built from real data. tools/bake.ts does all the shaping beforehand and writes
 * data/<id>/: base.bin with everything that is needed at once, including a coarse overview
 * of the land; per tile the detailed terrain and the fixed shapes on it, fetched as the aircraft
 * gets near; and lines.bin, the main roads and rivers for the big map.
 */
export interface Meta {
  name: string; credit: string;
  i0: number; j0: number; cols: number; rows: number; rock: number; snow: number;
  airports: Airport[]; places: World['places']; rings: Ring[]; boxes: Box[];
  track?: World['track'];
  roads?: Route[];
}
export interface Base { meta: Meta; height: Int16Array; cover: Uint8Array } // the overview

/** base.bin, unzipped: a line of JSON, then the overview. */
export function decodeBase(bytes: Uint8Array): Base {
  const end = bytes.indexOf(10);
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as Meta;
  return { meta, ...decodeGrid(bytes.subarray(end + 1), meta.cols / COARSE + 1) };
}
export const decodeTile = (bytes: Uint8Array): Tile => decodeGrid(bytes, TILE + 1);

export interface RealWorld extends World {
  tiles: Map<string, Tile>;   // the detail that is here, by "ti,tj"
  /** Takes in the lines and buildings of a tile (its heights must be here), or forgets them. */
  detail(ti: number, tj: number, bytes: Uint8Array | null): void;
  /** Takes in the fixed shapes of a tile (its file, unzipped), or forgets them. */
  stand(ti: number, tj: number, bytes: Uint8Array | null): void;
}

export function createRealWorld({ meta, height, cover }: Base): RealWorld {
  const { i0, j0, cols, rows, rock, snow } = meta, wide = cols / COARSE + 1;
  const tiles = new Map<string, Tile>();
  const at = (i: number, j: number) =>
    Math.max(0, Math.min(rows / COARSE, Math.floor((j - j0) / COARSE))) * wide + Math.max(0, Math.min(cols / COARSE, Math.floor((i - i0) / COARSE)));
  const terrain: Terrain = {
    i0, j0, cols, rows,
    tile: (ti, tj) => tiles.get(`${ti},${tj}`),
    coarse: { height: (i, j) => height[at(i, j)], cover: (i, j) => cover[at(i, j)] },
  };
  const coverOf = (i: number, j: number) => {
    const ti = Math.floor(i / TILE), tj = Math.floor(j / TILE), tile = terrain.tile(ti, tj);
    return tile ? tile.cover[(j - tj * TILE) * (TILE + 1) + i - ti * TILE] : cover[at(i, j)];
  };
  const inside = (i: number, j: number) => i >= i0 && j >= j0 && i < i0 + cols && j < j0 + rows;
  const cell = (x: number, z: number) => {
    const i = Math.round(x / CELL), j = Math.round(z / CELL);
    return inside(i, j) ? coverOf(i, j) : 0;
  };
  const ground = (x: number, z: number) => sample(terrain, x, z);
  const runways = meta.airports.flatMap(a => [a, ...(a.also ?? [])]);
  const wooded = (i: number, j: number, h: number, slope: number) =>
    h < rock && (slope > 0.16 || (slope > 0.07 && hash(i >> 4, j >> 4) < 0.5) || hash(i >> 3, j >> 3) < 0.07);
  // nothing grows or is built within reach of a circuit
  const track = new Set<string>();
  for (const [x, z] of meta.track?.line ?? [])
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) track.add(`${Math.floor(x / 40) + i},${Math.floor(z / 40) + j}`);

  const roads = unpackRoutes(meta.roads);
  const busy = roadCells(roads);
  const details = new Map<string, Detail>();
  const detailAt = (x: number, z: number) => details.get(`${Math.floor(x / (TILE * CELL))},${Math.floor(z / (TILE * CELL))}`);
  /** The lines of a tile laid on its ground, in stretches short enough to follow it. */
  function lay(ti: number, tj: number, bytes: Uint8Array): Detail {
    const { lines, start, buildings, x, z } = decodeDetail(bytes, ti, tj);
    const squares = new Map<number, Route[]>(), routes: Route[] = [];
    const high = (px: number, pz: number) => Math.round((Math.max(ground(px, pz), ground(px + 8, pz), ground(px - 8, pz), ground(px, pz + 8), ground(px, pz - 8)) + 0.8) * 10) / 10;
    for (const line of lines) {
      const p: number[] = [];
      let lx = line.p[0], lz = line.p[1], ly = high(lx, lz);
      p.push(lx, ly, lz);
      for (let k = 2; k < line.p.length; k += 2) {
        const bx = line.p[k], bz = line.p[k + 1], ax = lx, az = lz, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 80));
        for (let i = 1; i <= n; i++) {
          const px = ax + ((bx - ax) * i) / n, pz = az + ((bz - az) * i) / n, py = high(px, pz);
          if (!runways.some(a => { const q = local(a, px, pz); return q.along > -60 && q.along < a.length + 60 && Math.abs(q.across) < a.width / 2 + 40; })
            && !track.has(`${Math.floor(px / 40)},${Math.floor(pz / 40)}`)) {
            const id = squareId(Math.floor((px + lx) / 2 / CHUNK_SIDE), Math.floor((pz + lz) / 2 / CHUNK_SIDE));
            let list = squares.get(id);
            if (!list) squares.set(id, list = []);
            list.push({ kind: line.kind, oneway: line.kind === 0, p: [lx, ly, lz, px, py, pz] });
          }
          p.push(px, py, pz);
          lx = px; ly = py; lz = pz;
        }
      }
      routes.push({ kind: line.kind, oneway: line.kind === 0, p });
    }
    return { routes, squares, busy: roadCells(routes), buildings, start, x, z };
  }

  const world: RealWorld = {
    details, scenery: new Map(),
    stand(ti, tj, bytes) {
      if (bytes) world.scenery!.set(`${ti},${tj}`, JSON.parse(new TextDecoder().decode(bytes)) as Face[]);
      else world.scenery!.delete(`${ti},${tj}`);
    },
    detail(ti, tj, bytes) {
      if (bytes) details.set(`${ti},${tj}`, lay(ti, tj, bytes));
      else details.delete(`${ti},${tj}`);
      world.roads = roads.concat(...[...details.values()].map(d => d.routes));
    },
    name: meta.name, credit: meta.credit, track: meta.track, airports: meta.airports, places: meta.places,
    faces: roadFaces(roads), roads, boxes: meta.boxes, rings: meta.rings, terrain, tiles,
    // on a runway, what one stands on is the paving: the stored land is in whole metres, just below it
    heightAt(x, z) {
      for (const a of runways) { // the runway and, beside it, the rest of the field
        const p = local(a, x, z), [left, right] = a.level ?? [-a.width / 2, a.width / 2];
        if (p.along >= -0.5 && p.along <= a.length + 0.5 && p.across >= left && p.across <= right) return runwayHeight(a, p.along);
      }
      return ground(x, z);
    },
    onRunway: (x, z) => onRunway(meta.airports, x, z),
    isWater: (x, z) => cell(x, z) === 1,
    groundKind(i, j, h, slope) {
      const c = coverOf(i, j);
      if (c === 1) return GROUND.water;
      if (h > snow) return GROUND.snow;
      if (h > rock || slope > 1.1) return GROUND.rock;
      // blocks of houses, darker ones and parks
      if (c === 2) return [GROUND.town, GROUND.town, GROUND.town2, GROUND.town2, GROUND.sand, GROUND.field3][Math.floor(hash(i >> 1, j >> 1) * 6)];
      if (c === 4) return GROUND.forest;
      if (c === 8) return GROUND.rock;
      if (c === 9) return GROUND.snow;
      return c !== 3 && (c < 5 ? wooded(i, j, h, slope) : false) ? GROUND.forest : 1 + Math.floor(hash(i >> 2, j >> 2) * 3);
    },
    cover(x, z) {
      const c = cell(x, z);
      if (c === 1 || c === 3 || nearRunway(meta.airports, x, z) || track.has(`${Math.floor(x / 40)},${Math.floor(z / 40)}`) || busy.has(roadCell(Math.floor(x / 40), Math.floor(z / 40)))) return null;
      const here = detailAt(x, z);
      if (here?.busy.has(roadCell(Math.floor(x / 40), Math.floor(z / 40)))) return null;
      if (c === 2) return here ? null : 'house'; // where the real buildings are known, none are made up
      if (c === 4) return 'tree';
      if (c > 4) return null; // mapped as something else than wood
      const slope = Math.hypot(ground(x + 40, z) - ground(x - 40, z), ground(x, z + 40) - ground(x, z - 40)) / 80;
      return wooded(Math.floor(x / CELL), Math.floor(z / CELL), ground(x, z), slope) ? 'tree' : null;
    },
    outside: { height: 200, kind: GROUND.field }, peaks: { rock, snow },
  };
  return world;
}
