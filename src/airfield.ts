import { place, runwayHeight, type Airport } from './airports';
import type { Box, Face, Vec3 } from './world';

/*
 * Everything that makes an airport: runway markings, and, depending on the kind of field,
 * taxiways, apron, buildings, parked aircraft and lights. All of it is fixed polygons, made
 * once. Small details carry `near`, so they cost nothing from further away.
 * Positions are in the runway's own terms: `along` the landing direction, `across` to its right.
 */
export type FieldKind = 'international' | 'regional' | 'military' | 'club' | 'mountain';
export interface Field { kind: FieldKind; side: number; apron: number[] } // side of the runway, and where along it

const SIZES = { // taxiway: distance from the runway's edge (0: none) and width; apron: depth
  international: { gap: 110, taxi: 24, apron: 190 }, regional: { gap: 90, taxi: 20, apron: 130 }, military: { gap: 80, taxi: 18, apron: 110 },
  club: { gap: 40, taxi: 10, apron: 60 }, mountain: { gap: 15, taxi: 0, apron: 30 },
};
/** How far to each side of the runway the land has to be level, as [left, right] across. */
export function levelled(a: Airport, f: Field): [number, number] {
  const s = SIZES[f.kind], half = a.width / 2, far = half + s.gap + s.apron + (f.kind === 'mountain' ? 25 : 80), near = half + 60;
  return f.side > 0 ? [-near, far] : [-far, near];
}

type Pen = ReturnType<typeof pen>;
function pen(a: Airport, faces: Face[], boxes: Box[]) {
  const at = (along: number, across: number, up = 0): Vec3 => {
    const [x, z] = place(a, along, across);
    return [x, runwayHeight(a, along) + up, z];
  };
  /** Paint on the ground, in pieces along the runway so that the depth test stays accurate. */
  const paint = (from: number, to: number, left: number, right: number, c: string, bias: number, near?: number) => {
    for (let s = from; s < to - 0.01; s += 100) {
      const e = Math.min(to, s + 100);
      faces.push({ c, bias, near, p: [at(s, left), at(s, right), at(e, right), at(e, left)] });
    }
  };
  /** A block standing on the field. colors: walls facing along, walls facing across, roof. */
  const block = (along: number, across: number, halfAlong: number, halfAcross: number, base: number, top: number, colors: string[], near?: number, solid = true) => {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [along + i * halfAlong, across + j * halfAcross]);
    c.forEach(([u, v], n) => {
      const [u1, v1] = c[(n + 1) % 4];
      faces.push({ c: colors[n % 2], near, p: [at(u, v, base), at(u1, v1, base), at(u1, v1, top), at(u, v, top)] });
    });
    faces.push({ c: colors[2], near, p: c.map(([u, v]) => at(u, v, top)) });
    if (solid) { // a long building is a row of square solids
      const w = Math.min(halfAlong, halfAcross), count = Math.ceil(Math.max(halfAlong, halfAcross) / w);
      for (let n = 0; n < count; n++) {
        const off = count === 1 ? 0 : (-1 + (2 * n) / (count - 1)) * (Math.max(halfAlong, halfAcross) - w);
        const u = along + (halfAlong > halfAcross ? off : 0), [x, z] = place(a, u, across + (halfAlong > halfAcross ? 0 : off));
        boxes.push({ x, z, w, h: runwayHeight(a, u) + top });
      }
    }
  };
  const shape = (points: [number, number, number][], c: string, near?: number, bias = 0.001) =>
    faces.push({ c, near, bias, p: points.map(([u, v, up]) => at(u, v, up)) });
  return { at, paint, block, shape };
}

// ---------------------------------------------------------------- the runway
const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
/** A number painted to be read by someone landing: `up` is +1 at the near end, -1 at the far end. */
function number(p: Pen, value: number, along: number, middle: number, up: number) {
  const W = 5, H = 16, T = 1.6;
  const bar: Record<string, number[]> = { // x from, x to, y from, y to
    a: [0, W, H - T, H], g: [0, W, H / 2 - T / 2, H / 2 + T / 2], d: [0, W, 0, T],
    f: [0, T, H / 2, H], b: [W - T, W, H / 2, H], e: [0, T, 0, H / 2], c: [W - T, W, 0, H / 2],
  };
  [...String(value).padStart(2, '0')].forEach((digit, n) => {
    for (const s of SEGMENTS[+digit]) {
      const [x0, x1, y0, y1] = bar[s], shift = n * (W + 3) - W - 1.5;
      const u = [along + up * y0, along + up * y1].sort((m, o) => m - o), v = [middle + up * (shift + x0), middle + up * (shift + x1)].sort((m, o) => m - o);
      p.paint(u[0], u[1], v[0], v[1], '#e8e8e8', 0.0065, 1800);
    }
  });
}

