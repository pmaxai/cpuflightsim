import { BUILDING, squareId, STEP } from './osm';
import { roadFaces, SEEN } from './roads';
import { exposure, FULL, groundColor, SUN, type Look } from './look';
import { createPhoto } from './photo';
import { FINE, type Sky } from './weather';
import { CELL, COARSE, hash, TILE, type Face, type Tile, type World } from './world';

export interface View { pos: [number, number, number]; yaw: number; pitch: number; roll: number; distance: number; realistic?: boolean; sky?: Sky }

const NEAR = 1;
const CHUNK = 16; // cells per side
const OLD_SUN = [-0.5, 0.75, -0.43];
const LAND = [[52, 110, 168], [82, 138, 62], [116, 146, 66], [66, 118, 58], [128, 116, 100], [238, 242, 246], [190, 176, 128], [46, 96, 50], [150, 138, 128], [128, 112, 108]];
const WALLS = [[214, 204, 186], [196, 170, 140], [180, 186, 194], [222, 216, 208]];
// against the textured ground, bright houses look like confetti
const CALM_WALLS = [[170, 164, 152], [156, 140, 120], [146, 150, 154], [176, 172, 166]], CALM_ROOFS = [[134, 88, 72], [120, 90, 76], [100, 100, 104]];
const ROOFS = [[168, 74, 52], [150, 90, 66], [110, 108, 112]];

interface Flat { p: [number, number, number][]; rgb: number[]; bias: number; shadow: boolean; near: number; glow: boolean; flood: boolean; v?: number[]; air?: boolean; mist?: number; flare?: boolean }
/** Colours of lamps: they shine by themselves. */
const LAMPS = new Set(['#fff4c0', '#e8d890', '#ff2a2a', '#2aff5a', '#ff2a1a']);
/** A square of 16 x 16 cells, sampled every `res` cells: 1 from a tile, COARSE from the overview. */
interface Chunk { x: number; z: number; res: number; h: Float32Array; colors: Uint8Array; wet: Uint8Array; low: number; high: number; trees: number[] | null }

