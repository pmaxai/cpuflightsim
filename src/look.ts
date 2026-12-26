import { CELL, hash, type World } from './world';

/*
 * How the ground is coloured. Everything here is worked out once, when a chunk of terrain is
 * first seen, so it costs nothing per frame.
 */
export interface Look { colors: boolean; relief: boolean; air: boolean; photo?: boolean }
export const FULL: Look = { colors: true, relief: true, air: true, photo: true };

/** Towards the sun: lower than overhead, so that slopes and valleys show. */
export const SUN = [-0.64, 0.57, -0.52];
const TAN = SUN[1] / Math.hypot(SUN[0], SUN[2]), SX = SUN[0] / Math.hypot(SUN[0], SUN[2]), SZ = SUN[2] / Math.hypot(SUN[0], SUN[2]);

/** Smooth noise from 0 to 1. */
function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u, b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return a + (b - a) * v;
}

/** How much sun reaches a point (cast shadows) and how open it lies (valleys get less sky). */
export function exposure(world: World, x: number, z: number, h: number): { sun: number; sky: number } {
  let blocked = 0;
  for (const d of [130, 320, 650, 1300]) {
    const over = world.heightAt(x + SX * d, z + SZ * d) - h - d * TAN;
    if (over > 0) blocked = Math.max(blocked, Math.min(1, over / (d * 0.08)));
  }
  const around = (world.heightAt(x + 350, z) + world.heightAt(x - 350, z) + world.heightAt(x, z + 350) + world.heightAt(x, z - 350)) / 4;
  return { sun: 1 - blocked, sky: 1 - Math.max(-0.08, Math.min(0.3, (around - h) / 300)) };
}

const FIELDS = [[94, 134, 66], [120, 142, 74], [82, 122, 60], [142, 144, 86]];
const TOWN = [[148, 138, 126], [136, 126, 118], [156, 142, 128], [116, 128, 92]];
const FOREST = [46, 86, 50], HIGH_FOREST = [44, 72, 56], ALP = [122, 130, 84], ROCK = [134, 124, 112], SNOW = [236, 240, 246];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

/** The colour of cell (i, j) before lighting. `kind` is what the world says is there (see GROUND). */
export function groundColor(world: World, kind: number, plain: number[], i: number, j: number, h: number, slope: number): number[] {
  if (kind === 0) return plain;
  const x = i * CELL, z = j * CELL, { rock, snow } = world.peaks;
  // irregular patches instead of squares: the grid is bent before it is divided
  const wi = Math.round(i + (noise(i / 7, j / 7) - 0.5) * 9), wj = Math.round(j + (noise(j / 7 + 31, i / 7) - 0.5) * 9);
  const broad = noise(x / 2300, z / 2300), fine = noise(x / 420, z / 420);
  const ragged = h + (noise(x / 900, z / 900) - 0.5) * 320 + (fine - 0.5) * 120;
  let c: number[];
  if (kind >= 1 && kind <= 3) c = FIELDS[Math.floor(hash(wi >> 2, wj >> 2) * FIELDS.length)];
  else if (kind === 8 || kind === 9 || kind === 6) c = TOWN[Math.floor(hash(wi >> 1, wj >> 1) * TOWN.length)];
  else if (kind === 7) c = mix(FOREST, HIGH_FOREST, (h - 900) / 600);
  else c = plain;
  // above the tree line: pasture, then rock, then snow, with ragged borders
  if (kind === 1 || kind === 2 || kind === 3 || kind === 7 || kind === 4 || kind === 5) {
    if (kind !== 4 && kind !== 5) c = mix(c, ALP, (ragged - (rock - 140)) / 140);
    const stony = Math.max((ragged - (rock + 60)) / 200, (slope - 0.95) / 0.35);
    c = mix(c, ROCK, stony);
    c = mix(c, SNOW, (ragged - snow) / 180 - Math.max(0, slope - 0.9));
  }
  const shade = 0.9 + broad * 0.14 + fine * 0.08;
  return [c[0] * shade * (0.97 + broad * 0.06), c[1] * shade, c[2] * shade];
}
