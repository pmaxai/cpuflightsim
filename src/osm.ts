/*
 * The finer things from OpenStreetMap that belong to one terrain tile: roads, railways and
 * rivers, and every building. tools/osm.ts writes these files, little endian:
 *   u32 number of lines; each: u8 kind, u16 points, points x (u16 x, u16 z)
 *   257 x u32: where the buildings of each 16 x 16 cell chunk start; then 8 bytes for each
 *   building: u16 x, u16 z, u8 length, width (m), direction (deg from north), levels
 * x and z are in steps of STEP metres from the tile's corner less MARGIN.
 */
import type { Route } from './roads';
import { CELL, TILE } from './world';

export const STEP = 0.4, MARGIN = 2000, SIDE = TILE * CELL, CHUNK_SIDE = 16 * CELL;
export const BUILDING = 8; // bytes

export interface Detail {
  routes: Route[];                  // with heights
  squares: Map<number, Route[]>;    // the same cut into single stretches, by squares of CHUNK_SIDE
  busy: Set<number>;                // 40 m cells that a line crosses
  buildings: DataView;              // records of BUILDING bytes
  start: Uint32Array;               // of the chunks, 16 x 16 and one more
  x: number; z: number;             // corner of the tile, less MARGIN
}

export const squareId = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

/** The lines of a file, as flat lists of x, z. */
export function decodeDetail(bytes: Uint8Array, ti: number, tj: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), x = ti * SIDE - MARGIN, z = tj * SIDE - MARGIN;
  const lines: { kind: number; p: number[] }[] = [];
  let at = 4;
  for (let n = view.getUint32(0, true); n > 0; n--) {
    const kind = view.getUint8(at), points = view.getUint16(at + 1, true), p: number[] = [];
    at += 3;
    for (let k = 0; k < points; k++, at += 4) p.push(x + view.getUint16(at, true) * STEP, z + view.getUint16(at + 2, true) * STEP);
    lines.push({ kind, p });
  }
  const start = new Uint32Array(257);
  for (let k = 0; k < 257; k++, at += 4) start[k] = view.getUint32(at, true);
  return { lines, start, buildings: new DataView(bytes.buffer, bytes.byteOffset + at, bytes.byteLength - at), x, z };
}
