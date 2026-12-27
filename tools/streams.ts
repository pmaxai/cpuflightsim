/*
 * The smaller rivers, which the world-wide river data leaves out, worked out from the heights:
 * water runs downhill, hollows fill until they spill, and where enough land drains through a
 * spot there is a river. Route kinds 3, 4 and 5 are narrow, middling and wide.
 */
import { local, type Airport } from '../src/airports';
import type { Route } from '../src/roads';
import { CELL } from '../src/world';
import type { Grid } from './bake';

const STEP = 2;                  // grid cells to one cell of this calculation
const LEAST = [80, 250, 800];    // km2 drained by a river of each width

/**
 * Fewer points (x, y, z): one is kept only where the line would otherwise stray by more than `off`,
 * a piece get too long, or the ground between rise above the water and hide it.
 */
function thinned(p: number[][], ground: (x: number, z: number) => number, off: number, longest: number): number[][] {
  const keep = [p[0]];
  let a = 0;
  for (let b = 2; b < p.length; b++) {
    const [ax, ay, az] = p[a], dx = p[b][0] - ax, dz = p[b][2] - az, length = Math.hypot(dx, dz) || 1;
    let strays = length > longest;
    for (let i = a + 1; i < b && !strays; i++) strays = Math.abs((p[i][0] - ax) * dz - (p[i][2] - az) * dx) / length > off;
    for (let d = 40; d < length && !strays; d += 40) strays = ground(ax + (dx * d) / length, az + (dz * d) / length) > ay + ((p[b][1] - ay) * d) / length;
    if (strays) keep.push(p[a = b - 1]);
  }
  keep.push(p[p.length - 1]);
  return keep;
}

export function streams({ height, cover, i0, j0, cols, rows }: Grid, ground: (x: number, z: number) => number, airports: Airport[], circuit: [number, number][] = []): Route[] {
  const wide = Math.floor(cols / STEP), high = Math.floor(rows / STEP), size = wide * high;
  const h = new Int16Array(size);
  for (let j = 0; j < high; j++)
    for (let i = 0; i < wide; i++) {
      let low = Infinity;
      for (let b = 0; b < STEP; b++) for (let a = 0; a < STEP; a++) low = Math.min(low, height[(j * STEP + b) * cols + i * STEP + a]);
      h[j * wide + i] = Math.max(0, Math.round(low));
    }
  const near = [-wide - 1, -wide, -wide + 1, -1, 1, wide - 1, wide, wide + 1];
  const far = near.map((_, k) => (k === 0 || k === 2 || k === 5 || k === 7 ? Math.SQRT2 : 1));

  // flood from the edges inwards, lowest first (a bucket for each metre of height)
  const buckets: number[][] = Array.from({ length: 4500 }, () => []);
  const level = new Int16Array(size), parent = new Int32Array(size).fill(-1), order = new Int32Array(size), seen = new Uint8Array(size);
  for (let n = 0; n < size; n++) {
    const i = n % wide, j = (n / wide) | 0;
    if (i && j && i < wide - 1 && j < high - 1) continue;
    seen[n] = 1;
    level[n] = h[n];
    buckets[h[n]].push(n);
  }
  let count = 0;
  for (let m = 0; m < buckets.length; m++) {
    const b = buckets[m];
    for (let q = 0; q < b.length; q++) {
      const n = b[q], i = n % wide;
      order[count++] = n;
      for (const d of near) {
        const k = n + d;
        if (k < 0 || k >= size || seen[k] || Math.abs((k % wide) - i) > 1) continue;
        seen[k] = 1;
        parent[k] = n;
        level[k] = Math.max(h[k], m);
        buckets[level[k]].push(k);
      }
    }
    b.length = 0;
  }
  // each spot drains down the steepest way; where it is flat, the way the flood came
  const down = parent;
  const drained = new Float32Array(size).fill((STEP * CELL) ** 2 / 1e6);
  for (let q = count - 1; q >= 0; q--) {
    const n = order[q], i = n % wide, j = (n / wide) | 0;
    if (i && j && i < wide - 1 && j < high - 1) {
      let best = 0;
      for (let k = 0; k < 8; k++) {
        const to = n + near[k], fall = (level[n] - level[to]) / far[k];
        if (fall > best) { best = fall; down[n] = to; }
      }
    }
    if (down[n] >= 0) drained[down[n]] += drained[n];
  }

  const runways = airports.flatMap(a => [a, ...(a.also ?? [])]);
  const isRiver = (n: number) => drained[n] >= LEAST[0];
  const fed = new Uint8Array(size);
  for (let n = 0; n < size; n++) if (isRiver(n) && down[n] >= 0) fed[down[n]] = 1;
  const kindOf = (n: number) => (drained[n] >= LEAST[2] ? 2 : drained[n] >= LEAST[1] ? 1 : 0);

  /** Where the river runs within a cell: the lowest spot. Not where there is water already, or a runway or the circuit. */
  const spot = (n: number): [number, number] | null => {
    let best: [number, number] | null = null, low = Infinity;
    for (let b = 0; b < STEP; b++)
      for (let a = 0; a < STEP; a++) {
        const i = (n % wide) * STEP + a, j = ((n / wide) | 0) * STEP + b;
        if (cover[j * cols + i] === 1) return null;
        if (height[j * cols + i] < low) { low = height[j * cols + i]; best = [(i + i0) * CELL, (j + j0) * CELL]; }
      }
    const [x, z] = best!;
    if (circuit.some(([a, b]) => Math.hypot(x - a, z - b) < 60)) return null;
    if (runways.some(r => { const p = local(r, x, z); return p.along > -200 && p.along < r.length + 200 && Math.abs(p.across) < r.width / 2 + 100; })) return null;
    return best;
  };

  const out: Route[] = [], done = new Uint8Array(size);
  const draw = (cells: ([number, number] | null)[], kind: number) => {
    let run: number[][] = [];
    for (const c of [...cells, null]) {
      if (c) { run.push(c); continue; }
      if (run.length > 2) {
        let p = run;
        for (let pass = 0; pass < 3; pass++)
          p = p.map((q, n) => n === 0 || n === p.length - 1 ? q : [0, 1].map(k => (p[n - 1][k] + 2 * q[k] + p[n + 1][k]) / 4));
        const flat: number[] = [];
        const high = p.map(([x, z]) => [x, Math.max(ground(x, z), ground(x + 10, z), ground(x - 10, z), ground(x, z + 10), ground(x, z - 10)) + 0.6, z]);
        for (const [x, y, z] of thinned(high, ground, 25, 450)) flat.push(Math.round(x), Math.round(y * 10) / 10, Math.round(z));
        out.push({ kind: 3 + kind, p: flat });
      }
      run = [];
    }
  };
  // from every spring downwards, until a river already drawn is met; a new piece where it widens
  for (let q = count - 1; q >= 0; q--) {
    const head = order[q];
    if (!isRiver(head) || fed[head] || done[head]) continue;
    let cells: ([number, number] | null)[] = [], kind = kindOf(head), n = head;
    for (; n >= 0 && !done[n]; n = down[n]) {
      done[n] = 1;
      const s = spot(n);
      cells.push(s);
      if (kindOf(n) !== kind) {
        draw(cells, kind);
        cells = [s];
        kind = kindOf(n);
      }
    }
    if (n >= 0) cells.push(spot(n));
    draw(cells, kind);
  }
  return out;
}
