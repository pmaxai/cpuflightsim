import { local, place, runwayHeight } from './airports';
import { GEAR_HEIGHT } from './flight';
import type { State } from './flight';
import type { Face, Vec3, World } from './world';

/** The rings still to be flown through, as geometry so that hills can hide them. */
export function ringFaces(world: World, s: State): Face[] {
  const next = s.passed.indexOf(false);
  return world.rings.flatMap((r, n) => {
    // a course shows the ring to fly through and the two after it
    if (s.passed[n] || (world.ordered && n > next + 2)) return [];
    const colour = !world.ordered || n === next ? '#ff8c00' : '#b9a58c';
    const at = (i: number, radius: number): Vec3 => {
      const a = (i / 20) * Math.PI * 2;
      const across = Math.cos(a) * radius, h = r.heading ?? 0;
      return [r.x + Math.cos(h) * across, r.y + Math.sin(a) * radius, r.z - Math.sin(h) * across];
    };
    return Array.from({ length: 20 }, (_, i) => ({ c: colour, glow: true, p: [at(i, 36), at(i, 44), at(i + 1, 44), at(i + 1, 36)] }));
  });
}

/**
 * The four lights beside the touchdown point that show the glide path: two red and two white
 * on the path, more white when high, more red when low.
 */
export function papiFaces(world: World, s: State): Face[] {
  const faces: Face[] = [];
  for (const a of world.airports) {
    const aim = Math.min(320, a.length * 0.2), p = local(a, s.x, s.z), out = aim - p.along;
    if (out < 0 || out > 9000 || Math.abs(p.across) > 2500) continue;
    const angle = (Math.atan2(s.y - GEAR_HEIGHT - runwayHeight(a, aim), out) * 180) / Math.PI;
    const size = 1.6 + out / 900; // still a dot from far out
    [0.5, 0.17, -0.17, -0.5].forEach((offset, n) => {
      const across = -(a.width / 2 + 12 + n * (size * 2 + 3)), y = runwayHeight(a, aim);
      const corner = (side: number, up: number): Vec3 => {
        const [x, z] = place(a, aim, across + side * size);
        return [x, y + 0.3 + up * size * 1.6, z];
      };
      faces.push({ c: angle > a.glide + offset ? '#ffffff' : '#ff2a1a', glow: true, bias: 0.01, p: [corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1)] });
    });
  }
  return faces;
}
