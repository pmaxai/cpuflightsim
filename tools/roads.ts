/*
 * Finds the way of a road or railway between the points of places/roads.json: the cheapest path
 * over the height grid, where climbing and steep sides cost dearly, so that it follows the valleys.
 */
import { local, type Airport } from '../src/airports';
import { CELL } from '../src/world';
import type { Grid } from './bake';

export interface Route { kind: number; p: number[] } // kind 0 motorway, 1 railway, 2 country road; p: x, y, z of each point

export function routes(spec: { road: { line: number[][] }[]; rail: { line: number[][] }[]; lane: { line: number[][] }[] }, at: (lat: number, lon: number) => [number, number],
  grid: Grid, ground: (x: number, z: number) => number, airports: Airport[], circuit: [number, number][] = []): Route[] {
  const { height, cover, i0, j0, cols, rows } = grid;
  const used = new Set<number>(); // cells with a road, so that the railway runs beside it and not on top
  const runways = airports.flatMap(a => [a, ...(a.also ?? [])]);
  const blocked = (i: number, j: number) => circuit.some(([x, z]) => Math.hypot(i * CELL - x, j * CELL - z) < 90) || runways.some(a => {
    const p = local(a, i * CELL, j * CELL);
    return p.along > -400 && p.along < a.length + 400 && Math.abs(p.across) < a.width / 2 + 150;
  });

  /** The cheapest way from one cell to another, kept within a box around the two. */
  function way(from: number[], to: number[], kind: number): number[][] {
    const margin = 70, left = Math.max(i0 + 1, Math.min(from[0], to[0]) - margin), right = Math.min(i0 + cols - 2, Math.max(from[0], to[0]) + margin);
    const low = Math.max(j0 + 1, Math.min(from[1], to[1]) - margin), high = Math.min(j0 + rows - 2, Math.max(from[1], to[1]) + margin);
    const wide = right - left + 1, size = wide * (high - low + 1);
    const cost = new Float64Array(size).fill(Infinity), came = new Int32Array(size).fill(-1), done = new Uint8Array(size);
    const id = (i: number, j: number) => (j - low) * wide + i - left, k = (i: number, j: number) => (j - j0) * cols + i - i0;
    const open: [number, number][] = []; // a heap of [cost and what is left at least, cell]
    const push = (f: number, n: number) => {
      let c = open.length;
      open.push([f, n]);
      while (c > 0 && open[(c - 1) >> 1][0] > f) { open[c] = open[(c - 1) >> 1]; c = (c - 1) >> 1; }
      open[c] = [f, n];
    };
    const pop = () => {
      const top = open[0], last = open.pop()!;
      if (open.length) {
        let c = 0;
        for (;;) {
          let d = c * 2 + 1;
          if (d >= open.length) break;
          if (d + 1 < open.length && open[d + 1][0] < open[d][0]) d++;
          if (open[d][0] >= last[0]) break;
          open[c] = open[d]; c = d;
        }
        open[c] = last;
      }
      return top;
    };
    const goal = id(to[0], to[1]);
    cost[id(from[0], from[1])] = 0;
    push(0, id(from[0], from[1]));
    while (open.length) {
      const [, n] = pop();
      if (n === goal) break;
      if (done[n]) continue;
      done[n] = 1;
      const i = left + (n % wide), j = low + Math.floor(n / wide);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const a = i + di, b = j + dj;
          if ((!di && !dj) || a < left || a > right || b < low || b > high) continue;
          const m = id(a, b);
          if (done[m]) continue;
          const d = Math.hypot(di, dj) * CELL, h = height[k(a, b)];
          const grade = Math.abs(h - height[k(i, j)]) / d / [0.022, 0.012, 0.04][kind];
          // ground that falls away sideways is no place for a road either
          const side = Math.max(Math.abs(height[k(a + 1, b)] - height[k(a - 1, b)]), Math.abs(height[k(a, b + 1)] - height[k(a, b - 1)])) / (2 * CELL) / 0.08;
          let step = d * (1 + grade * grade + side * side);
          if (cover[k(a, b)] === 1) step *= 25; // bridges are short
          if (used.has(k(a, b))) step *= kind ? 1.6 : 0.95;
          if (blocked(a, b)) step *= 40;
          const c = cost[n] + step;
          if (c < cost[m]) {
            cost[m] = c;
            came[m] = n;
            push(c + Math.hypot(a - to[0], b - to[1]) * CELL, m);
          }
        }
    }
    const path: number[][] = [];
    for (let n = goal; n >= 0; n = came[n]) path.push([left + (n % wide), low + Math.floor(n / wide)]);
    return path.reverse();
  }

  const out: Route[] = [];
  for (const [kind, list] of [spec.road, spec.rail, spec.lane].entries())
    for (const { line } of list) {
      // each waypoint moves to the lowest, flattest dry cell nearby
      const cells = line.map(([lat, lon]) => {
        const [x, z] = at(lat, lon), ci = Math.round(x / CELL), cj = Math.round(z / CELL);
        let best = [ci, cj], score = Infinity;
        for (let j = cj - 8; j <= cj + 8; j++)
          for (let i = ci - 8; i <= ci + 8; i++) {
            if (i <= i0 || j <= j0 || i >= i0 + cols - 1 || j >= j0 + rows - 1) continue;
            const k = (j - j0) * cols + i - i0;
            const s = height[k] + Math.abs(height[k + 1] - height[k - 1]) + Math.abs(height[k + cols] - height[k - cols]) + Math.hypot(i - ci, j - cj) * 2 + (cover[k] === 1 || blocked(i, j) ? 500 : 0);
            if (s < score) { score = s; best = [i, j]; }
          }
        return best;
      });
      let path: number[][] = [];
      for (let n = 1; n < cells.length; n++) path = path.concat(way(cells[n - 1], cells[n], kind).slice(n > 1 ? 1 : 0));
      // a point a little off the way makes a spur, out and back: cut where the path comes by itself again
      const straight: number[][] = [];
      for (const c of path) {
        const back = straight.findIndex((q, n) => n < straight.length - 3 && n > straight.length - 120 && Math.abs(q[0] - c[0]) <= 2 && Math.abs(q[1] - c[1]) <= 2);
        if (back >= 0) straight.length = back + 1;
        straight.push(c);
      }
      path = straight;
      for (const [i, j] of path) used.add((j - j0) * cols + i - i0);
      // round off the corners of the grid, then keep every second point
      let p = path.map(([i, j]) => [i * CELL, j * CELL]);
      for (let pass = 0; pass < 3; pass++)
        p = p.map((q, n) => n === 0 || n === p.length - 1 ? q : [0, 1].map(c => (p[n - 1][c] + 2 * q[c] + p[n + 1][c]) / 4));
      const flat: number[] = [];
      for (let n = 0; n < p.length; n += n + 2 < p.length || n === p.length - 1 ? 2 : p.length - 1 - n) {
        const [x, z] = p[n];
        // high enough not to sink into the ground between its two edges
        const y = Math.max(ground(x, z), ground(x + 14, z), ground(x - 14, z), ground(x, z + 14), ground(x, z - 14));
        flat.push(Math.round(x), Math.round((y + 0.8) * 10) / 10, Math.round(z));
      }
      out.push({ kind, p: flat });
    }
  return out;
}
