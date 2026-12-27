/*
 * What else is out there: hot-air balloons on fine days and sailing boats on the lakes. Both are
 * only made when the viewer is near enough to see them.
 */
import { CELL, hash, type Face, type Vec3, type World } from './world';
import type { Sky } from './weather';

const at = (lat: number, lon: number): [number, number] => [(lon - 13.35) * 111320 * Math.cos((47.6 * Math.PI) / 180), (lat - 47.6) * 111200];

/** Where balloons like to go up. */
const BALLOONS = [[47.238, 15.82], [47.215, 14.74], [47.29, 15.8], [47.78, 13.02], [48.12, 16.05], [47.33, 11.87], [47.5, 12.4]].map(([a, b]) => at(a, b));
const STRIPES = [['#d8232a', '#f4f0e6'], ['#1d4e89', '#f2a900'], ['#0a8f5b', '#f4f0e6'], ['#7a2e8e', '#ff8c1a']];
/** Lakes with boats on them. */
const LAKES = [[47.85, 16.76], [47.87, 13.54], [47.87, 13.8], [46.625, 14.16], [46.79, 13.6], [47.52, 9.69], [47.745, 13.44], [47.82, 13.39]].map(([a, b]) => at(a, b));

function balloon(faces: Face[], x: number, y: number, z: number, n: number) {
  const SIDES = 10, shape = [[-9, 2.2], [-4, 6], [1, 8.8], [6, 8.6], [10, 6], [12, 0.3]]; // height, radius
  const p = (ring: number, side: number): Vec3 => {
    const a = (side / SIDES) * Math.PI * 2;
    return [x + Math.cos(a) * shape[ring][1], y + shape[ring][0], z + Math.sin(a) * shape[ring][1]];
  };
  for (let side = 0; side < SIDES; side++) {
    const c = STRIPES[n % STRIPES.length][side % 2];
    for (let ring = 0; ring + 1 < shape.length; ring++) faces.push({ c, p: [p(ring, side), p(ring, side + 1), p(ring + 1, side + 1), p(ring + 1, side)] });
  }
  for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]])
    faces.push({ c: '#7a5230', p: [[x + dx - dz, y - 14, z + dz - dx], [x + dx + dz, y - 14, z + dz + dx], [x + dx + dz, y - 12.4, z + dz + dx], [x + dx - dz, y - 12.4, z + dz - dx]] });
}

export function lifeFaces(world: World, time: number, sky: Sky, x: number, z: number): Face[] {
  const faces: Face[] = [];
  const fair = !sky.night && sky.visibility > 8000;
  if (fair && (sky.season !== 2 || sky.cloud > 0.5))
    BALLOONS.forEach(([bx, bz], place) => {
      if (Math.hypot(bx - x, bz - z) > 12000) return;
      for (let k = 0; k < 3; k++) {
        // they drift to and fro, very slowly
        const u = time / 400 + hash(place, k) * 6.3;
        const px = bx + (hash(k, place) - 0.5) * 2500 + Math.sin(u) * 500, pz = bz + (hash(place + 9, k) - 0.5) * 2500 + Math.cos(u * 0.7) * 500;
        balloon(faces, px, world.heightAt(px, pz) + 160 + hash(k + 3, place) * 420 + Math.sin(u * 3) * 25, pz, place + k);
      }
    });
  if (!sky.night && sky.season !== 2)
    LAKES.forEach(([lx, lz], lake) => {
      if (Math.hypot(lx - x, lz - z) > 7000) return;
      for (let k = 0; k < 14; k++) {
        const radius = 60 + hash(k, lake) * 90, turn = time * (3 / radius) * (k % 2 ? 1 : -1) + k;
        const cx = lx + (hash(lake, k) - 0.5) * 2200, cz = lz + (hash(k + 5, lake) - 0.5) * 2200;
        const bx = cx + Math.sin(turn) * radius, bz = cz + Math.cos(turn) * radius;
        // only where there is water under them and some way ahead
        if (!world.isWater(cx, cz) || !world.isWater(bx, bz) || !world.isWater(bx + CELL, bz) || !world.isWater(bx - CELL, bz)) continue;
        const y = world.heightAt(bx, bz) + 0.3, ahead = turn + (k % 2 ? 1 : -1) * Math.PI / 2, s = Math.sin(ahead), c = Math.cos(ahead);
        const p = (right: number, up: number, along: number): Vec3 => [bx + right * c + along * s, y + up, bz - right * s + along * c];
        faces.push({ c: '#f2f2ee', bias: 0.006, p: [p(-1.6, 0.4, -4), p(1.6, 0.4, -4), p(1.6, 0.4, 2), p(0, 0.4, 6), p(-1.6, 0.4, 2)] });
        faces.push({ c: k % 5 ? '#fbfbf7' : '#e8552d', p: [p(0, 1, -2.5), p(0, 1, 2.5), p(0, 12, 0)] });
        faces.push({ c: '#cfe0ea', bias: 0.002, p: [p(-0.8, 0.05, -4), p(0.8, 0.05, -4), p(2.4, 0.05, -22), p(-2.4, 0.05, -22)] }); // wake
      }
    });
  return faces;
}
