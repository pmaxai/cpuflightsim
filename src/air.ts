/* Air that rises and sinks: warm columns over the land and wind pushed up by hillsides. */
import { hash, type Face, type Vec3, type World } from './world';

const CELL = 1400, RADIUS = 380;
export interface Thermal { x: number; z: number; top: number; strength: number }

/** The column in one square of the country, if there is one. Always the same one. */
export function thermal(world: World, i: number, j: number): Thermal | null {
  if (hash(i + 401, j - 77) > 0.34) return null;
  const x = (i + 0.25 + 0.5 * hash(i, j + 911)) * CELL, z = (j + 0.25 + 0.5 * hash(i + 523, j)) * CELL;
  if (world.isWater(x, z)) return null;
  return { x, z, top: Math.max(0, world.heightAt(x, z)) + 900 + hash(i, j) * 900, strength: 2 + hash(j, i) * 2.5 };
}

/** How fast the air rises at a point, m/s. `warmth` is how good the day is for thermals, 0 to 1. */
export function lift(world: World, x: number, y: number, z: number, windX: number, windZ: number, warmth: number): number {
  const ground = Math.max(0, world.heightAt(x, z)), above = y - ground;
  let up = 0;
  // wind running into a slope goes over it
  if (windX || windZ) {
    const d = 120;
    const slopeX = (world.heightAt(x + d, z) - world.heightAt(x - d, z)) / (2 * d), slopeZ = (world.heightAt(x, z + d) - world.heightAt(x, z - d)) / (2 * d);
    up += Math.max(-3, Math.min(4, windX * slopeX + windZ * slopeZ)) * Math.max(0, 1 - above / 500) * Math.min(1, above / 30);
  }
  if (warmth > 0) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        const t = thermal(world, i + di, j + dj);
        if (!t) continue;
        const r = Math.hypot(x - t.x, z - t.z) / RADIUS;
        if (r < 1) up += t.strength * warmth * (1 - r * r) * Math.max(0, Math.min(1, (t.top - y) / 150)) * Math.max(0, Math.min(1, (above - 60) / 200)); // calm where one lands
      }
  }
  return up;
}

/** Small clouds that top the warm columns: where a glider goes to climb. */
export function cloudCaps(world: World, x: number, z: number, warmth: number): Face[] {
  if (warmth <= 0) return [];
  const faces: Face[] = [], i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL);
  for (let i = i0 - 4; i <= i0 + 4; i++)
    for (let j = j0 - 4; j <= j0 + 4; j++) {
      const t = thermal(world, i, j);
      if (!t) continue;
      for (let n = 0; n < 3; n++) { // three flat-bottomed heaps
        const cx = t.x + (hash(i + n, j) - 0.5) * 220, cz = t.z + (hash(i, j + n) - 0.5) * 220, size = 60 + hash(n, i + j) * 60;
        const base = t.top + 40, peak: Vec3 = [cx, base + size * 0.75, cz];
        const rim = Array.from({ length: 6 }, (_, k): Vec3 => [cx + Math.cos(k * Math.PI / 3) * size, base + 12, cz + Math.sin(k * Math.PI / 3) * size]);
        for (let k = 0; k < 6; k++) {
          const a = rim[k], b = rim[(k + 1) % 6];
          faces.push({ c: ['#ffffff', '#f4f6f9', '#e8ecf2'][k % 3], unlit: true, p: [a, b, peak] });
          faces.push({ c: '#c9d1dc', unlit: true, p: [a, [cx, base, cz], b] });
        }
      }
    }
  return faces;
}
