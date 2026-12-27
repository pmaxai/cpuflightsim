/*
 * The moving faces go to every drawing thread each frame. Copying a list of objects takes about a
 * millisecond per thread and per thousand faces; one block of numbers takes next to nothing.
 */
import type { Face, Vec3 } from './world';

export interface Packed { numbers: Float64Array; colours: string[] }

// per face: corners, colour, flags, bias, near, mist; then x, y, z of each corner and, if smooth, their colours
const HEAD = 6, SHADOW = 1, UNLIT = 2, GLOW = 4, FLOOD = 8, AIR = 16, SMOOTH = 32, FLARE = 64;

export function pack(faces: Face[]): Packed {
  let size = 0;
  for (const f of faces) size += HEAD + f.p.length * (f.v ? 4 : 3);
  const numbers = new Float64Array(size), colours: string[] = [], known = new Map<string, number>();
  let at = 0;
  for (const f of faces) {
    let colour = known.get(f.c);
    if (colour === undefined) known.set(f.c, colour = colours.push(f.c) - 1);
    numbers[at++] = f.p.length;
    numbers[at++] = colour;
    numbers[at++] = (f.shadow ? SHADOW : 0) | (f.unlit ? UNLIT : 0) | (f.glow ? GLOW : 0) | (f.flood ? FLOOD : 0) | (f.air ? AIR : 0) | (f.v ? SMOOTH : 0) | (f.flare ? FLARE : 0);
    numbers[at++] = f.bias ?? NaN;
    numbers[at++] = f.near ?? NaN;
    numbers[at++] = f.mist ?? NaN;
    for (const p of f.p) { numbers[at++] = p[0]; numbers[at++] = p[1]; numbers[at++] = p[2]; }
    if (f.v) for (const v of f.v) numbers[at++] = v;
  }
  return { numbers, colours };
}

export function unpack({ numbers, colours }: Packed): Face[] {
  const faces: Face[] = [];
  for (let at = 0; at < numbers.length;) {
    const n = numbers[at++], face: Face = { c: colours[numbers[at++]], p: new Array<Vec3>(n) };
    const flags = numbers[at++], bias = numbers[at++], near = numbers[at++], mist = numbers[at++];
    if (flags & SHADOW) face.shadow = true;
    if (flags & UNLIT) face.unlit = true;
    if (flags & GLOW) face.glow = true;
    if (flags & FLOOD) face.flood = true;
    if (bias === bias) face.bias = bias; // not NaN
    if (near === near) face.near = near;
    if (mist === mist) face.mist = mist;
    if (flags & AIR) face.air = true;
    if (flags & FLARE) face.flare = true;
    for (let k = 0; k < n; k++, at += 3) face.p[k] = [numbers[at], numbers[at + 1], numbers[at + 2]];
    if (flags & SMOOTH) face.v = Array.from(numbers.subarray(at, at += n));
    faces.push(face);
  }
  return faces;
}
