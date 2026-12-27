/*
 * What else is out there: cable cars up the mountains, hot-air balloons on fine days and sailing
 * boats on the lakes. All only made when the viewer is near enough to see them.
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

/** Cable cars: valley station and mountain station. */
const CABLES = [
  [47.4449, 12.3915, 47.4267, 12.3712], // Hahnenkamm, Kitzbühel
  [47.229, 11.433, 47.2095, 11.4585],   // Patscherkofel
  [47.287, 11.399, 47.3065, 11.3805], [47.3065, 11.3805, 47.3126, 11.3838], // Nordkette, Innsbruck
  [47.3235, 12.782, 47.3287, 12.7375],  // Schmittenhöhe, Zell am See
  [47.453, 13.623, 47.4695, 13.6265],   // Dachstein south face
  [47.539, 13.689, 47.5235, 13.6935],   // Krippenstein
  [47.713, 15.791, 47.7145, 15.766],    // Rax
  [47.733, 13.04, 47.7228, 13.0092],    // Untersberg
  [47.506, 9.752, 47.5082, 9.779],      // Pfänder
  [46.968, 11.008, 46.942, 10.967],     // Gaislachkogel, Sölden
  [47.128, 10.262, 47.129, 10.237],     // Galzig, St. Anton
  [47.229, 12.727, 47.1885, 12.6875],   // Kitzsteinhorn, Kaprun
].map(([a, b, c, d]) => [...at(a, b), ...at(c, d)]);
const SPAN = 280; // between pylons, m

/** A thin upright ribbon from p to q: seen from the side, which is how cables are looked at. */
const ribbon = (faces: Face[], p: Vec3, q: Vec3, thick: number, c: string) =>
  faces.push({ c, p: [p, q, [q[0], q[1] + thick, q[2]], [p[0], p[1] + thick, p[2]]] });

function cableCar(world: World, faces: Face[], [x0, z0, x1, z1]: number[], time: number, season: number) {
  const length = Math.hypot(x1 - x0, z1 - z0), spans = Math.max(1, Math.round(length / SPAN));
  const sx = (z1 - z0) / length, sz = -(x1 - x0) / length; // sideways
  const tops: Vec3[] = [];
  // the lane cut through the woods for it, which is what one sees from afar: a ski run in winter
  const steps = Math.ceil(length / 50);
  const shades = season === 2 ? ['#e9eef5', '#dfe6ef', '#eef2f8'] : season === 1 ? ['#8f8c50', '#98925a', '#848a4a'] : ['#6f9448', '#789c4e', '#668c44'];
  const edge = (n: number, side: number): Vec3 => {
    const u = n / steps, wide = 22 + Math.sin(n * 0.7) * 7;
    const x = x0 + (x1 - x0) * u + sx * side * wide, z = z0 + (z1 - z0) * u + sz * side * wide;
    return [x, world.heightAt(x, z) + 0.8, z];
  };
  for (let n = 0; n < steps; n++) faces.push({ c: shades[(n * 7) % 3], unlit: season === 2, bias: 0.012, p: [edge(n, -1), edge(n, 1), edge(n + 1, 1), edge(n + 1, -1)] });
  for (let n = 0; n <= spans; n++) {
    const x = x0 + ((x1 - x0) * n) / spans, z = z0 + ((z1 - z0) * n) / spans, ground = world.heightAt(x, z);
    const high = n === 0 || n === spans ? 9 : 32;
    tops.push([x, ground + high, z]);
    if (n === 0 || n === spans) { // station: a hall with a red roof
      const p = (a: number, b: number, up: number): Vec3 => [x + sx * a + sz * b, ground + up, z + sz * a - sx * b];
      for (const [ax, az, bx, bz] of [[-9, -14, 9, -14], [9, -14, 9, 14], [9, 14, -9, 14], [-9, 14, -9, -14]])
        faces.push({ c: ax === bx ? '#cfd2d6' : '#aeb3ba', p: [p(ax, az, -3), p(bx, bz, -3), p(bx, bz, 9), p(ax, az, 9)] });
      faces.push({ c: '#b03a32', p: [p(-9, -14, 9), p(9, -14, 9), p(9, 14, 9), p(-9, 14, 9)] });
    } else {
      ribbon(faces, [x - sx * 2, ground - 2, z - sz * 2], [x - sx * 2, ground + high, z - sz * 2], 2.2, '#b9bfc6');
      for (const [dx, dz] of [[sx, sz], [sz, -sx]])
        faces.push({ c: '#9aa0a6', p: [[x - dx * 1.6, ground - 2, z - dz * 1.6], [x + dx * 1.6, ground - 2, z + dz * 1.6], [x + dx * 0.7, ground + high, z + dz * 0.7], [x - dx * 0.7, ground + high, z - dz * 0.7]] });
      ribbon(faces, [x - sx * 6, ground + high, z - sz * 6], [x + sx * 6, ground + high, z + sz * 6], 1.2, '#6d747c');
    }
  }
  for (const side of [-5, 5]) {
    const off = (p: Vec3): Vec3 => [p[0] + sx * side, p[1], p[2] + sz * side];
    for (let n = 0; n < spans; n++) ribbon(faces, off(tops[n]), off(tops[n + 1]), 0.9, '#22252a');
    // cabins going up on one rope and down on the other
    const cabins = Math.max(1, Math.floor(length / 600));
    for (let k = 0; k < cabins; k++) {
      const u = (((time * (side > 0 ? 6 : -6)) / length + k / cabins) % 1 + 1) % 1, n = Math.min(spans - 1, Math.floor(u * spans)), f = u * spans - n;
      const a = tops[n], b = tops[n + 1], [x, y, z] = off([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]])
        faces.push({ c: dx ? '#d8232a' : '#f0f0ec', p: [[x + (dx - dz) * 1.8, y - 6, z + (dz + dx) * 1.8], [x + (dx + dz) * 1.8, y - 6, z + (dz - dx) * 1.8], [x + (dx + dz) * 1.8, y - 2.5, z + (dz - dx) * 1.8], [x + (dx - dz) * 1.8, y - 2.5, z + (dz + dx) * 1.8]] });
      ribbon(faces, [x - 0.2, y - 2.5, z], [x + 0.2, y - 2.5, z], 2.5, '#3a3d42');
    }
  }
}

export function lifeFaces(world: World, time: number, sky: Sky, x: number, z: number): Face[] {
  const faces: Face[] = [];
  const fair = !sky.night && sky.visibility > 8000;
  for (const cable of CABLES)
    if (Math.hypot((cable[0] + cable[2]) / 2 - x, (cable[1] + cable[3]) / 2 - z) < 6000) cableCar(world, faces, cable, time, sky.season);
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
