import type { State } from './flight';
import type { Face, Vec3, World } from './world';

/** The rings still to be flown through, as geometry so that hills can hide them. */
export function ringFaces(world: World, s: State): Face[] {
  return world.rings.flatMap((r, n) => {
    if (s.passed[n]) return [];
    const at = (i: number, radius: number): Vec3 => {
      const a = (i / 20) * Math.PI * 2;
      return [r.x + Math.cos(a) * radius, r.y + Math.sin(a) * radius, r.z];
    };
    return Array.from({ length: 20 }, (_, i) => ({ c: '#ff8c00', p: [at(i, 36), at(i, 44), at(i + 1, 44), at(i + 1, 36)] }));
  });
}
