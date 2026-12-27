import { CELL, hash, type Box, type Face, type Vec3 } from '../src/world';
import type { CircuitSpec, StandSpec } from '../src/spec';
import type { Grid } from './bake';

/*
 * A race circuit, built from its centre line. Distances along the lap are given as a
 * fraction of it (0 at the start line, in driving direction), sides as 1 = right, -1 = left.
 */
interface Point { x: number; z: number; y: number; dx: number; dz: number; turn: number; s: number }
const STEP = 8; // m between points of the resampled line

/** The line in equal steps, with direction and curvature. */
function resample(line: [number, number][]): Point[] {
  const length = [0];
  for (let i = 1; i < line.length; i++) length.push(length[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = length[length.length - 1], n = Math.round(total / STEP);
  const raw: [number, number][] = [];
  for (let k = 0, i = 1; k < n; k++) {
    const s = (k / n) * total;
    while (length[i] < s) i++;
    const t = (s - length[i - 1]) / (length[i] - length[i - 1] || 1);
    raw.push([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]);
  }
  // round off the corners of the source polyline
  let p = raw;
  for (let pass = 0; pass < 3; pass++)
    p = p.map((v, i) => [(p[(i - 1 + n) % n][0] + 2 * v[0] + p[(i + 1) % n][0]) / 4, (p[(i - 1 + n) % n][1] + 2 * v[1] + p[(i + 1) % n][1]) / 4]);
  const heading = p.map((_, i) => Math.atan2(p[(i + 1) % n][0] - p[(i - 1 + n) % n][0], p[(i + 1) % n][1] - p[(i - 1 + n) % n][1]));
  return p.map(([x, z], i) => {
    const d = heading[(i + 2) % n] - heading[(i - 2 + n) % n];
    return { x, z, y: 0, dx: Math.sin(heading[i]), dz: Math.cos(heading[i]), turn: Math.atan2(Math.sin(d), Math.cos(d)) / (4 * STEP), s: k(i) };
  });
  function k(i: number) { return (i / n) * total; }
}

export interface Circuit {
  faces: Face[]; boxes: Box[];
  line: [number, number][];                   // for the map
  lap: { x: number; y: number; z: number; heading: number }[]; // a point every step
}

export function buildCircuit(spec: CircuitSpec, at: (lat: number, lon: number) => [number, number],
  { height, cover, i0, j0, cols }: Grid, ground: (x: number, z: number) => number): Circuit {
  const pts = resample([...spec.line, spec.line[0]].map(([lon, lat]) => at(lat, lon)));
  const n = pts.length;
  const wrap = (i: number) => ((i % n) + n) % n;

  // heights follow the land, evened out along the lap
  const land = pts.map(p => ground(p.x, p.z));
  pts.forEach((p, i) => {
    let sum = 0;
    for (let k = -6; k <= 6; k++) sum += land[wrap(i + k)];
    p.y = sum / 13;
  });

  // shape the terrain: each grid point takes the height of the nearest part of the track,
  // blending into the land further out
  const reach = 230, level = 112; // a cell's corners are all within 106 m of anything on it
  const nearest = new Map<number, { d: number; y: number }>();
  for (const p of pts)
    for (let j = Math.floor((p.z - reach) / CELL); j <= (p.z + reach) / CELL; j++)
      for (let i = Math.floor((p.x - reach) / CELL); i <= (p.x + reach) / CELL; i++) {
        const d = Math.hypot(i * CELL - p.x, j * CELL - p.z), k = (j - j0) * cols + i - i0;
        const e = nearest.get(k);
        if (d <= reach && (!e || d < e.d)) nearest.set(k, { d, y: p.y });
      }
  for (const [k, { d, y }] of nearest) {
    const w = Math.max(0, Math.min(1, (d - level) / (reach - level)));
    height[k] = (y - 1) * (1 - w) + height[k] * w;
    if (d < 135) cover[k] = 3; // mown beside the track; further out the fields and woods stay
  }
  // then lower whatever would still show through the asphalt
  const half = spec.width / 2;
  for (let pass = 0; pass < 4; pass++)
    for (const p of pts)
      for (let step = 0; step < STEP; step += 2)
        for (let across = -half - 2; across <= half + 2; across += (half + 2) / 3) {
          const x = p.x + p.dx * step + p.dz * across, z = p.z + p.dz * step - p.dx * across;
          const over = ground(x, z) - (p.y - 0.6);
          if (over <= 0) continue;
          // the three corners of the triangle drawn at this spot (see sample in world.ts)
          const fx = x / CELL, fz = z / CELL, i = Math.floor(fx), j = Math.floor(fz), k = (j - j0) * cols + i - i0;
          for (const corner of [k, k + cols + 1, fx - i > fz - j ? k + 1 : k + cols]) height[corner] -= over;
        }

  const faces: Face[] = [], boxes: Box[] = [];
  /** A point beside the lap: metres to the right of point i, metres above the track. */
  const beside = (i: number, across: number, up = 0): Vec3 => {
    const p = pts[wrap(i)];
    return [p.x + p.dz * across, p.y + up, p.z - p.dx * across];
  };
  const strip = (i: number, a: number, b: number, c: string, bias: number, up = 0, near?: number) =>
    faces.push({ c, bias, near, p: [beside(i, a, up), beside(i, b, up), beside(i + 1, b, up), beside(i + 1, a, up)] });
  /** Is this spot clear of the whole track (except right around point i)? */
  const clear = ([x, , z]: Vec3, margin: number, i: number) =>
    pts.every((p, k) => Math.min(wrap(k - i), wrap(i - k)) < 12 || Math.hypot(p.x - x, p.z - z) > margin);
  const inRange = (i: number, from: number, to: number) => {
    const f = wrap(i) / n;
    return from <= to ? f >= from && f <= to : f >= from || f <= to;
  };

  for (let i = 0; i < n; i++) {
    const p = pts[i], corner = Math.abs(p.turn) > 1 / 260, outer = -Math.sign(p.turn);
    strip(i, -half, half, i % 2 ? '#3b3d40' : '#404246', 0.0015, 0.3);
    for (const side of [-1, 1]) {
      strip(i, side * (half - 0.9), side * (half - 0.4), '#f2f2f2', 0.0025, 0.32, 1500);
      // grass verge down to the shaped ground
      const inner = beside(i, side * half, 0.2), innerNext = beside(i + 1, side * half, 0.2);
      const foot = (k: number): Vec3 => {
        const [x, , z] = beside(k, side * (half + 14));
        return [x, ground(x, z) - 0.3, z]; // down to the ground: an embankment where the track is higher
      };
      faces.push({ c: '#4f8c3a', bias: 0.001, p: [inner, foot(i), foot(i + 1), innerNext] });
    }
    if (corner) {
      // kerbs on both sides, paved run-off and gravel outside
      for (const side of [-1, 1]) strip(i, side * half, side * (half + 1.8), i % 2 ? '#d22' : '#f4f4f4', 0.003, 0.36, 2500);
      if (clear(beside(i, outer * 24), 20, i)) {
        strip(i, outer * (half + 1.8), outer * (half + 11), '#77797c', 0.0012, 0.22);
        if (Math.abs(p.turn) > 1 / 120) strip(i, outer * (half + 11), outer * (half + 24), '#c8b27a', 0.0012, 0.12);
      }
    }
    // barriers, standing further back outside corners
    for (const side of [-1, 1]) {
      const back = half + (corner && side === outer ? 30 : 13);
      const a = beside(i, side * back, -0.5), b = beside(i + 1, side * back, -0.5);
      const pit = side === spec.pit.side && inRange(i, spec.pit.from, spec.pit.to);
      if (!pit && clear(a, back - 1, i) && clear(b, back - 1, i + 1))
        faces.push({ c: i % 6 < 3 ? '#d9dde1' : '#8a9097', near: 3500, p: [a, b, [b[0], b[1] + 1.8, b[2]], [a[0], a[1] + 1.8, a[2]]] });
    }
  }

  // start line: chequered, two rows; grid slots behind it
  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 10; k++) {
      const a = -half + (k * spec.width) / 10, b = a + spec.width / 10;
      const p0 = pts[0], shift = (v: Vec3, m: number): Vec3 => [v[0] + p0.dx * m, v[1], v[2] + p0.dz * m];
      faces.push({ c: (k + row) % 2 ? '#111111' : '#ffffff', bias: 0.004, near: 3000,
        p: [shift(beside(0, a, 0.4), row * 2), shift(beside(0, b, 0.4), row * 2), shift(beside(0, b, 0.4), row * 2 + 2), shift(beside(0, a, 0.4), row * 2 + 2)] });
    }
  for (let slot = 1; slot <= 20; slot++) strip(-slot * 2, slot % 2 ? -4.5 : 0.5, slot % 2 ? -0.5 : 4.5, '#e8e8e8', 0.0035, 0.38, 900);

  /** An upright block along the lap, from step a to step b, between two distances from the track. */
  const block = (a: number, b: number, near0: number, far: number, base: number, top: number, colors: [string, string, string], solid = true) => {
    for (let i = a; i < b; i += 3) {
      const j = Math.min(b, i + 3);
      const c = [beside(i, near0, base), beside(j, near0, base), beside(j, far, base), beside(i, far, base)];
      const up = (v: Vec3): Vec3 => [v[0], v[1] + top - base, v[2]];
      c.forEach((v, e) => {
        if ((e === 1 && j !== b) || (e === 3 && i !== a)) return; // walls between segments are never seen
        const w = c[(e + 1) % 4];
        faces.push({ c: colors[e % 2], p: [v, w, up(w), up(v)] });
      });
      faces.push({ c: colors[2], p: c.map(up) });
      if (solid) {
        const [x, y, z] = beside((i + j) >> 1, (near0 + far) / 2, top);
        boxes.push({ x, z, w: Math.abs(far - near0) / 2, h: y });
      }
    }
  };
  const index = (f: number) => Math.round(f * n);
  const range = (from: number, to: number): [number, number] => [index(from), index(to < from ? to + 1 : to)];

  // pit lane, garages and race control
  {
    const s = spec.pit.side, [a, b] = range(spec.pit.from, spec.pit.to);
    for (let i = a; i < b; i++) strip(i, s * (half + 9), s * (half + 19), '#55585d', 0.0018, 0.25);
    block(a, b, s * (half + 6), s * (half + 7), -14, 1.1, ['#e4e6e8', '#c9ccd0', '#f4f4f4'], false); // pit wall
    block(a + 4, b - 4, s * (half + 22), s * (half + 38), -14, 9, ['#cfd5dc', '#a5adb8', '#4a5663']);
    block(a + 8, a + 20, s * (half + 24), s * (half + 34), 9, 17, ['#7fa6c4', '#66889f', '#c0392b']);
  }
  // floodlight masts along the pit straight
  {
    const [a, b] = range(spec.pit.from, spec.pit.to);
    for (let i = a; i <= b; i += 16) {
      const d = -spec.pit.side * (half + 16);
      faces.push({ c: '#8a9097', near: 4000, p: [beside(i, d, -1), beside(i, d + 0.8, -1), beside(i, d + 0.8, 26), beside(i, d, 26)] });
      faces.push({ c: '#fff4c0', p: [beside(i, d - 1.5, 26), beside(i, d + 2.3, 26), beside(i, d + 2.3, 28.5), beside(i, d - 1.5, 28.5)] });
    }
  }
  // start gantry
  for (const side of [-1, 1]) block(0, 1, side * (half + 2), side * (half + 3), -1, 7, ['#2c3e50', '#22303f', '#2c3e50'], false);
  faces.push({ c: '#1d2a38', p: [beside(0, -half - 3, 6), beside(0, half + 3, 6), beside(0, half + 3, 8), beside(0, -half - 3, 8)] });

  // grandstands: stepped rows of seats facing the track
  for (const stand of spec.stands) {
    const s = stand.side, [a, b] = range(stand.from, stand.to), front = half + stand.gap;
    const seats = ['#1f3c88', '#c0392b', '#e9e9e9', '#1f3c88', '#d35400'];
    for (let i = a; i < b; i += 3) {
      const j = Math.min(b, i + 3);
      for (let row = 0; row < stand.rows; row++) {
        const d = front + row * 2.6, h = 1.5 + row * 1.5;
        const color = seats[Math.floor(hash(Math.floor(i / 6), row >> 1) * seats.length)];
        faces.push({ c: color, p: [beside(i, s * d, h), beside(j, s * d, h), beside(j, s * (d + 2.6), h + 1.5), beside(i, s * (d + 2.6), h + 1.5)] });
      }
    }
    // people, seen from close by: two heads and shoulders to each bit of a row
    const shirts = ['#f4f4f4', '#e8c23a', '#d94b3d', '#3f74c9', '#2b2b30', '#58a55c'];
    for (let i = a; i < b; i++)
      for (let row = 0; row < stand.rows; row++)
        for (const part of [0.15, 0.6]) {
          const at = hash(i * 31 + row, part * 100), color = shirts[Math.floor(hash(row * 7 + part * 10, i) * shirts.length)];
          if (at < 0.25) continue; // an empty seat
          const d = front + row * 2.6 + 1, h = 1.5 + row * 1.5 + 0.6;
          const mix = (m: number, up: number): Vec3 => {
            const u = beside(i, s * d, h + up), v = beside(i + 1, s * d, h + up);
            return [u[0] + (v[0] - u[0]) * m, u[1] + (v[1] - u[1]) * m, u[2] + (v[2] - u[2]) * m];
          };
          faces.push({ c: color, near: 450, p: [mix(part, 0), mix(part + 0.14, 0), mix(part + 0.14, 1.1), mix(part, 1.1)] });
        }
    const back = front + stand.rows * 2.6, top = 1.5 + stand.rows * 1.5;
    block(a, b, s * back, s * (back + 1.5), -14, top + 1, ['#9aa1a9', '#80878f', '#b9bfc6']);
    block(a, b, s * (front - 0.5), s * front, -14, 1.5, ['#b9bfc6', '#9aa1a9', '#d0d5da'], false);
    if (stand.roof) {
      for (let i = a; i < b; i += 6) {
        const j = Math.min(b, i + 6);
        faces.push({ c: '#e6e9ec', p: [beside(i, s * (front + 2), top + 5), beside(j, s * (front + 2), top + 5), beside(j, s * (back + 1.5), top + 4), beside(i, s * (back + 1.5), top + 4)] });
        for (const d of [back + 0.5]) faces.push({ c: '#6d747c', near: 2500, p: [beside(i, s * d, top), beside(i, s * (d + 0.6), top), beside(i, s * (d + 0.6), top + 4.2), beside(i, s * d, top + 4.2)] });
      }
    }
  }

  // boards counting down to the hard braking points
  for (let i = 0; i < n; i++) {
    const before = (k: number) => Math.abs(pts[wrap(k)].turn);
    if (!(before(i) > 1 / 90 && before(i - 1) <= 1 / 90 && [...Array(20).keys()].every(k => before(i - 2 - k) < 1 / 300))) continue;
    const outer = -Math.sign(pts[wrap(i)].turn);
    [6, 12, 18].forEach((steps, bars) => {
      const at = i - steps, d = outer * (half + 5);
      faces.push({ c: '#f4f4f4', near: 1500, p: [beside(at, d, 0.4), beside(at, d + outer * 2.2, 0.4), beside(at, d + outer * 2.2, 2.4), beside(at, d, 2.4)] });
      for (let k = 0; k <= bars; k++)
        faces.push({ c: '#1d2a38', near: 500, bias: 0.004, p: [beside(at, d + outer * (0.3 + k * 0.65), 0.8), beside(at, d + outer * (0.7 + k * 0.65), 0.8), beside(at, d + outer * (0.7 + k * 0.65), 2), beside(at, d + outer * (0.3 + k * 0.65), 2)] });
    });
  }

  /** A small upright box standing on the land, turned along the lap at point i. */
  const thing = (i: number, across: number, ahead: number, length: number, width: number, tall: number, color: string, roof: string, near?: number) => {
    const p = pts[wrap(i)], x = p.x + p.dz * across + p.dx * ahead, z = p.z - p.dx * across + p.dz * ahead, y = ground(x, z) - 0.1;
    const corner = (u: number, v: number, h: number): Vec3 => [x + p.dx * u + p.dz * v, y + h, z + p.dz * u - p.dx * v];
    const c = [[-length / 2, -width / 2], [length / 2, -width / 2], [length / 2, width / 2], [-length / 2, width / 2]];
    c.forEach(([u, v], e) => {
      const [u1, v1] = c[(e + 1) % 4];
      faces.push({ c: color, near, p: [corner(u, v, 0), corner(u1, v1, 0), corner(u1, v1, tall), corner(u, v, tall)] });
    });
    faces.push({ c: roof, near, p: c.map(([u, v]) => corner(u, v, tall)) });
  };
  // the paddock behind the garages: team lorries side by side, and their hospitality behind
  {
    const s = spec.pit.side, start = index(spec.pit.from) - n, teams = ['#c9ced6', '#d94b3d', '#27408f', '#2f8a6a', '#e07b23', '#f2f2f2'];
    for (let k = 0; k < 22; k++) {
      const i = start + 8 + k * 2;
      thing(i, s * (half + 54), 0, 4, 14, 3.8, teams[k % teams.length], '#e9ebee', 3000);
      if (k % 2 === 0) thing(i, s * (half + 76), 4, 12, 9, 5, '#dfe3e8', teams[(k / 2) % teams.length], 3000);
    }
  }
  // visitors' cars in rows on the meadows behind the two biggest stands
  for (const stand of spec.stands.filter(st => st.rows >= 9)) {
    const [a, b] = range(stand.from, stand.to), s = stand.side, back = half + stand.gap + stand.rows * 2.6;
    const paint = ['#e8e8ea', '#9aa0a8', '#2c2f36', '#b03a32', '#2f5aa8', '#d8d8d8'];
    for (let row = 0; row < 5; row++)
      for (let i = a; i < b; i++) {
        const across = s * (back + 30 + row * 11);
        if (hash(i * 13 + row, row * 5 + 3) < 0.25 || !clear(beside(i, across), 30, i)) continue;
        thing(i, across, 0, 2, 4.4, 1.5, paint[Math.floor(hash(i, row) * paint.length)], '#6d747c', 900);
      }
  }

  // track, pits and stands are floodlit at night
  for (const f of faces) f.flood = true;

  // the race weekend campers on the meadows further out: tents and a few caravans
  for (const stand of spec.stands.filter(st => st.name === 'Uphill' || st.name === 'North' || st.name === 'Turn 3')) {
    const [a, b] = range(stand.from - 0.02, stand.to + 0.02), s = stand.side, back = half + stand.gap + stand.rows * 2.6;
    const cloth = ['#e8552d', '#2f7fd1', '#f2c21a', '#3f9e4d', '#e9e9e9', '#8a3fa0'];
    for (let row = 0; row < 8; row++)
      for (let i = a; i < b; i += 2) {
        const across = s * (back + 105 + row * 13 + (hash(i, row) - 0.5) * 6);
        if (hash(i * 7 + row, row * 11 + 1) < 0.3 || !clear(beside(i, across), 120, i)) continue;
        const c = cloth[Math.floor(hash(row, i * 3) * cloth.length)];
        if (hash(i, row * 17) > 0.86) { thing(i, across, 0, 6.5, 2.6, 2.7, '#eef0f2', '#cfd4da', 1800); continue; }
        // a ridge tent: two slopes of cloth
        const p = pts[wrap(i)], x = p.x + p.dz * across, z = p.z - p.dx * across, y = ground(x, z);
        const v = (u: number, w: number, h: number): Vec3 => [x + p.dx * u + p.dz * w, y + h, z + p.dz * u - p.dx * w];
        for (const side of [-1, 1]) faces.push({ c, near: 1800, p: [v(-2.2, side * 1.9, 0), v(2.2, side * 1.9, 0), v(2.2, 0, 2.1), v(-2.2, 0, 2.1)] });
      }
  }
  // the helicopter pad behind the paddock: a square of paving with a white H in a ring
  {
    const s = spec.pit.side, c = beside(index(0), s * (half + 110)), y = ground(c[0], c[2]) + 0.25;
    const v = (x: number, z: number, up = 0): Vec3 => [c[0] + x, y + up, c[2] + z];
    faces.push({ c: '#5b5e63', bias: 0.002, p: [v(-16, -16), v(16, -16), v(16, 16), v(-16, 16)] });
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, b = ((k + 1) / 24) * Math.PI * 2;
      faces.push({ c: '#f2c21a', bias: 0.004, near: 2500, p: [v(Math.cos(a) * 12, Math.sin(a) * 12, 0.05), v(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0.05), v(Math.cos(b) * 13.5, Math.sin(b) * 13.5, 0.05), v(Math.cos(b) * 12, Math.sin(b) * 12, 0.05)] });
    }
    for (const [x0, x1, z0, z1] of [[-5, -3, -7, 7], [3, 5, -7, 7], [-3, 3, -1, 1]])
      faces.push({ c: '#f4f4f4', bias: 0.005, near: 2500, p: [v(x0, z0, 0.05), v(x1, z0, 0.05), v(x1, z1, 0.05), v(x0, z1, 0.05)] });
  }

  return {
    faces, boxes,
    line: pts.map(p => [p.x, p.z]),
    lap: pts.map(p => ({ x: p.x, y: p.y, z: p.z, heading: Math.atan2(p.dx, p.dz) })),
  };
}
