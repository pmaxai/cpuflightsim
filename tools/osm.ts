/*
 * Cuts the OpenStreetMap data of the branch "mapdata" into one file per terrain tile (format:
 * src/osm.ts), in data/austria-osm/. Usage (from the repository root): npm run osm -- DIR
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { project } from '../src/geo';
import { parts } from './osmdir';
import { BUILDING, CHUNK_SIDE, MARGIN, SIDE, STEP } from '../src/osm';

const dir = process.argv[2], OUT = 'data/austria-osm';
/** kind in the download: motorway, railway, main road, lesser road, river; in the game: see src/roads.ts */
const KIND = [0, 1, 2, 6, 4];

// buildings: four numbers each (x, z, length and width, turn and levels), flat, to stay small in memory
interface Tile { lines: { kind: number; p: number[] }[]; buildings: number[][] }
const tiles = new Map<string, Tile>();
const tileAt = (x: number, z: number) => {
  const id = `${Math.floor(x / SIDE)}_${Math.floor(z / SIDE)}`;
  let t = tiles.get(id);
  if (!t) tiles.set(id, t = { lines: [], buildings: Array.from({ length: 256 }, () => []) });
  return t;
};

for (const part of parts(dir, 'lines.json.gz')) for (const line of JSON.parse(part.toString()) as number[][]) {
  const kind = KIND[line[0]];
  const points: [number, number][] = [];
  for (let k = 1; k < line.length; k += 2) {
    const [x, z] = project(line[k + 1] / 1e5, line[k] / 1e5);
    const last = points[points.length - 1];
    if (last) { // no stretch longer than 500 m, so that none reaches far out of its tile
      const n = Math.ceil(Math.hypot(x - last[0], z - last[1]) / 500), [ax, az] = last;
      for (let i = 1; i < n; i++) points.push([ax + ((x - ax) * i) / n, az + ((z - az) * i) / n]);
    }
    points.push([x, z]);
  }
  let run: { kind: number; p: number[] } | undefined, owner: Tile | undefined;
  for (let n = 0; n + 1 < points.length; n++) {
    const a = points[n], b = points[n + 1], t = tileAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    if (t !== owner || !run || run.p.length >= 2 * 60000) {
      owner = t;
      t.lines.push(run = { kind, p: [...a] });
    }
    run.p.push(...b);
  }
}

for (const all of parts(dir, 'buildings.bin.gz')) for (let at = 0; at + 12 <= all.length; at += 12) {
  const [x, z] = project(all.readInt32LE(at + 4) / 1e7, all.readInt32LE(at) / 1e7);
  const ti = Math.floor(x / SIDE), tj = Math.floor(z / SIDE);
  const chunk = Math.floor((z - tj * SIDE) / CHUNK_SIDE) * 16 + Math.floor((x - ti * SIDE) / CHUNK_SIDE);
  tileAt(x, z).buildings[chunk].push(x, z, all[at + 8] * 256 + all[at + 9], all[at + 10] * 256 + all[at + 11]);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let total = 0, buildings = 0;
for (const [id, t] of tiles) {
  const [ti, tj] = id.split('_').map(Number);
  const u = (x: number, corner: number) => Math.max(0, Math.min(65535, Math.round((x - corner + MARGIN) / STEP)));
  // the outlines of neighbouring extracts overlap: a building of both is taken once
  const chunks = t.buildings.map(flat => {
    const seen = new Set<string>(), list: number[][] = [];
    for (let k = 0; k < flat.length; k += 4) {
      const key = `${flat[k]},${flat[k + 1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push([flat[k], flat[k + 1], flat[k + 2] >> 8, flat[k + 2] & 255, flat[k + 3] >> 8, flat[k + 3] & 255]);
    }
    return list;
  });
  const count = chunks.reduce((s, c) => s + c.length, 0);
  buildings += count;
  const size = 4 + t.lines.reduce((s, l) => s + 3 + l.p.length * 2, 0) + 257 * 4 + count * BUILDING;
  const out = Buffer.alloc(size);
  let at = out.writeUInt32LE(t.lines.length, 0);
  for (const { kind, p } of t.lines) {
    at = out.writeUInt8(kind, at);
    at = out.writeUInt16LE(p.length / 2, at);
    for (let k = 0; k < p.length; k += 2) { at = out.writeUInt16LE(u(p[k], ti * SIDE), at); at = out.writeUInt16LE(u(p[k + 1], tj * SIDE), at); }
  }
  let sum = 0;
  for (const chunk of chunks) { at = out.writeUInt32LE(sum, at); sum += chunk.length; }
  at = out.writeUInt32LE(sum, at);
  for (const chunk of chunks) {
    chunk.sort((a, b) => b[2] * b[3] - a[2] * a[3]); // the large ones first: far off, only they are drawn
    for (const [x, z, long, wide, turn, levels] of chunk) {
      at = out.writeUInt16LE(u(x, ti * SIDE), at); at = out.writeUInt16LE(u(z, tj * SIDE), at);
      at = out.writeUInt8(long, at); at = out.writeUInt8(wide, at); at = out.writeUInt8(turn, at); at = out.writeUInt8(levels, at);
    }
  }
  const packed = gzipSync(out, { level: 9 });
  total += packed.length;
  writeFileSync(`${OUT}/${id}.bin`, packed);
}
console.log(`${OUT}: ${tiles.size} tiles, ${(total / 1e6).toFixed(1)} MB, ${buildings} buildings`);