const read = new Map<string, number[]>();
/** A colour's three parts. Kept, as the same few colours come by thousands of times a frame: never change the list. */
function parse(c: string): number[] {
  let rgb = read.get(c);
  if (!rgb) {
    if (read.size > 4000) read.clear(); // lit aircraft paint makes ever new shades
    read.set(c, rgb = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  }
  return rgb;
}

/** Colour with sunlight applied, from the face's normal. */
function lit(face: Face, sun = SUN): Flat {
  let rgb = parse(face.c);
  if (!face.unlit) {
    const [a, b, c] = face.p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const light = 0.62 + 0.45 * Math.abs((nx * sun[0] + ny * sun[1] + nz * sun[2]) / l);
    rgb = [Math.min(255, rgb[0] * light), Math.min(255, rgb[1] * light), Math.min(255, rgb[2] * light)];
  }
  return { p: face.p, rgb, bias: face.bias ?? 0, shadow: !!face.shadow, near: face.near ?? Infinity, glow: !!face.glow || LAMPS.has(face.c), flood: !!face.flood, v: face.v, air: face.air, mist: face.mist, flare: face.flare };
}

// the alpha byte that says a pixel is part of an aircraft, until its edges have been smoothed
const AIR_ALPHA = 0xfc, AIRCRAFT = 0xfc000000;

/** Everything about the fixed world that only needs working out once. */
export function createRenderer(world: World, look: Look = FULL) {
  const sun = look.relief ? SUN : OLD_SUN;
  // the fixed things by squares of 400 m, so that whole squares out of sight can be passed over
  const squares = new Map<string, Flat[]>();
  for (const f of world.faces) {
    const id = `${Math.floor(f.p[0][0] / 400)},${Math.floor(f.p[0][2] / 400)}`;
    let list = squares.get(id);
    if (!list) squares.set(id, list = []);
    list.push(lit(f, sun));
  }
  const groups = [...squares.values()].map(list => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const f of list) for (const p of f.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    // how big each face is, to leave out those smaller than a pixel
    const sizes = list.map(f => Math.max(...f.p.map(p => Math.hypot(p[0] - f.p[0][0], p[1] - f.p[0][1], p[2] - f.p[0][2]))));
    return { list, sizes, x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 };
  });
  const lines = new WeakMap<object, { list: ReturnType<typeof lit>[]; y: number; r: number }>();
  let painter: ReturnType<typeof createPhoto> | undefined; // made when first asked for
  let photo: typeof painter | null = null;
  const terrain = world.terrain, { coarse } = terrain;
  const i0 = terrain.i0 / CHUNK, j0 = terrain.j0 / CHUNK, i1 = i0 + terrain.cols / CHUNK, j1 = j0 + terrain.rows / CHUNK;
  const chunks = new Map<number, Chunk>();
  const key = (ci: number, cj: number) => cj * 65536 + ci;
  const PER = TILE / CHUNK; // chunks per side of a tile

  /** Heights and lit colours of one chunk. Chunks beyond the map repeat its edge. */
  function make(ci: number, cj: number, tile: Tile | undefined): Chunk {
    const res = tile ? 1 : COARSE, n = CHUNK / res, h = new Float32Array((n + 1) * (n + 1));
    const ti = Math.floor(ci / PER), tj = Math.floor(cj / PER);
    const li = (ci - ti * PER) * CHUNK, lj = (cj - tj * PER) * CHUNK;
    let low = Infinity, high = -Infinity;
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const v = tile ? tile.height[(lj + j) * (TILE + 1) + li + i] : coarse!.height(ci * CHUNK + i * res, cj * CHUNK + j * res);
        h[j * (n + 1) + i] = v;
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
    const colors = new Uint8Array(n * n * 6), wet = new Uint8Array(n * n), wide = CELL * res;
    // sun and sky at each corner, so that shadows are soft
    const sunAt = new Float32Array((n + 1) * (n + 1)).fill(1), skyAt = sunAt.slice();
    if (look.relief)
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const m = j * (n + 1) + i, e = exposure(world, (ci * CHUNK + i * res) * CELL, (cj * CHUNK + j * res) * CELL, h[m]);
          sunAt[m] = e.sun;
          skyAt[m] = e.sky;
        }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        for (let t = 0; t < 2; t++) {
          const m = j * (n + 1) + i, a = h[m], b = h[m + 1], c = h[m + n + 1], d = h[m + n + 2];
          const dx = t ? d - c : b - a, dz = t ? c - a : d - b, mean = (a + d) / 2;
          const slope = Math.hypot(dx, dz) / wide;
          const facing = Math.max(0, (-dx * sun[0] + wide * sun[1] - dz * sun[2]) / Math.hypot(dx, wide, dz));
          const gi = ci * CHUNK + i * res, gj = cj * CHUNK + j * res;
          const kind = world.groundKind(gi, gj, mean, slope);
          const base = look.colors ? groundColor(world, kind, LAND[kind], gi, gj, mean, slope) : LAND[kind];
          if (kind === 0) wet[j * n + i] = 1;
          const k = (j * n + i) * 6 + t * 3, speckle = look.colors ? 0.975 + hash(gi * 2 + t, gj) * 0.05 : 0.94 + hash(i * 2 + t, j) * 0.12;
          const corner = t ? m + n + 1 : m + 1;
          const direct = facing * (sunAt[m] + sunAt[corner] + sunAt[m + n + 2]) / 3;
          const open = (skyAt[m] + skyAt[corner] + skyAt[m + n + 2]) / 3;
          for (let q = 0; q < 3; q++) {
            // warm sunlight, bluish light from the sky in the shade
            const light = look.relief ? [0.90, 0.84, 0.72][q] * direct + [0.58, 0.64, 0.76][q] * open : 0.45 + 0.68 * facing;
            colors[k + q] = Math.min(255, base[q] * light * speckle);
          }
        }
    return { x: ci * CHUNK * CELL, z: cj * CHUNK * CELL, res, h, colors, wet, low, high, trees: null };
  }

  /** The chunk to draw: in detail if wanted and here, else from the overview. */
  function chunkAt(ci: number, cj: number, detail: boolean): Chunk {
    const inside = ci >= i0 && cj >= j0 && ci < i1 && cj < j1;
    const tile = inside && (detail || !coarse) ? terrain.tile(Math.floor(ci / PER), Math.floor(cj / PER)) : undefined;
    // coarse and detailed versions are kept side by side
    const k = key(ci, cj) * 2 + (tile ? 1 : 0);
    let chunk = chunks.get(k);
    if (!chunk) chunks.set(k, chunk = make(ci, cj, tile));
    return chunk;
  }

  /** Trees and houses of one chunk: x, y, z, height, and 0 for a tree or 1 for a house. */
  function objects(chunk: Chunk): number[] {
    if (chunk.trees) return chunk.trees;
    const out: number[] = [];
    for (let n = 0; n < 200; n++) {
      const x = chunk.x + hash(chunk.x + n, chunk.z) * CHUNK * CELL, z = chunk.z + hash(chunk.x, chunk.z + n) * CHUNK * CELL;
      const what = world.cover(x, z);
      if (what === 'house') out.push(x, world.heightAt(x, z), z, 6 + hash(n, chunk.x) * 10, 1);
      else if (what === 'tree' && n < 45) out.push(x, world.heightAt(x, z), z, 9 + hash(n, chunk.x) * 9, 0);
    }
    return (chunk.trees = out);
  }

  /** Forgets the detail of a tile that is no longer kept. */
  renderBand.forget = (ti: number, tj: number) => {
    for (let cj = tj * PER; cj < (tj + 1) * PER; cj++)
      for (let ci = ti * PER; ci < (ti + 1) * PER; ci++) chunks.delete(key(ci, cj) * 2 + 1);
  };
  return renderBand;

  /** Renders rows y0..y1 of a W x H picture into pixels (RGBA). */
  function renderBand(view: View, moving: Face[], W: number, H: number, y0: number, y1: number, pixels: Uint32Array, depth: Float32Array): void {
    if (y1 <= y0) return;
    photo = view.realistic ? (painter ??= createPhoto(world)) : null;
    const F = W * 0.7;
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch),
      cr = Math.cos(view.roll), sr = Math.sin(view.roll);
    const [px, py, pz] = view.pos;
    const air = view.sky ?? FINE, { haze: HAZE, top: SKY_TOP, tint } = air;
    photo?.clouds(air);
    const clear = look.air ? Math.max(0, Math.min(1, (py - 1500) / 6000)) : 0;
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
            if (w > depth[index]) { depth[index] = w * 1.002; pixels[index] = ((pixels[index] >>> 24 === 0xfe ? 0xfd000000 : 0xff000000) | ((pixels[index] >>> 1) & 0x7f7f7f) + ((pixels[index] >>> 3) & 0x1f1f1f)) >>> 0; }
          continue;
        }
        for (let x = from; x <= to; x++, index++, w += dwx)
          if (w > depth[index]) { depth[index] = w; pixels[index] = rgba; }
      }
    };

    // the part of the band that holds aircraft, whose edges are smoothed at the end
    let edgeLeft = W, edgeRight = -1, edgeTop = y1, edgeBottom = y0 - 1;
    const outline = (xs: Float64Array, ys: Float64Array, n: number) => {
      for (let k = 0; k < n; k++) {
        if (xs[k] < edgeLeft) edgeLeft = xs[k];
        if (xs[k] > edgeRight) edgeRight = xs[k];
        if (ys[k] < edgeTop) edgeTop = ys[k];
        if (ys[k] > edgeBottom) edgeBottom = ys[k];
      }
    };

    // corners of a smoothly shaded face on the screen: place, depth and colour
    const ax = new Float64Array(20), ay = new Float64Array(20), aw = new Float64Array(20), ar = new Float64Array(20), ag = new Float64Array(20), ab = new Float64Array(20), aa = new Float64Array(20);

    const blend = (i: number, j: number, k: number) => {
      const x0 = ax[i], yy0 = ay[i], x1 = ax[j], yy1 = ay[j], x2 = ax[k], yy2 = ay[k];
      const area = (x1 - x0) * (yy2 - yy0) - (yy1 - yy0) * (x2 - x0);
      if (area === 0) return;
      const top = Math.max(y0, Math.ceil(Math.min(yy0, yy1, yy2) - 0.5)), bottom = Math.min(y1 - 1, Math.floor(Math.max(yy0, yy1, yy2) - 0.5));
      if (top > bottom) return;
      const left = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), right = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
      if (left > right) return;
      // how depth and colour change across and down the screen
      const across = (v: Float64Array) => ((v[j] - v[i]) * (yy2 - yy0) - (v[k] - v[i]) * (yy1 - yy0)) / area;
      const down = (v: Float64Array) => ((v[k] - v[i]) * (x1 - x0) - (v[j] - v[i]) * (x2 - x0)) / area;
      const wx = across(aw), wy = down(aw), rx = across(ar), ry = down(ar), gx = across(ag), gy = down(ag), bx = across(ab), by = down(ab);
      const sign = area > 0 ? 1 : -1;
      for (let y = top; y <= bottom; y++) {
        const row = y + 0.5;
        let from = left, to = right;
        for (let e = 0; e < 3; e++) {
          const px0 = e === 0 ? x0 : e === 1 ? x1 : x2, py0 = e === 0 ? yy0 : e === 1 ? yy1 : yy2;
          const ex = sign * ((e === 0 ? x1 : e === 1 ? x2 : x0) - px0), ey = sign * ((e === 0 ? yy1 : e === 1 ? yy2 : yy0) - py0);
          if (ey > 0) to = Math.min(to, Math.floor(px0 + (ex * (row - py0)) / ey - 0.5));
          else if (ey < 0) from = Math.max(from, Math.ceil(px0 + (ex * (row - py0)) / ey - 0.5));
          else if (ex * (row - py0) < 0) to = from - 1;
        }
        if (to < from) continue;
        const dx = from + 0.5 - x0, dy = row - yy0;
        let w = aw[i] + wx * dx + wy * dy, r = ar[i] + rx * dx + ry * dy, g = ag[i] + gx * dx + gy * dy, b = ab[i] + bx * dx + by * dy;
        let index = (y - y0) * W + from;
        for (let x = from; x <= to; x++, index++, w += wx, r += rx, g += gx, b += bx)
          if (w > depth[index]) {
            depth[index] = w;
            // the pixel middles at the rim can lie a hair outside the corners' colours
            pixels[index] = AIRCRAFT | ((b < 0 ? 0 : b > 255 ? 255 : b) << 16) | ((g < 0 ? 0 : g > 255 ? 255 : g) << 8) | (r < 0 ? 0 : r > 255 ? 255 : r);
          }
      }
    };

    /** As `draw`, with a colour at each corner. */
    const smooth = (colours: number[], bias: number) => {
      const distance = Math.hypot(cx[0], cyy[0], cz[0]);
      let haze = Math.min(1, distance / view.distance);
      haze *= haze;
      haze += (haze * haze - haze) * clear;
      let n = 0;
      const add = (x: number, y: number, z: number, e: number, f: number, t: number) => {
        const w = 1 / z, p = colours[e], q = colours[f];
        const r = Math.min(255, ((p >> 16) + ((q >> 16) - (p >> 16)) * t) * tint[0]);
        const g = Math.min(255, (((p >> 8) & 255) + (((q >> 8) & 255) - ((p >> 8) & 255)) * t) * tint[1]);
        const b = Math.min(255, ((p & 255) + ((q & 255) - (p & 255)) * t) * tint[2]);
        ax[n] = W / 2 + x * F * w; ay[n] = H / 2 - y * F * w; aw[n] = w * (1 + bias);
        ar[n] = r + (HAZE[0] - r) * haze; ag[n] = g + (HAZE[1] - g) * haze; ab[n] = b + (HAZE[2] - b) * haze;
        n++;
      };
      for (let e = 0; e < count; e++) {
        const f = e + 1 === count ? 0 : e + 1, za = cz[e], zb = cz[f];
        if (za > NEAR) add(cx[e], cyy[e], za, e, e, 0);
        if (za > NEAR !== zb > NEAR) {
          const t = (NEAR - za) / (zb - za);
          add(cx[e] + (cx[f] - cx[e]) * t, cyy[e] + (cyy[f] - cyy[e]) * t, NEAR, e, f, t);
        }
      }
      if (n < 3) return;
      outline(ax, ay, n);
      for (let k = 1; k + 1 < n; k++) blend(0, k, k + 1);
    };

    /** A see-through face over what is there: it hides nothing from what is drawn later. */
    const mist = (f: Flat) => {
      count = 0;
      for (const p of f.p) vertex(p[0], p[1], p[2]);
      let n = 0;
      for (let e = 0; e < count; e++) {
        if (cz[e] <= NEAR) return;
        const w = 1 / cz[e];
        sx[n] = W / 2 + cx[e] * F * w; syy[n] = H / 2 - cyy[e] * F * w; sw[n] = w; n++;
      }
      const k = Math.round(f.mist! * 256), r = Math.min(255, f.rgb[0] * tint[0]) * k, g = Math.min(255, f.rgb[1] * tint[1]) * k, b = Math.min(255, f.rgb[2] * tint[2]) * k;
      let top = y1, bottom = y0 - 1;
      for (let i = 0; i < n; i++) { top = Math.min(top, syy[i]); bottom = Math.max(bottom, syy[i]); }
      for (let y = Math.max(y0, Math.ceil(top - 0.5)); y <= Math.min(y1 - 1, Math.floor(bottom - 0.5)); y++) {
        // where the row crosses the outline; the faces are convex
        const row = y + 0.5;
        let lo = Infinity, hi = -Infinity, wlo = 0, whi = 0;
        for (let i = 0; i < n; i++) {
          const j = i + 1 === n ? 0 : i + 1;
          if ((syy[i] <= row) === (syy[j] <= row)) continue;
          const t = (row - syy[i]) / (syy[j] - syy[i]), x = sx[i] + (sx[j] - sx[i]) * t, w = sw[i] + (sw[j] - sw[i]) * t;
          if (x < lo) { lo = x; wlo = w; }
          if (x > hi) { hi = x; whi = w; }
        }
        for (let x = Math.max(0, Math.ceil(lo - 0.5)); x <= Math.min(W - 1, Math.floor(hi - 0.5)); x++) {
          const index = (y - y0) * W + x;
          if (wlo + ((whi - wlo) * (x + 0.5 - lo)) / (hi - lo || 1) <= depth[index]) continue;
          const c = pixels[index], keep = 256 - k;
          pixels[index] = (c & 0xff000000) | (((((c >>> 16) & 255) * keep + b) >> 8) << 16) | (((((c >>> 8) & 255) * keep + g) >> 8) << 8) | (((c & 255) * keep + r) >> 8);
        }
      }
    };

    /**
     * Light from a flame: each corner has its own colour and cover, blended between them and laid
     * over what is there. It shines by itself, so night does not dim it, and it hides nothing.
     */
    const flare = (f: Flat) => {
      count = 0;
      for (const p of f.p) vertex(p[0], p[1], p[2]);
      let haze = Math.min(1, Math.hypot(cx[0], cyy[0], cz[0]) / view.distance);
      haze *= haze;
      const lit = 1 - haze * haze;
      let n = 0;
      for (let e = 0; e < count; e++) {
        if (cz[e] <= NEAR) return;
        const w = 1 / cz[e], v = f.v![e];
        ax[n] = W / 2 + cx[e] * F * w; ay[n] = H / 2 - cyy[e] * F * w; aw[n] = w;
        ar[n] = ((v >>> 16) & 255) * lit; ag[n] = ((v >>> 8) & 255) * lit; ab[n] = (v & 255) * lit; aa[n] = (v >>> 24) * lit;
        n++;
      }
      for (let k = 1; k + 1 < n; k++) shineThrough(0, k, k + 1);
    };
    const shineThrough = (i: number, j: number, k: number) => {
      const x0 = ax[i], yy0 = ay[i], x1 = ax[j], yy1 = ay[j], x2 = ax[k], yy2 = ay[k];
      const area = (x1 - x0) * (yy2 - yy0) - (yy1 - yy0) * (x2 - x0);
      if (Math.abs(area) < 0.01) return;
      const top = Math.max(y0, Math.ceil(Math.min(yy0, yy1, yy2) - 0.5)), bottom = Math.min(y1 - 1, Math.floor(Math.max(yy0, yy1, yy2) - 0.5));
      const across = (v: Float64Array) => ((v[j] - v[i]) * (yy2 - yy0) - (v[k] - v[i]) * (yy1 - yy0)) / area;
      const down = (v: Float64Array) => ((v[k] - v[i]) * (x1 - x0) - (v[j] - v[i]) * (x2 - x0)) / area;
      const wx = across(aw), wy = down(aw), rx = across(ar), ry = down(ar), gx = across(ag), gy = down(ag), bx = across(ab), by = down(ab), ox = across(aa), oy = down(aa);
      for (let y = top; y <= bottom; y++) {
        const row = y + 0.5;
        // the two places where the row crosses the outline; each edge counts its upper end only, so that
        // neighbours never light the same pixel twice
        let lo = Infinity, hi = -Infinity;
        for (let e = 0; e < 3; e++) {
          const p = e === 0 ? i : e === 1 ? j : k, q = e === 0 ? j : e === 1 ? k : i;
          if ((ay[p] <= row) === (ay[q] <= row)) continue;
          const [high, low] = ay[p] < ay[q] ? [p, q] : [q, p];
          const x = ax[high] + ((ax[low] - ax[high]) * (row - ay[high])) / (ay[low] - ay[high]);
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
        const from = Math.max(0, Math.ceil(lo - 0.5)), to = Math.min(W - 1, Math.ceil(hi - 0.5) - 1);
        if (to < from) continue;
        const dx = from + 0.5 - x0, dy = row - yy0;
        let w = aw[i] + wx * dx + wy * dy, r = ar[i] + rx * dx + ry * dy, g = ag[i] + gx * dx + gy * dy, b = ab[i] + bx * dx + by * dy, a = aa[i] + ox * dx + oy * dy;
        for (let x = from, index = (y - y0) * W + from; x <= to; x++, index++, w += wx, r += rx, g += gx, b += bx, a += ox) {
          if (w * 1.002 <= depth[index]) continue;
          const c = pixels[index], keep = 1 - a / 255;
          let red = (c & 255) * keep + r, green = ((c >>> 8) & 255) * keep + g, blue = ((c >>> 16) & 255) * keep + b;
          red = red > 255 ? 255 : red < 0 ? 0 : red;
          green = green > 255 ? 255 : green < 0 ? 0 : green;
          blue = blue > 255 ? 255 : blue < 0 ? 0 : blue;
          pixels[index] = (c & 0xff000000) | (blue << 16) | (green << 8) | red;
        }
      }
    };

    /**
     * Steps along the outline of an aircraft are softened: where a pixel of it meets one that is not,
     * each takes some of the other's colour.
     */
    const soften = () => {
      const left = Math.max(1, Math.floor(edgeLeft) - 1), right = Math.min(W - 2, Math.ceil(edgeRight) + 1);
      const top = Math.max(y0, Math.floor(edgeTop) - 1), bottom = Math.min(y1 - 1, Math.ceil(edgeBottom) + 1);
      if (left > right || top > bottom) return;
      const wide = right - left + 3;
      let above = new Uint32Array(wide), here = new Uint32Array(wide);
      const read = (into: Uint32Array, y: number) => { const at = (y - y0) * W + left - 1; into.set(pixels.subarray(at, at + wide)); };
      read(above, top > y0 ? top - 1 : top);
      for (let y = top; y <= bottom; y++) {
        read(here, y);
        const row = (y - y0) * W + left - 1, below = y + 1 < y1 ? row + W : row;
        for (let i = 1; i + 1 < wide; i++) {
          const c = here[i], own = c >>> 24 === AIR_ALPHA;
          const a = above[i], d = pixels[below + i], l = here[i - 1], r = here[i + 1];
          let n = 0, red = 0, green = 0, blue = 0;
          if ((a >>> 24 === AIR_ALPHA) !== own) { n++; red += a & 255; green += (a >>> 8) & 255; blue += (a >>> 16) & 255; }
          if ((d >>> 24 === AIR_ALPHA) !== own) { n++; red += d & 255; green += (d >>> 8) & 255; blue += (d >>> 16) & 255; }
          if ((l >>> 24 === AIR_ALPHA) !== own) { n++; red += l & 255; green += (l >>> 8) & 255; blue += (l >>> 16) & 255; }
          if ((r >>> 24 === AIR_ALPHA) !== own) { n++; red += r & 255; green += (r >>> 8) & 255; blue += (r >>> 16) & 255; }
          // thin parts, with the outline on every side, are left as they are
          if (n === 0 || n === 4) continue;
          const k = n / 8, keep = 1 - k;
          pixels[row + i] = (c & 0xff000000) | (((c >>> 16) & 255) * keep + (blue / n) * k) << 16 | (((c >>> 8) & 255) * keep + (green / n) * k) << 8 | ((c & 255) * keep + (red / n) * k);
        }
        [above, here] = [here, above];
      }
      // the mark has served: the picture itself is solid
      for (let y = top; y <= bottom; y++)
        for (let index = (y - y0) * W + left - 1, end = index + right - left + 2; index <= end; index++) // with the outermost columns
          if (pixels[index] >>> 24 === AIR_ALPHA) pixels[index] |= 0xff000000;
    };

    /** Clips, projects and fills the polygon held in the scratch space. */
    const draw = (r: number, g: number, b: number, bias: number, shadow = false, ground = false, glow = false, mark = ground && photo ? 0xfe000000 : 0xff000000) => {
      let n = 0;
      if (!glow) {
        if (ground && !photo && air.season === 2 && !(b > r * 1.5)) { r += (225 - r) * 0.6; g += (230 - g) * 0.6; b += (238 - b) * 0.6; }
        r = Math.min(255, r * tint[0]); g = Math.min(255, g * tint[1]); b = Math.min(255, b * tint[2]);
      }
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
      haze += (haze * haze - haze) * clear; // no pow(): this runs for every polygon
      const rgba = ((mark | ((b + (HAZE[2] - b) * haze) << 16) | ((g + (HAZE[1] - g) * haze) << 8) | (r + (HAZE[0] - r) * haze))) >>> 0;
      if (mark === AIRCRAFT) outline(sx, syy, n);
      for (let k = 1; k + 1 < n; k++) fill(0, k, k + 1, rgba, shadow);
      // in the dark a distant lamp is still a point of light
      if (glow && air.night) {
        let x = 0, y = 0, w = 0;
        for (let k = 0; k < n; k++) { x += sx[k]; y += syy[k]; w += sw[k]; }
        x = Math.round(x / n) - 1; y = Math.round(y / n) - 1; w /= n;
        for (let j = Math.max(y0, y); j < Math.min(y1, y + 2); j++)
          for (let i = Math.max(0, x); i < Math.min(W, x + 2); i++) {
            const at = (j - y0) * W + i;
            if (w * 1.01 > depth[at]) { depth[at] = w * 1.01; pixels[at] = rgba; }
          }
      }
    };

    const polygon = (f: Flat) => {
      count = 0;
      for (const p of f.p) vertex(p[0], p[1], p[2]);
      if (f.v) { smooth(f.v, f.bias); return; }
      // floodlights: warm, and not dimmed by the night
      if (f.flood && air.night) draw(f.rgb[0] * 0.66, f.rgb[1] * 0.52, f.rgb[2] * 0.34, f.bias, f.shadow, false, true);
      else draw(f.rgb[0], f.rgb[1], f.rgb[2], f.bias, f.shadow, false, f.glow, f.air ? AIRCRAFT : undefined);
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

    /** The real buildings of a chunk: the large ones from further off, all of them close by. */
    const buildings = (ci: number, cj: number, slant: number) => {
      const ti = Math.floor(ci / PER), tj = Math.floor(cj / PER), detail = world.details?.get(`${ti},${tj}`);
      if (!detail) return;
      const chunk = (cj - tj * PER) * PER + ci - ti * PER, data = detail.buildings;
      const most = slant < 900 ? 420 : slant < 1800 ? 130 : 40;
      const end = Math.min(detail.start[chunk + 1], detail.start[chunk] + most);
      for (let n = detail.start[chunk]; n < end; n++) {
        const at = n * BUILDING;
        const x = detail.x + data.getUint16(at, true) * STEP, z = detail.z + data.getUint16(at + 2, true) * STEP;
        const long = data.getUint8(at + 4), wide = data.getUint8(at + 5), d = Math.hypot(x - px, z - pz);
        if (long * F < d * 5 || d > 2400) continue; // too small to make out
        const y = world.heightAt(x, z), levels = data.getUint8(at + 7), pick = (x * 7 + z * 3) & 1023;
        const h = levels ? levels * 3 + 0.5 : long * wide < 60 ? 3 : long * wide < 300 ? 5.5 + (pick % 3) : 8 + (pick % 4);
        const top = y + h + wide * 0.3;
        if (hidden(x, y + h / 2, z, long)) continue;
        const turn = (data.getUint8(at + 6) * Math.PI) / 180, ax = (Math.sin(turn) * long) / 2, az = (Math.cos(turn) * long) / 2;
        const bx = (Math.cos(turn) * wide) / 2, bz = (-Math.sin(turn) * wide) / 2;
        const wall = (photo ? CALM_WALLS : WALLS)[pick % 4], roof = (photo ? CALM_ROOFS : ROOFS)[(pick >> 2) % 3];
        const face = (shade: number, colour: readonly number[], points: number[]) => {
          count = 0;
          for (let k = 0; k < points.length; k += 3) vertex(points[k], points[k + 1], points[k + 2]);
          draw(colour[0] * shade, colour[1] * shade, colour[2] * shade, 0.0005);
        };
        const x0 = x - ax - bx, z0 = z - az - bz, x1 = x + ax - bx, z1 = z + az - bz, x2 = x + ax + bx, z2 = z + az + bz, x3 = x - ax + bx, z3 = z - az + bz;
        const h1 = y + h, low = y - 2;
        // only the walls turned to the viewer
        if ((px - x) * bx + (pz - z) * bz < 0) face(0.86, wall, [x0, low, z0, x1, low, z1, x1, h1, z1, x0, h1, z0]);
        else face(1.04, wall, [x3, low, z3, x2, low, z2, x2, h1, z2, x3, h1, z3]);
        if (d > 1000) { // far off: the long wall and the roof are all that shows
          face(1, roof, [x0, h1, z0, x1, h1, z1, x2, h1, z2, x3, h1, z3]);
          continue;
        }
        const fore = (px - x) * ax + (pz - z) * az > 0;
        if (fore) face(0.72, wall, [x1, low, z1, x2, low, z2, x2, h1, z2, x1, h1, z1]);
        else face(0.78, wall, [x0, low, z0, x3, low, z3, x3, h1, z3, x0, h1, z0]);
        if (long > 45 || levels > 4 || d > 650) { // flat
          face(1, roof, [x0, h1, z0, x1, h1, z1, x2, h1, z2, x3, h1, z3]);
          continue;
        }
        // a pitched roof: two slopes and the gable that is seen
        const ex = x + ax, ez = z + az, sx = x - ax, sz = z - az;
        face(0.9, roof, [x0, h1, z0, x1, h1, z1, ex, top, ez, sx, top, sz]);
        face(1.12, roof, [x3, h1, z3, x2, h1, z2, ex, top, ez, sx, top, sz]);
        if (fore) face(0.72, wall, [x1, h1, z1, x2, h1, z2, ex, top, ez]);
        else face(0.78, wall, [x0, h1, z0, x3, h1, z3, sx, top, sz]);
      }
    };

    // terrain: fine near the aircraft, coarse far away
    const span = CHUNK * CELL;
    const around = Math.ceil(view.distance / span) + 1;
    const hereI = Math.floor(px / span), hereJ = Math.floor(pz / span);
    for (let cj = hereJ - around; cj <= hereJ + around; cj++)
    for (let ci = hereI - around; ci <= hereI + around; ci++) {
      const mx = (ci + 0.5) * span, mz = (cj + 0.5) * span;
      const away = Math.hypot(mx - px, mz - pz);
      if (away > view.distance + span) continue;
      if (!coarse && (ci < i0 || cj < j0 || ci >= i1 || cj >= j1)) { // flat land or sea beyond the edge
        const edge = world.outside.height, beyond = LAND[world.outside.kind], x = ci * span, z = cj * span;
        if (hidden(mx, edge, mz, span * 0.71)) continue;
        count = 0;
        vertex(x, edge, z); vertex(x + span, edge, z); vertex(x + span, edge, z + span); vertex(x, edge, z + span);
        draw(beyond[0], beyond[1], beyond[2], 0);
        continue;
      }
      // the overview is enough to see whether any of it is in the picture
      const rough = chunkAt(ci, cj, false);
      const spare = rough.res > 1 ? 200 : 60; // peaks between the overview's samples
      if (hidden(mx, (rough.low + rough.high) / 2, mz, Math.hypot(span / 2, span / 2, (rough.high - rough.low) / 2 + spare))) continue;
      const slant = Math.hypot(away, py);
      const wanted = slant < 2500 ? 1 : slant < 5000 ? 2 : slant < 9000 ? 4 : slant < 22000 ? 8 : 16;
      const chunk = wanted < COARSE ? chunkAt(ci, cj, true) : rough;
      const { h, colors, wet, res } = chunk, n = CHUNK / res;
      const step = Math.max(1, wanted / res); // in samples of this chunk
      photo?.add(ci, cj, res, h, key(ci, cj) * 2 + (res === 1 ? 1 : 0));
      const corner = (i: number, j: number, drop = 0) => vertex(chunk.x + i * res * CELL, h[j * (n + 1) + i] - drop, chunk.z + j * res * CELL);
      for (let j = 0; j < n; j += step)
        for (let i = 0; i < n; i += step) {
          let k = ((j + (step >> 1)) * n + i + (step >> 1)) * 6;
          if (step * res > 1) { // water does not climb: take the colour of a corner that is on land
            const m = j * (n + 1) + i, up = step * (n + 1);
            const a = h[m], b = h[m + step], c = h[m + up], d = h[m + up + step];
            const top = Math.max(a, b, c, d);
            if (top - Math.min(a, b, c, d) > 3 && wet[k / 6]) {
              const ci2 = top === a || top === c ? i : i + step - 1, cj2 = top === a || top === b ? j : j + step - 1;
              k = (cj2 * n + ci2) * 6;
            }
          }
          count = 0; corner(i, j); corner(i + step, j); corner(i + step, j + step);
          draw(colors[k], colors[k + 1], colors[k + 2], 0, false, true);
          count = 0; corner(i, j); corner(i + step, j + step); corner(i, j + step);
          draw(colors[k + 3], colors[k + 4], colors[k + 5], 0, false, true);
        }
      // skirts hide the cracks between levels of detail
      if (chunk.high - chunk.low > 1)
        for (let s = 0; s < n; s += step)
          for (const [ai, aj, bi, bj] of [[s, 0, s + step, 0], [s, n, s + step, n], [0, s, 0, s + step], [n, s, n, s + step]]) {
            const k = (Math.min(aj, n - 1) * n + Math.min(ai, n - 1)) * 6, drop = Math.max(40, step * res * 12);
            count = 0;
            corner(ai, aj); corner(bi, bj); corner(bi, bj, drop); corner(ai, aj, drop);
            draw(colors[k], colors[k + 1], colors[k + 2], 0, false, true);
          }
      if (slant < 3500 && res === 1) buildings(ci, cj, slant);
      if (slant < 3500 && res === 1) {
        const list = objects(chunk);
        for (let n = 0; n < list.length; n += 5) {
          const x = list[n], y = list[n + 1], z = list[n + 2], h = list[n + 3], r = h * 0.35;
          if (hidden(x, y + h / 2, z, h * 2)) continue;
          if (photo && !list[n + 4]) { // a spruce, turned to the viewer: a shaded and a sunlit half
            for (const [side, shade] of [[-1, 0.7], [1, 1]]) {
              count = 0; vertex(x, y, z); vertex(x + side * r * cy, y + h * 0.22, z - side * r * sy); vertex(x, y + h * 1.1, z);
              draw(44 * shade, 74 * shade, 46 * shade, 0.0005);
            }
            continue;
          }
          if (photo && n % 10) continue; // the painted town already shows houses: half as many stand up
          if (list[n + 4]) { // a house: four walls and a flat roof
            const w = 11 + (n % 9), d = 8 + (n % 7), wall = (photo ? CALM_WALLS : WALLS)[n % 4], roof = (photo ? CALM_ROOFS : ROOFS)[n % 3];
            const corners = [[-w, -d], [w, -d], [w, d], [-w, d]];
            for (let e = 0; e < 4; e++) {
              const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4], shade = [0.85, 0.72, 1, 1.08][e];
              count = 0; vertex(x + ax, y - 2, z + az); vertex(x + bx, y - 2, z + bz); vertex(x + bx, y + h, z + bz); vertex(x + ax, y + h, z + az);
              draw(wall[0] * shade, wall[1] * shade, wall[2] * shade, 0.0005);
            }
            count = 0;
            for (const [ax, az] of corners) vertex(x + ax, y + h, z + az);
            draw(roof[0], roof[1], roof[2], 0.0006);
            continue;
          }
          for (const [ax, az, bx, bz, shade] of [[-r, -r, r, -r, 0.8], [r, -r, r, r, 0.7], [r, r, -r, r, 0.95], [-r, r, -r, -r, 1.1]]) {
            count = 0; vertex(x + ax, y, z + az); vertex(x + bx, y, z + bz); vertex(x, y + h, z);
            draw(40 * shade, (photo ? 72 : 102) * shade, 42 * shade, 0.0005);
          }
        }
      }
    }

    for (const { list, sizes, x, y, z, r } of groups) {
      const away = Math.hypot(x - px, z - pz);
      if (away - r > Math.max(view.distance, air.night ? 9000 : 0) || hidden(x, y, z, r)) continue;
      for (let n = 0; n < list.length; n++) {
        const f = list[n], d = Math.hypot(f.p[0][0] - px, f.p[0][2] - pz);
        const lamp = f.glow && air.night && d < 9000;
        if (lamp || d < view.distance && d < f.near && sizes[n] * F > d * 0.6) polygon(f);
      }
    }
    const misty: Flat[] = [];
    for (const f of moving) {
      if (f.mist) misty.push(lit(f, sun));
      else polygon(lit(f, sun));
    }
    // lines of OpenStreetMap: made into faces for a square when it first comes into sight
    if (world.details) {
      const span = CHUNK * CELL, reach = Math.min(view.distance, SEEN[0]), around = Math.ceil(reach / span);
      const hereI = Math.floor(px / span), hereJ = Math.floor(pz / span);
      for (let cj = hereJ - around; cj <= hereJ + around; cj++)
        for (let ci = hereI - around; ci <= hereI + around; ci++) {
          const detail = world.details.get(`${Math.floor(ci / PER)},${Math.floor(cj / PER)}`);
          const stretches = detail?.squares.get(squareId(ci, cj));
          if (!stretches) continue;
          const mx = (ci + 0.5) * span, mz = (cj + 0.5) * span, away = Math.hypot(mx - px, mz - pz);
          if (away > reach + span) continue;
          let made = lines.get(stretches);
          if (!made) {
            const list = roadFaces(stretches).map(f => lit(f, sun));
            let low = Infinity, high = -Infinity;
            for (const f of list) { low = Math.min(low, f.p[0][1]); high = Math.max(high, f.p[0][1]); }
            lines.set(stretches, made = { list, y: (low + high) / 2, r: Math.hypot(span, high - low) });
          }
          if (hidden(mx, made.y, mz, made.r)) continue;
          for (const f of made.list) if (away - span < f.near) polygon(f);
        }
    }
    photo?.paint({ px, py, pz, cy, sy, cp, sp, cr, sr, F, distance: view.distance, clear, sky: air }, W, H, y0, y1, pixels, depth);
    for (const f of misty) f.flare ? flare(f) : mist(f);
    soften();
  }
}
