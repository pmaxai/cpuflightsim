import { AIRPORTS, local } from './airports';
import { CELL, hash, HALF, SIZE, WATER, type Face, type World } from './world';

export interface View { pos: [number, number, number]; yaw: number; pitch: number; roll: number; distance: number }

const SKY_TOP = [96, 156, 224], HAZE = [186, 214, 236];
const NEAR = 1;
const CHUNK = 16; // cells per side
const CHUNKS = (SIZE - 1) / CHUNK;
const SUN = [-0.5, 0.75, -0.43];
const LAND = [[52, 110, 168], [82, 138, 62], [116, 146, 66], [66, 118, 58], [128, 116, 100], [238, 242, 246], [190, 176, 128]];

interface Flat { p: [number, number, number][]; rgb: number[]; bias: number; shadow: boolean }
interface Chunk { x: number; z: number; low: number; high: number; trees: number[] | null }

const parse = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

/** Colour with sunlight applied, from the face's normal. */
function lit(face: Face): Flat {
  const [a, b, c] = face.p;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1;
  const light = 0.62 + 0.45 * Math.abs((nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / l);
  return { p: face.p, rgb: parse(face.c).map(v => Math.min(255, v * light)), bias: face.bias ?? 0, shadow: !!face.shadow };
}

const nearAirport = (x: number, z: number) =>
  AIRPORTS.some(a => {
    const p = local(a, x, z);
    return p.along > -900 && p.along < a.length + 900 && p.across > -350 && p.across < 700;
  });

/** Everything about the fixed world that only needs working out once. */
export function createRenderer(world: World) {
  const fixed = world.faces.map(lit);
  const height = world.terrain!.height;
  const chunks: Chunk[] = [];
  for (let cj = 0; cj < CHUNKS; cj++)
    for (let ci = 0; ci < CHUNKS; ci++) {
      let low = Infinity, high = -Infinity;
      for (let j = cj * CHUNK; j <= (cj + 1) * CHUNK; j++)
        for (let i = ci * CHUNK; i <= (ci + 1) * CHUNK; i++) {
          const h = height[j * SIZE + i];
          low = Math.min(low, h);
          high = Math.max(high, h);
        }
      chunks.push({ x: ci * CHUNK * CELL - HALF, z: cj * CHUNK * CELL - HALF, low, high, trees: null });
    }

  /** Terrain colour per cell and triangle, lit by the slope. */
  const colors = new Uint8Array((SIZE - 1) * (SIZE - 1) * 6);
  for (let j = 0; j < SIZE - 1; j++)
    for (let i = 0; i < SIZE - 1; i++)
      for (let t = 0; t < 2; t++) {
        const n = j * SIZE + i, a = height[n], b = height[n + 1], c = height[n + SIZE], d = height[n + SIZE + 1];
        const dx = t ? d - c : b - a, dz = t ? c - a : d - b, h = (a + d) / 2;
        const light = 0.45 + 0.68 * Math.max(0, (-dx * SUN[0] + CELL * SUN[1] - dz * SUN[2]) / Math.hypot(dx, CELL, dz));
        const kind = h < -1 ? 0 : h > 1500 ? 5 : h > 700 ? 4 : h < -0.01 ? 6 : 1 + Math.floor(hash(i >> 2, j >> 2) * 3);
        const k = (j * (SIZE - 1) + i) * 6 + t * 3, speckle = 0.94 + hash(i * 2 + t, j) * 0.12;
        for (let q = 0; q < 3; q++) colors[k + q] = Math.min(255, LAND[kind][q] * light * speckle);
      }

  function trees(chunk: Chunk): number[] {
    if (chunk.trees) return chunk.trees;
    const out: number[] = [];
    for (let n = 0; n < 45; n++) {
      const x = chunk.x + hash(chunk.x + n, chunk.z) * CHUNK * CELL, z = chunk.z + hash(chunk.x, chunk.z + n) * CHUNK * CELL;
      const y = world.heightAt(x, z);
      const airport = (x > -1400 && x < 250 && z > -600 && z < 3000) || nearAirport(x, z), river = x > 1480 && x < 1820 && z > -3500 && z < 4800;
      if (y >= 0 && y < 1100 && !airport && !river)
        out.push(x, y, z, 9 + hash(n, chunk.x) * 9);
    }
    return (chunk.trees = out);
  }

  /** Renders rows y0..y1 of a W x H picture into pixels (RGBA). */
  return function renderBand(view: View, moving: Face[], W: number, H: number, y0: number, y1: number, pixels: Uint32Array, depth: Float32Array): void {
    if (y1 <= y0) return;
    const F = W * 0.7;
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch),
      cr = Math.cos(view.roll), sr = Math.sin(view.roll);
    const [px, py, pz] = view.pos;
    depth.fill(0);

    // sky: bluer the higher the ray points
    for (let y = y0; y < y1; y++) {
      const v = (H / 2 - y) / F;
      for (let x0 = 0; x0 < W; x0 += 32) {
        const h = (x0 + 16 - W / 2) / F;
        const up = (-h * sr + v * cr) * cp + sp;
        const t = Math.max(0, Math.min(1, up / Math.hypot(1, h, v) * 2.2));
        // the sky darkens towards space with height
        const thin = Math.max(0, Math.min(0.8, (py - 3000) / 20000)) * t;
        const r = (HAZE[0] + (SKY_TOP[0] - HAZE[0]) * t) * (1 - thin), g = (HAZE[1] + (SKY_TOP[1] - HAZE[1]) * t) * (1 - thin), b = (HAZE[2] + (SKY_TOP[2] - HAZE[2]) * t) * (1 - thin * 0.6);
        const row = (y - y0) * W;
        pixels.fill(((0xff000000 | (b << 16) | (g << 8) | r) >>> 0), row + x0, row + Math.min(W, x0 + 32));
      }
    }

    // polygon scratch space: camera coordinates in, screen coordinates out
    const cx = new Float64Array(16), cyy = new Float64Array(16), cz = new Float64Array(16);
    const sx = new Float64Array(20), syy = new Float64Array(20), sw = new Float64Array(20);
    let count = 0;
    const vertex = (x: number, y: number, z: number) => {
      const dx = x - px, dy = y - py, dz = z - pz;
      const a = dx * cy - dz * sy, b = dx * sy + dz * cy, c = dy * cp - b * sp, d = dy * sp + b * cp;
      cx[count] = a * cr - c * sr;
      cyy[count] = a * sr + c * cr;
      cz[count] = d;
      count++;
    };

    const fill = (i: number, j: number, k: number, rgba: number, shadow: boolean) => {
      let ax = sx[i], ay = syy[i], aw = sw[i], bx = sx[j], by = syy[j], bw = sw[j], qx = sx[k], qy = syy[k], qw = sw[k];
      let area = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
      if (area === 0) return;
      if (area < 0) { let t = bx; bx = qx; qx = t; t = by; by = qy; qy = t; t = bw; bw = qw; qw = t; area = -area; }
      const top = Math.max(y0, Math.ceil(Math.min(ay, by, qy) - 0.5)), bottom = Math.min(y1 - 1, Math.floor(Math.max(ay, by, qy) - 0.5));
      if (top > bottom) return;
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 0.5)), right = Math.min(W - 1, Math.floor(Math.max(ax, bx, qx) - 0.5));
      if (left > right) return;
      const dwx = ((bw - aw) * (qy - ay) - (qw - aw) * (by - ay)) / area;
      const dwy = ((qw - aw) * (bx - ax) - (bw - aw) * (qx - ax)) / area;
      for (let y = top; y <= bottom; y++) {
        const row = y + 0.5;
        let from = left, to = right;
        // edge a-b
        let ex = bx - ax, ey = by - ay;
        if (ey > 0) to = Math.min(to, Math.floor(ax + (ex * (row - ay)) / ey - 0.5));
        else if (ey < 0) from = Math.max(from, Math.ceil(ax + (ex * (row - ay)) / ey - 0.5));
        else if (ex * (row - ay) < 0) continue;
        ex = qx - bx; ey = qy - by;
        if (ey > 0) to = Math.min(to, Math.floor(bx + (ex * (row - by)) / ey - 0.5));
        else if (ey < 0) from = Math.max(from, Math.ceil(bx + (ex * (row - by)) / ey - 0.5));
        else if (ex * (row - by) < 0) continue;
        ex = ax - qx; ey = ay - qy;
        if (ey > 0) to = Math.min(to, Math.floor(qx + (ex * (row - qy)) / ey - 0.5));
        else if (ey < 0) from = Math.max(from, Math.ceil(qx + (ex * (row - qy)) / ey - 0.5));
        else if (ex * (row - qy) < 0) continue;
        let index = (y - y0) * W + from;
        let w = aw + dwx * (from + 0.5 - ax) + dwy * (row - ay);
        if (shadow) {
          // darken once, however many shadow polygons overlap here
          for (let x = from; x <= to; x++, index++, w += dwx)
            if (w > depth[index]) { depth[index] = w * 1.002; pixels[index] = (0xff000000 | ((pixels[index] >>> 1) & 0x7f7f7f) + ((pixels[index] >>> 3) & 0x1f1f1f)) >>> 0; }
          continue;
        }
        for (let x = from; x <= to; x++, index++, w += dwx)
          if (w > depth[index]) { depth[index] = w; pixels[index] = rgba; }
      }
    };

    /** Clips, projects and fills the polygon held in the scratch space. */
    const draw = (r: number, g: number, b: number, bias: number, shadow = false) => {
      let n = 0;
      for (let e = 0; e < count; e++) {
        const f = e + 1 === count ? 0 : e + 1, za = cz[e], zb = cz[f];
        if (za > NEAR) { const w = 1 / za; sx[n] = W / 2 + cx[e] * F * w; syy[n] = H / 2 - cyy[e] * F * w; sw[n] = w * (1 + bias); n++; }
        if (za > NEAR !== zb > NEAR) {
          const t = (NEAR - za) / (zb - za), w = 1 / NEAR;
          sx[n] = W / 2 + (cx[e] + (cx[f] - cx[e]) * t) * F * w;
          syy[n] = H / 2 - (cyy[e] + (cyy[f] - cyy[e]) * t) * F * w;
          sw[n] = w * (1 + bias); n++;
        }
      }
      if (n < 3) return;
      const distance = Math.hypot(cx[0], cyy[0], cz[0]);
      let haze = Math.min(1, distance / view.distance);
      haze *= haze;
      const rgba = (0xff000000 | ((b + (HAZE[2] - b) * haze) << 16) | ((g + (HAZE[1] - g) * haze) << 8) | (r + (HAZE[0] - r) * haze)) >>> 0;
      for (let k = 1; k + 1 < n; k++) fill(0, k, k + 1, rgba, shadow);
    };

    const polygon = (f: Flat) => {
      count = 0;
      for (const p of f.p) vertex(p[0], p[1], p[2]);
      draw(f.rgb[0], f.rgb[1], f.rgb[2], f.bias, f.shadow);
    };

    /** Is a sphere outside what this band can see? */
    const hidden = (x: number, y: number, z: number, radius: number) => {
      count = 0;
      vertex(x, y, z);
      const a = cx[0], b = cyy[0], d = cz[0];
      if (d < -radius) return true;
      const side = W / 2 / F, above = (H / 2 - y0) / F, below = (H / 2 - y1) / F;
      return (Math.abs(a) - side * d) / Math.hypot(1, side) > radius
        || (b - above * d) / Math.hypot(1, above) > radius
        || (below * d - b) / Math.hypot(1, below) > radius;
    };

    // terrain: fine near the aircraft, coarse far away
    const grid = (i: number, j: number) => height[j * SIZE + i];
    const span = CHUNK * CELL;
    const around = Math.ceil(view.distance / span) + 1;
    const hereI = Math.floor((px + HALF) / span), hereJ = Math.floor((pz + HALF) / span);
    const nearby: number[] = [];
    for (let cj = Math.max(0, hereJ - around); cj <= Math.min(CHUNKS - 1, hereJ + around); cj++)
      for (let ci = Math.max(0, hereI - around); ci <= Math.min(CHUNKS - 1, hereI + around); ci++) nearby.push(cj * CHUNKS + ci);
    for (const c of nearby) {
      const chunk = chunks[c];
      const mx = chunk.x + span / 2, mz = chunk.z + span / 2;
      const away = Math.hypot(mx - px, mz - pz);
      if (away > view.distance + span) continue;
      if (hidden(mx, (chunk.low + chunk.high) / 2, mz, Math.hypot(span / 2, span / 2, (chunk.high - chunk.low) / 2 + 60))) continue;
      const slant = Math.hypot(away, py);
      const step = slant < 2500 ? 1 : slant < 5000 ? 2 : slant < 9000 ? 4 : slant < 22000 ? 8 : 16;
      const i0 = (c % CHUNKS) * CHUNK, j0 = Math.floor(c / CHUNKS) * CHUNK;
      const corner = (i: number, j: number, drop = 0) => vertex(i * CELL - HALF, grid(i, j) - drop, j * CELL - HALF);
      for (let j = j0; j < j0 + CHUNK; j += step)
        for (let i = i0; i < i0 + CHUNK; i += step) {
          const k = ((j + (step >> 1)) * (SIZE - 1) + i + (step >> 1)) * 6;
          count = 0; corner(i, j); corner(i + step, j); corner(i + step, j + step);
          draw(colors[k], colors[k + 1], colors[k + 2], 0);
          count = 0; corner(i, j); corner(i + step, j + step); corner(i, j + step);
          draw(colors[k + 3], colors[k + 4], colors[k + 5], 0);
        }
      // skirts hide the cracks between levels of detail
      if (chunk.high > WATER + 1 && chunk.high - chunk.low > 1)
        for (let n = 0; n < CHUNK; n += step)
          for (const [ai, aj, bi, bj] of [[n, 0, n + step, 0], [n, CHUNK, n + step, CHUNK], [0, n, 0, n + step], [CHUNK, n, CHUNK, n + step]]) {
            const k = ((j0 + Math.min(aj, CHUNK - 1)) * (SIZE - 1) + i0 + Math.min(ai, CHUNK - 1)) * 6, drop = step * 12;
            count = 0;
            corner(i0 + ai, j0 + aj); corner(i0 + bi, j0 + bj); corner(i0 + bi, j0 + bj, drop); corner(i0 + ai, j0 + aj, drop);
            draw(colors[k], colors[k + 1], colors[k + 2], 0);
          }
      if (slant < 3500) {
        const list = trees(chunk);
        for (let n = 0; n < list.length; n += 4) {
          const x = list[n], y = list[n + 1], z = list[n + 2], h = list[n + 3], r = h * 0.35;
          if (hidden(x, y + h / 2, z, h)) continue;
          for (const [ax, az, bx, bz, shade] of [[-r, -r, r, -r, 0.8], [r, -r, r, r, 0.7], [r, r, -r, r, 0.95], [-r, r, -r, -r, 1.1]]) {
            count = 0; vertex(x + ax, y, z + az); vertex(x + bx, y, z + bz); vertex(x, y + h, z);
            draw(46 * shade, 102 * shade, 48 * shade, 0.0005);
          }
        }
      }
    }

    // open sea beyond the edge of the map
    const reach = Math.ceil(view.distance / span);
    for (let cj = Math.floor((pz + HALF) / span) - reach; cj <= Math.floor((pz + HALF) / span) + reach; cj++)
      for (let ci = Math.floor((px + HALF) / span) - reach; ci <= Math.floor((px + HALF) / span) + reach; ci++) {
        if (ci >= 0 && cj >= 0 && ci < CHUNKS && cj < CHUNKS) continue;
        const x = ci * span - HALF, z = cj * span - HALF;
        if (hidden(x + span / 2, WATER, z + span / 2, span * 0.71)) continue;
        count = 0;
        vertex(x, WATER, z); vertex(x + span, WATER, z); vertex(x + span, WATER, z + span); vertex(x, WATER, z + span);
        draw(LAND[0][0], LAND[0][1], LAND[0][2], 0);
      }

    for (const f of fixed) if (Math.hypot(f.p[0][0] - px, f.p[0][2] - pz) < view.distance) polygon(f);
    for (const f of moving) polygon(lit(f));
  };
}