function runway(p: Pen, a: Airport, o: number) {
  const half = a.width / 2, L = a.length, white = '#dcdcd8';
  p.paint(0, L, o - half - 4, o + half + 4, '#5b5d60', 0.0032); // shoulders
  p.paint(0, L, o - half, o + half, '#404245', 0.004);
  for (const s of [-1, 1]) p.paint(0, L, o + s * (half - 1.6), o + s * (half - 0.6), white, 0.006, 2500);
  for (let s = 90; s < L - 120; s += 60) p.paint(s, s + 30, o - 0.6, o + 0.6, white, 0.006, 3000);
  const bars = Math.floor((half - 3) / 3.6);
  const value = Math.round((((a.heading * 180) / Math.PI + 360) % 360) / 10) || 36;
  for (const [start, up] of [[0, 1], [L, -1]]) {
    const span = (from: number, to: number): [number, number] => (up > 0 ? [start + from, start + to] : [start - to, start - from]);
    for (let k = 0; k < bars; k++) // the threshold's "piano keys"
      for (const s of [-1, 1]) p.paint(...span(6, 36), o + s * (2.4 + k * 3.6) - 0.9, o + s * (2.4 + k * 3.6) + 0.9, white, 0.006, 4500);
    number(p, up > 0 ? value : ((value + 17) % 36) + 1, start + up * 48, o, up);
    if (L < 900) continue;
    for (const s of [-1, 1]) {
      p.paint(...span(300, 350), o + s * half * 0.24, o + s * half * 0.24 + s * half * 0.22, white, 0.006, 4000); // aiming point
      if (L > 1800)
        for (const d of [150, 450, 600])
          for (let k = 0; k < (d < 500 ? 2 : 1); k++) p.paint(...span(d, d + 22), o + s * (half * 0.3 + k * 3) - 0.8, o + s * (half * 0.3 + k * 3) + 0.8, white, 0.006, 1800);
    }
  }
  for (let s = 0; s <= L; s += 60) // edge lights
    for (const side of [-1, 1]) p.block(s, o + side * (half + 1.5), 0.35, 0.35, 0, 0.7, ['#fff4c0', '#e8d890', '#ffffff'], 900, false);
}

// ---------------------------------------------------------------- what stands on the field
/** A parked aircraft, much simpler than the flown one. It faces across the field. */
function parked(p: Pen, along: number, across: number, size: number, face: number, body: string, trim: string) {
  const L = 18 * size, r = 1.9 * size, up = 3 * size, v = (d: number) => across + face * d;
  p.shape([[along - r, v(-L), up], [along - r, v(L * 0.75), up], [along, v(L), up], [along, v(-L), up + r]], body, 3500);
  p.shape([[along + r, v(-L), up], [along + r, v(L * 0.75), up], [along, v(L), up], [along, v(-L), up + r]], '#c4c9ce', 3500);
  p.shape([[along - r, v(-L), up], [along - r, v(L * 0.75), up], [along + r, v(L * 0.75), up], [along + r, v(-L), up]], '#f0f2f4', 3500);
  for (const s of [-1, 1]) {
    p.shape([[along + s * r, v(L * 0.2), up - 0.3], [along + s * L * 0.95, v(-L * 0.2), up], [along + s * L * 0.95, v(-L * 0.35), up], [along + s * r, v(-L * 0.15), up - 0.3]], '#aab0b8', 3500);
    p.shape([[along, v(-L * 0.75), up + 0.3], [along + s * L * 0.35, v(-L * 0.98), up + 0.3], [along, v(-L * 0.95), up + 0.3]], '#aab0b8', 2000);
    p.shape([[along + s * r - 0.3, v(L * 0.35), 0], [along + s * r + 0.3, v(L * 0.35), 0], [along + s * r * 0.8, v(L * 0.35), up]], '#333333', 600);
    p.shape([[along + s * r - 0.3, v(0), 0], [along + s * r + 0.3, v(0), 0], [along + s * r * 0.6, v(0), up]], '#2a2a2a', 900);
  }
  p.shape([[along, v(-L * 0.55), up + r * 0.6], [along, v(-L), up + r], [along, v(-L * 1.05), up + r + 6 * size], [along, v(-L * 0.9), up + r + 6 * size]], trim, 3500);
}

