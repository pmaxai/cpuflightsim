import { exposure, SUN } from './look';
import { CELL, hash, type World } from './world';

/*
 * The realistic ground: polygons only say where the ground is, and its colour is then found
 * for every pixel from (1) what grows there, kept in a map around the aircraft, (2) a fine
 * repeating texture for that kind of ground and (3) the light, smoothly between the corners.
 */
const enum M { water, farm, meadow, forest, town, rock, snow, alp }

const SIZE = 2048, MASK = SIZE - 1;   // cells in the map around the aircraft
const TEX = 512, TEXEL = 4;           // texture size and metres per texel: it repeats every 2 km
const HAZE = [186, 214, 236];
const OFF = 1 << 20;                    // keeps numbers positive, so that "| 0" rounds down
const PER_CELL = 1 / CELL, PER_TEXEL = 1 / TEXEL, NEAR_Z = 1 / 42, FINE = 1 / 11, BROAD = 1 / 610;

/** Repeating smooth noise: `cells` bumps across the texture. */
function noise(u: number, v: number, cells: number, seed: number): number {
  const x = (u * cells) / TEX, y = (v * cells) / TEX, i = Math.floor(x), j = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t), fx = s(x - i), fy = s(y - j);
  const at = (a: number, b: number) => hash((a % cells) + seed * 977, (b % cells) + seed * 131);
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx, low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
  return top + (low - top) * fy;
}

/** The nearest of one point per square, on a repeating grid: irregular patches. */
function patch(u: number, v: number, cells: number, stretch: number, seed: number) {
  const x = (u * cells) / TEX, y = (v * cells) / TEX;
  let best = 9, second = 9, id = 0;
  for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++)
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      const a = (i + cells) % cells, b = (j + cells) % cells;
      const dx = i + hash(a + seed, b) - x, dy = (j + hash(a, b + seed) - y) * stretch, d = Math.max(Math.abs(dx + dy * 0.35), Math.abs(dy - dx * 0.35));
      if (d < best) { second = best; best = d; id = a * 131 + b; } else if (d < second) second = d;
    }
  return { id, edge: ((second - best) * TEX) / cells }; // distance to the border, in texels (about)
}

type RGB = [number, number, number];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

const CROPS: RGB[] = [[92, 122, 58], [118, 134, 66], [74, 108, 50], [156, 146, 90], [134, 112, 80], [104, 128, 56], [176, 160, 102], [86, 116, 62]];
const PAINT: ((u: number, v: number) => RGB)[] = [
  (u, v) => scale([44, 80, 104], 0.96 + noise(u, v, 24, 1) * 0.08),
  (u, v) => { // farmland: long parcels of different crops, ploughed in rows, with hedges between
    const p = patch(u, v, 9, 2.6, 2), c = CROPS[Math.floor(hash(p.id, 5) * CROPS.length)];
    if (p.edge < 1.6) return hash(p.id, 9) < 0.45 ? [62, 86, 46] : [150, 140, 112];
    const rows = 1 + (((hash(p.id, 3) < 0.5 ? u + v : u - v) >> 1) & 1) * 0.06;
    return scale(c, rows * (0.9 + noise(u, v, 90, 4) * 0.2));
  },
  (u, v) => scale([96, 124, 60], 0.82 + noise(u, v, 16, 6) * 0.22 + noise(u, v, 128, 7) * 0.16),
  (u, v) => { // forest: crowns lit from one side, with dark gaps
    const p = patch(u, v, 170, 1, 8), q = patch(u + 1, v + 1, 170, 1, 8);
    const crown = p.id === q.id ? Math.min(1, p.edge / 2.5) : 0.25;
    const mixed = Math.max(0, Math.min(1, (noise(u, v, 23, 9) + noise(u, v, 61, 24) * 0.6 - 0.75) * 3));
    const stand: RGB = [44 + mixed * 18, 72 + mixed * 16, 43 + mixed * 3];
    return scale(stand, 0.6 + crown * 0.45 + hash(p.id, 11) * 0.3);
  },
  (u, v) => { // town: winding streets, roofs between gardens
    const block = patch(u, v, 26, 1, 12);
    if (block.edge < 1.7) return [122, 120, 116];
    const house = patch(u, v, 105, 1.3, 13), what = hash(house.id, 14);
    if (house.edge < 1.2 || what < 0.3) return scale([92, 112, 66], 0.85 + noise(u, v, 128, 15) * 0.3);
    const roof: RGB = what < 0.62 ? [148, 100, 82] : what < 0.78 ? [132, 120, 112] : what < 0.9 ? [166, 162, 154] : [110, 112, 116];
    return scale(roof, 0.85 + hash(house.id, 16) * 0.3);
  },
  (u, v) => { // rock: broken faces and gullies
    const n = noise(u, v + noise(u, v, 9, 17) * 60, 40, 18), m = noise(u * 3, v, 64, 19);
    return scale([134, 128, 120], 0.66 + n * 0.45 + m * 0.25);
  },
  (u, v) => scale([232, 237, 244], 0.93 + noise(u, v, 30, 20) * 0.09),
  (u, v) => { // high pasture with stones
    const n = noise(u, v, 20, 21);
    return noise(u, v, 110, 22) > 0.74 ? [138, 132, 118] : scale([116, 122, 76], 0.82 + n * 0.3 + noise(u, v, 200, 23) * 0.12);
  },
];