function hangar(p: Pen, along: number, across: number, w: number, d: number, h: number, face: number, wall = '#b4bac0') {
  const front = across + face * d, back = across - face * d, ridge = h * 1.35;
  p.block(along, across, w, d, 0, h, [wall, '#959ba2', '#7c838b'], 6000);
  for (const [a0, a1] of [[-w, 0], [0, w]]) p.shape([[along + a0, front, a0 ? h : ridge], [along + a1, front, a1 ? h : ridge], [along + a1, back, a1 ? h : ridge], [along + a0, back, a0 ? h : ridge]], a0 ? '#8d949c' : '#6c737b', 6000);
  p.shape([[along - w, front, h], [along + w, front, h], [along, front, ridge]], wall, 6000);
  p.shape([[along - w * 0.8, front + face * 0.4, 0], [along + w * 0.8, front + face * 0.4, 0], [along + w * 0.8, front + face * 0.4, h * 0.82], [along - w * 0.8, front + face * 0.4, h * 0.82]], '#3f474f', 3000, 0.003);
}

function tower(p: Pen, along: number, across: number, h: number) {
  p.block(along, across, 4, 4, 0, h, ['#dcd8cc', '#bdb9ad', '#bdb9ad']);
  p.block(along, across, 7, 7, h, h + 5, ['#4d7ea8', '#3b6488', '#4d7ea8'], undefined, false);
  p.block(along, across, 8, 8, h + 5, h + 6.2, ['#e8e8e8', '#cccccc', '#f4f4f4'], undefined, false);
  p.block(along, across, 0.4, 0.4, h + 6.2, h + 13, ['#c0392b', '#96281b', '#c0392b'], 2500, false);
}

function field(p: Pen, a: Airport, f: Field) {
  const s = SIZES[f.kind], side = f.side, half = a.width / 2, L = a.length;
  const taxi = half + s.gap, [from, to] = f.apron, edge = taxi + s.apron;
  const v = (d: number) => side * d, span = (d0: number, d1: number): [number, number] => (side > 0 ? [d0, d1] : [-d1, -d0]);
  if (s.taxi) {
    p.paint(0, L, ...span(taxi - s.taxi / 2, taxi + s.taxi / 2), '#55575a', 0.003);
    p.paint(0, L, ...span(taxi - 0.3, taxi + 0.3), '#e0b830', 0.0045, 1200);
    for (const c of L > 1500 ? [0, L / 3, (2 * L) / 3, L - s.taxi] : [0, L - s.taxi]) {
      p.paint(c, c + s.taxi, ...span(half + 4, taxi), '#55575a', 0.003);
      p.paint(c + s.taxi / 2 - 0.3, c + s.taxi / 2 + 0.3, ...span(half, taxi), '#e0b830', 0.0045, 1200);
      for (const d of [half + 22, half + 24]) p.paint(c, c + s.taxi, ...span(d, d + 0.8), '#e0b830', 0.0046, 900); // hold here
    }
  }
  p.paint(from, to, ...span(taxi - (s.taxi ? 0 : s.gap), edge), f.kind === 'mountain' || f.kind === 'club' ? '#66686a' : '#75777a', 0.0034);

  if (f.kind === 'international' || f.kind === 'regional') {
    const big = f.kind === 'international', gate = big ? 80 : 65, size = big ? 1 : 0.75;
    const front = edge + 6;
    p.block((from + to) / 2, v(front + 22), (to - from) / 2 - 20, 22, 0, 16, ['#aab4bf', '#c4ccd4', '#59636e']);
    p.shape([[from + 22, v(front - 0.3), 6], [to - 22, v(front - 0.3), 6], [to - 22, v(front - 0.3), 12], [from + 22, v(front - 0.3), 12]], '#3d5f7c', 5000, 0.003);
    for (let u = from + 60; u < to - 40; u += 90) p.block(u, v(front + 24), 14, 12, 16, 20, ['#8d98a4', '#a0a9b3', '#6b747e'], 4000, false);
    let n = 0;
    for (let u = from + gate * 0.7; u < to - gate * 0.5; u += gate, n++) {
      p.paint(u - 0.3, u + 0.3, ...span(taxi + 20, edge - 40), '#e0b830', 0.0046, 900);
      if (n % 3 === 2) continue; // an empty stand now and then
      parked(p, u, v(edge - 22 - 18 * size), size, side, '#e4e7ea', ['#c0392b', '#1f5fae', '#2e8b57', '#d98c1f'][n % 4]);
      p.block(u + 6, v(edge - 6), 2, 11, 3, 6.5, ['#9aa3ac', '#b5bcc4', '#7d858e'], 2500, false); // jet bridge
    }
    tower(p, to + 90, v(edge + 30), big ? 100 : 38);
    for (let k = 0; k < (big ? 3 : 2); k++) hangar(p, from - 80 - k * 80, v(edge - 25), 30, 25, 13, -side);
  } else if (f.kind === 'military') {
    for (let u = from + 45; u < to - 30; u += 110) hangar(p, u, v(edge + 22), 34, 24, 11, -side, '#a8a795');
    for (let u = from + 40, n = 0; u < to - 20; u += 45, n++) parked(p, u, v(taxi + s.apron * 0.45), 0.42, -side, '#8d949b', '#5f666d');
    tower(p, to + 60, v(edge), 26);
  } else if (f.kind === 'club') {
    for (let u = from + 20; u < to - 90; u += 55) hangar(p, u, v(edge + 16), 22, 15, 6, -side);
    p.block(to - 30, v(edge + 14), 16, 9, 0, 7, ['#e8e2d0', '#d6d0bd', '#9b4a35']); // club house
    p.block(to - 30, v(edge + 14), 4, 4, 7, 11, ['#4d7ea8', '#3b6488', '#dddddd'], 3000, false);
    for (let u = from + 30, n = 0; u < to - 100; u += 28, n++) parked(p, u, v(taxi + 30), 0.28, -side, '#f4f4f4', ['#c0392b', '#1f5fae'][n % 2]);
  } else {
    hangar(p, (from + to) / 2, v(edge + 9), 11, 8, 4.5, -side, '#8d6a4a');
    parked(p, to - 8, v(half + s.gap + 10), 0.28, -side, '#f4f4f4', '#c0392b');
  }

  // windsock beside the far side of the runway
  const wx = Math.min(L - 40, 260), wv = -v(half + 25);
  p.block(wx, wv, 0.25, 0.25, 0, 7, ['#dddddd', '#bbbbbb', '#dddddd'], 1500, false);
  p.shape([[wx, wv, 7], [wx, wv, 5.6], [wx + 5, wv, 5.9], [wx + 5, wv, 6.5]], '#ee7722', 1500);
}

/** The faces and solid boxes of one airport. `ground` gives the land's height, for what lies beyond the field. */
export function airfield(a: Airport, f: Field | undefined, ground: (x: number, z: number) => number) {
  const faces: Face[] = [], boxes: Box[] = [];
  for (const strip of [a, ...(a.also ?? [])]) {
    const p = pen(strip, faces, boxes);
    for (const o of strip.runways) runway(p, strip, o);
  }
  if (f) {
    field(pen(a, faces, boxes), a, f);
    if (f.kind === 'international' || f.kind === 'regional')
      for (let d = 30; d <= 420; d += 30) { // approach lights
        const wide = d === 300 ? 15 : 3;
        const corner = (along: number, across: number): Vec3 => {
          const [x, z] = place(a, along, across);
          return [x, ground(x, z) + 0.6, z];
        };
        faces.push({ c: '#fff4c0', bias: 0.004, near: 4000, p: [corner(-d, -wide), corner(-d, wide), corner(-d - 2, wide), corner(-d - 2, -wide)] });
      }
  }
  return { faces, boxes };
}