/** Each kind's texture in all sizes, as r, g, b in one number. */
function paintTextures(): Int32Array[][] {
  return PAINT.map(paint => {
    let level = new Int32Array(TEX * TEX);
    for (let v = 0; v < TEX; v++)
      for (let u = 0; u < TEX; u++) {
        const [r, g, b] = paint(u, v);
        level[v * TEX + u] = (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
      }
    const levels = [level];
    for (let n = TEX / 2; n >= 1; n /= 2) {
      const small = new Int32Array(n * n);
      for (let v = 0; v < n; v++)
        for (let u = 0; u < n; u++) {
          const k = v * 4 * n + u * 2, four = [level[k], level[k + 1], level[k + 2 * n], level[k + 2 * n + 1]];
          const mean = (shift: number) => four.reduce((s, c) => s + ((c >> shift) & 255), 0) >> 2;
          small[v * n + u] = (mean(16) << 16) | (mean(8) << 8) | mean(0);
        }
      levels.push(level = small);
    }
    return levels;
  });
}

export interface Camera { px: number; py: number; pz: number; cy: number; sy: number; cp: number; sp: number; cr: number; sr: number; F: number; distance: number; clear: number }

export function createPhoto(world: World) {
  const textures = paintTextures();
  const kinds = new Uint8Array(SIZE * SIZE), direct = new Uint8Array(SIZE * SIZE), open = new Uint8Array(SIZE * SIZE).fill(200);
  const filled = new Int32Array((SIZE / 16) * (SIZE / 16)).fill(-1); // which version of which chunk is in the map
  // 256 x 256 of smooth noise, two independent values
  const soft = new Float32Array(65536);
  for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) soft[v * 256 + u] = (noise(u * 2, v * 2, 32, 30) * 2 + noise(u * 2, v * 2, 96, 31)) / 3;

  const material = (gi: number, gj: number, h: number, slope: number): number => {
    const kind = world.groundKind(gi, gj, h, slope), { rock, snow } = world.peaks;
    const ragged = h + (soft[((gj >> 1) & 255) * 256 + ((gi >> 1) & 255)] - 0.5) * 420;
    if (kind === 0) return M.water;
    if (kind === 8 || kind === 9 || kind === 6) return M.town;
    if (kind === 5 || (ragged > snow && slope < 0.9)) return M.snow;
    if (kind === 4 || ragged > rock + 60 || slope > 1.1) return M.rock;
    if (ragged > rock - 140) return M.alp;
    if (kind === 7) return M.forest;
    return h > 850 || slope > 0.18 ? M.meadow : M.farm;
  };

  return {
    /** Writes a chunk of 16 x 16 cells into the map, unless it is there already. */
    add(ci: number, cj: number, res: number, h: Float32Array, version: number) {
      const slot = (cj & (SIZE / 16 - 1)) * (SIZE / 16) + (ci & (SIZE / 16 - 1));
      if (filled[slot] === version) return;
      filled[slot] = version;
      const n = 16 / res, sun = new Float32Array((n + 1) * (n + 1)), sky = sun.slice();
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const m = j * (n + 1) + i, x = (ci * 16 + i * res) * CELL, z = (cj * 16 + j * res) * CELL, e = exposure(world, x, z, h[m]);
          const span = res * CELL;
          const dx = (h[m + (i < n ? 1 : 0)] - h[m - (i > 0 ? 1 : 0)]) / (i > 0 && i < n ? 2 * span : span);
          const dz = (h[m + (j < n ? n + 1 : 0)] - h[m - (j > 0 ? n + 1 : 0)]) / (j > 0 && j < n ? 2 * span : span);
          sun[m] = e.sun * Math.max(0, (-dx * SUN[0] + SUN[1] - dz * SUN[2]) / Math.hypot(dx, 1, dz));
          sky[m] = e.sky;
        }
      const step = res === 1 ? 1 : 2; // far away, blocks of 2 x 2 cells are enough
      for (let j = 0; j < 16; j += step)
        for (let i = 0; i < 16; i += step) {
          const a = Math.floor(i / res), b = Math.floor(j / res), u = i / res - a, v = j / res - b, m = b * (n + 1) + a;
          const mix = (f: Float32Array) => (f[m] * (1 - u) + f[m + 1] * u) * (1 - v) + (f[m + n + 1] * (1 - u) + f[m + n + 2] * u) * v;
          const p = h[m], q = h[m + 1], r = h[m + n + 1], s = h[m + n + 2];
          const slope = Math.hypot(q - p + s - r, r - p + s - q) / (2 * res * CELL);
          const kind = material(ci * 16 + i, cj * 16 + j, mix(h), slope), d = mix(sun) * 255, o = mix(sky) * 200;
          for (let y = 0; y < step; y++)
            for (let x = 0; x < step; x++) {
              const k = (((cj * 16 + j + y) & MASK) * SIZE) + ((ci * 16 + i + x) & MASK);
              kinds[k] = kind;
              direct[k] = d;
              open[k] = o;
            }
        }
    },

    /** Colours the ground and sky pixels of rows y0..y1. Ground pixels are marked by their alpha. */
    paint(c: Camera, W: number, H: number, y0: number, y1: number, pixels: Uint32Array, depth: Float32Array) {
      const { px, py, pz, F } = c;
      let index = 0;
      for (let y = y0; y < y1; y++) {
        // the ray through the first pixel of the row, and its change from pixel to pixel (at distance 1 ahead)
        const v = (H / 2 - y - 0.5) / F, u0 = (0.5 - W / 2) / F;
        const a0 = u0 * c.cr + v * c.sr, c0 = -u0 * c.sr + v * c.cr, da = c.cr / F, dc = -c.sr / F;
        const up0 = c0 * c.cp + c.sp, b0 = -c0 * c.sp + c.cp, dup = dc * c.cp, db = -dc * c.sp;
        let rx = a0 * c.cy + b0 * c.sy, rz = -a0 * c.sy + b0 * c.cy, ry = up0;
        const drx = da * c.cy + db * c.sy, drz = -da * c.sy + db * c.cy, dry = dup;
        // light and haze change slowly: they are worked out every few pixels, the texture for each
        let done = -2, until = 0, last = 0, mr = 0, mg = 0, mb = 0, ar = 0, ag = 0, ab = 0, level = 0, flat = 0, haze = 0;
        for (let x = 0; x < W; x++, index++, rx += drx, ry += dry, rz += drz) {
          const mark = pixels[index] >>> 24;
          if (mark === 0xff) continue;
          const w = depth[index];
          if (w === 0) continue;
          // the ground is coloured for every second pixel: the next one takes the same
          if (done === x - 1 && w < last * 1.02 && w > last * 0.98) { pixels[index] = pixels[index - 1]; continue; }
          const z = 1 / w, wx = px + rx * z, wz = pz + rz * z;
          // bend the borders between kinds of ground, coarsely and finely
          const nk = ((((wz * NEAR_Z + OFF) | 0) & 255) << 8) | (((wx * NEAR_Z + OFF) | 0) & 255);
          const fk = ((((wz * FINE + OFF) | 0) & 255) << 8) | (((wx * FINE + OFF) | 0) & 255);
          const kx = wx + (soft[nk] - 0.5) * 170 + (soft[fk] - 0.5) * 60, kz = wz + (soft[nk ^ 0x5a3c] - 0.5) * 170 + (soft[fk ^ 0x3c5a] - 0.5) * 60;
          const kind = kinds[((((kz * PER_CELL + OFF + 0.5) | 0) & MASK) * SIZE) + (((kx * PER_CELL + OFF + 0.5) | 0) & MASK)];
          if (x >= until || w > last * 1.03 || w < last * 0.97) {
            until = x + 6;
            const far = z * Math.sqrt(rx * rx + ry * ry + rz * rz);
            // light, smoothly between the four corners
            const gx = wx * PER_CELL + OFF, gz = wz * PER_CELL + OFF, i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j;
            const r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0i = i & MASK, c1i = (i + 1) & MASK;
            const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
            const sun = (direct[r0 + c0i] * w00 + direct[r0 + c1i] * w10 + direct[r1 + c0i] * w01 + direct[r1 + c1i] * w11) / 255;
            const sky = (open[r0 + c0i] * w00 + open[r0 + c1i] * w10 + open[r1 + c0i] * w01 + open[r1 + c1i] * w11) / 200;
            // the texture's size that suits the distance; flat views need a smaller one
            const steep = Math.abs(ry) * z / far;
            const texels = (far / F) / (TEXEL * Math.sqrt(Math.max(0.1, steep)));
            level = 0;
            while (level < 9 && texels > 1.4 * (1 << level)) level++;
            flat = 1 - steep;
            flat = flat * flat * flat * 0.85;
            haze = Math.min(1, far / c.distance);
            haze *= haze;
            haze += (haze * haze - haze) * c.clear;
            // broad patches of lighter and darker, so that the repeats do not show
            const tint = (0.88 + soft[((((wz * BROAD + OFF) | 0) & 255) << 8) | (((wx * BROAD + OFF) | 0) & 255)] * 0.24) * (mark === 0xfd ? 0.6 : 1) * (1 - haze);
            mr = (1.02 * sun + 0.50 * sky) * tint; mg = (0.95 * sun + 0.55 * sky) * tint; mb = (0.82 * sun + 0.66 * sky) * tint;
            ar = HAZE[0] * haze; ag = HAZE[1] * haze; ab = HAZE[2] * haze;
          }
          last = w;
          const n = TEX >> level, s = PER_TEXEL / (1 << level);
          const texel = textures[kind][level][((((wz * s + OFF) | 0) & (n - 1)) * n) + (((wx * s + OFF) | 0) & (n - 1))];
          let r = ((texel >> 16) & 255) * mr + ar, g = ((texel >> 8) & 255) * mg + ag, b = (texel & 255) * mb + ab;
          if (kind === M.water) { // mirrors the sky when seen flat
            const m = flat * (1 - haze);
            r += (HAZE[0] - r) * m; g += (HAZE[1] - g) * m; b += (HAZE[2] - b) * m;
          }
          pixels[index] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
          done = x;
        }
        // clouds at 3500 m, seen from below
        if (py >= 3300) continue;
        index -= W;
        let cx = a0 * c.cy + b0 * c.sy, cz = -a0 * c.sy + b0 * c.cy, cu = up0;
        for (let x = 0; x < W; x++, index++, cx += drx, cu += dry, cz += drz) {
          if (depth[index] !== 0 || cu <= 0.012) continue;
          const t = (3500 - py) / cu, wx = px + cx * t, wz = pz + cz * t;
          const gx = wx / 130, gz = wz / 130, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
          const at = (a: number, b: number) => soft[((b & 255) << 8) | (a & 255)];
          const big = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz;
          const wisps = soft[((((wz / 31) | 0) & 255) << 8) | (((wx / 31) | 0) & 255)];
          let cover = Math.min(1, (big * 0.8 + wisps * 0.2 - 0.52) * 4);
          if (cover <= 0) continue;
          cover *= Math.max(0, 1 - t * Math.sqrt(cx * cx + cz * cz) / 60000);
          const p = pixels[index], r = p & 255, g = (p >> 8) & 255, b = (p >> 16) & 255;
          pixels[index] = 0xff000000 | ((b + (250 - b) * cover) << 16) | ((g + (249 - g) * cover) << 8) | (r + (248 - r) * cover);
        }
      }
    },
  };
}
