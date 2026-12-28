import { exposure, SUN } from './look';
import { CELL, hash, TILE, type World } from './world';
import type { Sky } from './weather';

/*
 * The realistic ground: polygons only say where the ground is, and its colour is then found
 * for every pixel from (1) what grows there, kept in a map around the aircraft, (2) a fine
 * repeating texture for that kind of ground and (3) the light, smoothly between the corners.
 */
const enum M { water, farm, meadow, forest, town, rock, snow, alp, city }
const WARP = 1024, WARP_PER = 1 / 3, BENT = 1.5; // a table that bends the borders between kinds of ground: 3 km, repeating

const SIZE = 2048, MASK = SIZE - 1;   // cells in the map around the aircraft
const TEX = 512, TEXEL = 4;           // texture size and metres per texel: it repeats every 2 km
const OFF = 1 << 20;                    // keeps numbers positive, so that "| 0" rounds down
const PER_CELL = 1 / CELL, PER_TEXEL = 1 / TEXEL, BROAD = 1 / 610;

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
/** Districts of 400 m, each with its own direction of streets. Returns coordinates along its streets. */
function district(u: number, v: number, seed: number) {
  const cells = 5, x = (u * cells) / TEX, y = (v * cells) / TEX;
  let best = 1e9, second = 1e9, id = 0, dx = 0, dy = 0;
  for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++)
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      const a = (i + cells) % cells, b = (j + cells) % cells;
      const ex = x - i - 0.2 - 0.6 * hash(a + seed, b), ey = y - j - 0.2 - 0.6 * hash(a, b + seed), d = Math.hypot(ex, ey);
      if (d < best) { second = best; best = d; id = a * 17 + b; dx = ex; dy = ey; } else if (d < second) second = d;
    }
  const turn = hash(id, seed) * Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn), size = TEX / cells;
  return { id, a: (dx * c + dy * s) * size + 512, b: (dy * c - dx * s) * size + 512, avenue: ((second - best) * size) < 3.5 };
}
const STREET: RGB = [104, 103, 102], AVENUE: RGB = [146, 142, 134];
const ROOF: RGB[] = [[146, 92, 74], [132, 84, 70], [126, 116, 108], [152, 146, 136], [104, 104, 108], [162, 112, 86]];
const garden = (u: number, v: number): RGB => scale([84, 106, 62], 0.75 + noise(u, v, 150, 15) * 0.5);

const PAINT: ((u: number, v: number) => RGB)[] = [
  // water: calm patches and darker ones ruffled by the wind, with a fine ripple
  (u, v) => scale([44, 80, 104], 0.9 + noise(u, v, 7, 2) * 0.12 + noise(u, v * 3, 24, 1) * 0.07 + noise(u, v * 2, 110, 3) * 0.07),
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
  (u, v) => { // suburbs and villages: houses with gardens along streets
    const d = district(u, v, 12);
    if (d.avenue) return AVENUE;
    const across = d.b % 17, along = d.a % 40;
    if (across < 2 || along < 2) return STREET;
    const i = Math.floor(d.a / 5), j = Math.floor(d.b / 17) * 2 + (across > 9.5 ? 1 : 0);
    const front = across < 8 ? across > 3 : across > 11 && across < 16; // houses stand back from the street
    if (front && d.a % 5 > 1.3 && hash(i + d.id * 91, j) > 0.25) return scale(ROOF[Math.floor(hash(i, j + d.id) * ROOF.length)], 0.9 + hash(j, i) * 0.2);
    return garden(u, v);
  },
  (u, v) => { // rock: broken faces and ledges, without a direction that would show as streaks
    const n = noise(u + noise(u, v, 9, 16) * 50, v + noise(u, v, 9, 17) * 50, 34, 18), m = noise(u, v, 140, 19);
    return scale([134, 128, 120], 0.72 + n * 0.4 + m * 0.2);
  },
  (u, v) => scale([232, 237, 244], 0.93 + noise(u, v, 30, 20) * 0.09),
  (u, v) => { // high pasture with stones
    const n = noise(u, v, 20, 21);
    const grass = scale([116, 122, 76], 0.82 + n * 0.3 + noise(u, v, 200, 23) * 0.12);
    const stony = Math.max(0, Math.min(1, (noise(u, v, 70, 22) * 0.6 + noise(u, v, 190, 25) * 0.4 - 0.6) * 4));
    return [grass[0] + (138 - grass[0]) * stony, grass[1] + (132 - grass[1]) * stony, grass[2] + (118 - grass[2]) * stony];
  },
  (u, v) => { // inner city: blocks built all round, with yards, squares and parks
    const d = district(u, v, 33);
    if (d.avenue) return AVENUE;
    const along = d.a % 25, across = d.b % 19;
    if (along < 2.6 || across < 2.6) return STREET;
    const i = Math.floor(d.a / 25) + d.id * 53, j = Math.floor(d.b / 19);
    if (hash(i, j) < 0.09) return garden(u, v);
    const deep = Math.min(along - 2.6, 25 - along, across - 2.6, 19 - across); // from the block's edge
    if (deep > 4.5) return hash(i + 7, j) < 0.4 ? garden(u, v) : [112, 106, 100];
    const house = Math.floor((along + across * 3) / 8), c = ROOF[Math.floor(hash(i * 7 + house, j) * ROOF.length)];
    return scale(c, deep < 2.3 ? 1.08 : 0.82); // the two sides of a roof
  },
];

const WHITE: RGB = [228, 233, 241], RUST: RGB = [176, 104, 40];
const toward = (c: RGB, to: RGB, k: number): RGB => [c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k, c[2] + (to[2] - c[2]) * k];
/** What autumn (1) and winter (2) do to each kind of ground. */
function seasonal(kind: number, season: number, c: RGB, u: number, v: number): RGB {
  if (season === 0 || kind === M.water || kind === M.snow) return c;
  const n = noise(u, v, 70, 51), green = c[1] - Math.max(c[0], c[2]) > 8;
  if (season === 1) {
    if (kind === M.forest) return toward(c, RUST, Math.max(0, noise(u, v, 90, 50) - 0.35) * 1.3);
    return green ? [c[0] * 1.2, c[1] * 0.95, c[2] * 0.8] : c;
  }
  // snow lies on the crowns: a fine grain, a little more here than there (broad blotches looked like camouflage)
  if (kind === M.forest) return toward(c, WHITE, Math.max(0.08, Math.min(0.7, 0.32 + (noise(u, v, 230, 52) - 0.5) * 1.5 + (noise(u, v, 26, 53) - 0.5) * 0.35)));
  if (kind === M.rock) return toward(c, WHITE, Math.max(0, Math.min(1, (n - 0.3) * 1.8)));
  if (kind === M.town || kind === M.city) return toward(c, WHITE, 0.25 + n * 0.45);
  return toward(c, WHITE, 0.72 + n * 0.25);
}

/** How bright a spot of town is at night: lamps along the same streets as by day, and a lit window here and there. */
function lampAt(city: boolean, u: number, v: number): number {
  const d = district(u, v, city ? 33 : 12), across = d.b % (city ? 19 : 17), along = d.a % (city ? 25 : 40), wide = city ? 2.6 : 2;
  if (d.avenue) return (Math.floor(d.a + d.b) % 4 === 0 ? 255 : 120);
  if (across < wide || along < wide) return Math.floor(across < wide ? d.a : d.b) % (city ? 5 : 7) < 2 ? 255 : city ? 60 : 24;
  return hash(Math.floor(d.a / 2) + d.id * 31, Math.floor(d.b / 2)) < (city ? 0.09 : 0.03) ? 190 : city ? 14 : 4;
}
/** The lamps of village and city in all sizes: seen from far off they merge into a glow. */
function paintLamps(): Uint8Array[][] {
  return [false, true].map(city => {
    let level = new Uint8Array(TEX * TEX);
    for (let v = 0; v < TEX; v++) for (let u = 0; u < TEX; u++) level[v * TEX + u] = lampAt(city, u, v);
    const levels = [level];
    for (let n = TEX / 2; n >= 1; n /= 2) {
      const small = new Uint8Array(n * n);
      for (let v = 0; v < n; v++)
        for (let u = 0; u < n; u++) {
          const k = v * 4 * n + u * 2;
          small[v * n + u] = (level[k] + level[k + 1] + level[k + 2 * n] + level[k + 2 * n + 1]) >> 2;
        }
      levels.push(level = small);
    }
    return levels;
  });
}

/** Each kind's texture in all sizes, as r, g, b in one number. */
function paintTextures(season: number): Int32Array[][] {
  return PAINT.map((paint, kind) => {
    let level = new Int32Array(TEX * TEX);
    for (let v = 0; v < TEX; v++)
      for (let u = 0; u < TEX; u++) {
        const [r, g, b] = seasonal(kind, season, paint(u, v), u, v);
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

export interface Camera { px: number; py: number; pz: number; cy: number; sy: number; cp: number; sp: number; cr: number; sr: number; F: number; distance: number; clear: number; sky: Sky }

export function createPhoto(world: World) {
  const seasons: Int32Array[][][] = [];
  let glow: Uint8Array[][] | undefined; // made on the first night
  const kinds = new Uint8Array(SIZE * SIZE), direct = new Uint8Array(SIZE * SIZE), open = new Uint8Array(SIZE * SIZE).fill(200);
  const filled = new Int32Array((SIZE / 16) * (SIZE / 16)).fill(-1); // which version of which chunk is in the map
  // 256 x 256 of smooth noise, two independent values
  const soft = new Float32Array(65536);
  for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) soft[v * 256 + u] = (noise(u * 2, v * 2, 32, 30) * 2 + noise(u * 2, v * 2, 96, 31)) / 3;

  // the bends are worked out every 6 m; in between they are blended and frayed, or borders would show teeth close up
  const coarse = new Float32Array(512 * 512 * 2), bend = new Int8Array(WARP * WARP * 2); // in steps of BENT metres: small, so that it stays in the processor's cache
  for (let v = 0; v < 512; v++)
    for (let u = 0; u < 512; u++)
      for (let k = 0; k < 2; k++)
        coarse[(v * 512 + u) * 2 + k] = (noise(u, v, 24, 40 + k) - 0.5) * 210 + (noise(u, v, 80, 42 + k) - 0.5) * 80 + (noise(u, v, 210, 44 + k) - 0.5) * 30;
  for (let v = 0; v < WARP; v++)
    for (let u = 0; u < WARP; u++)
      for (let k = 0; k < 2; k++) {
        const at = (i: number, j: number) => coarse[((j & 511) * 512 + (i & 511)) * 2 + k];
        const i = u >> 1, j = v >> 1;
        bend[(v * WARP + u) * 2 + k] = Math.round(((at(i, j) + at(i + (u & 1), j) + at(i, j + (v & 1)) + at(i + (u & 1), j + (v & 1))) / 4 + (hash(u + k * 1031, v) - 0.5) * 7) / BENT);
      }
  /** How much cloud stands at a spot of the cloud deck, up to 1 (nothing or less: clear sky). */
  const cloudAt = (wx: number, wz: number, threshold: number) => {
    const gx = wx / 130, gz = wz / 130, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const a = i & 255, b = (i + 1) & 255, c = (j & 255) << 8, d = ((j + 1) & 255) << 8;
    const big = (soft[c | a] * (1 - fx) + soft[c | b] * fx) * (1 - fz) + (soft[d | a] * (1 - fx) + soft[d | b] * fx) * fz;
    const wisps = soft[((((wz / 31) | 0) & 255) << 8) | (((wx / 31) | 0) & 255)];
    return Math.min(1, (big * 0.8 + wisps * 0.2 - threshold) * 4);
  };
  const coverAt = (i: number, j: number) => {
    const ti = Math.floor(i / TILE), tj = Math.floor(j / TILE), tile = world.terrain.tile(ti, tj);
    return tile ? tile.cover[(j - tj * TILE) * (TILE + 1) + i - ti * TILE] : world.terrain.coarse?.cover(i, j);
  };
  const builtUp = (i: number, j: number) => coverAt(i, j) === 2;

  const material = (gi: number, gj: number, h: number, slope: number): number => {
    const kind = world.groundKind(gi, gj, h, slope), { rock, snow } = world.peaks;
    const mapped = coverAt(gi, gj) ?? 0; // 4 to 9: forest, farmland, grass, other open land, rock, ice (see tools/bake.ts)
    const ragged = h + (soft[((gj >> 1) & 255) * 256 + ((gi >> 1) & 255)] - 0.5) * 420;
    if (kind === 0) return M.water;
    if (kind === 8 || kind === 9 || kind === 6 || builtUp(gi, gj)) // the middle of a large town is built densely
      return builtUp(gi - 12, gj) && builtUp(gi + 12, gj) && builtUp(gi, gj - 12) && builtUp(gi, gj + 12) ? M.city : M.town;
    if (kind === 5 ? slope < 0.85 : ragged > snow && slope < 0.85) return M.snow; // too steep and the rock shows
    if (kind === 4 || ragged > rock + 60 || slope > 1.1) return M.rock;
    if (mapped === 4) return M.forest; // where OpenStreetMap says wood stands, it stands
    if (ragged > rock - 140) return M.alp;
    if (mapped === 5) return M.farm;
    if (mapped === 6) return M.meadow;
    if (kind === 7) return M.forest;
    if (coverAt(gi, gj) === 3) return M.meadow; // airfields and the circuit are mown grass
    return h > 850 || slope > 0.18 ? M.meadow : M.farm;
  };

  let overhead = 1e9; // the cloud cover whose shadows are in the map; 1e9: none

  return {
    /** Tells which clouds throw shadows. A change of weather has the map filled afresh. */
    clouds(air: Sky) {
      const now = !air.night && air.sun > 0.5 ? air.cloud : 1e9;
      if (now !== overhead) filled.fill(-1);
      overhead = now;
    },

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
      // one kind of ground per cell, near and far: coarser blocks showed as stairs
      for (let j = 0; j < 16; j++)
        for (let i = 0; i < 16; i++) {
          const a = Math.floor(i / res), b = Math.floor(j / res), u = i / res - a, v = j / res - b, m = b * (n + 1) + a;
          const mix = (f: Float32Array) => (f[m] * (1 - u) + f[m + 1] * u) * (1 - v) + (f[m + n + 1] * (1 - u) + f[m + n + 2] * u) * v;
          const p = h[m], q = h[m + 1], r = h[m + n + 1], s = h[m + n + 2];
          const slope = Math.hypot(q - p + s - r, r - p + s - q) / (2 * res * CELL);
          const y = mix(h), kind = material(ci * 16 + i, cj * 16 + j, y, slope), o = mix(sky) * 200;
          let d = mix(sun) * 255;
          // is there a cloud between here and the sun? (the clouds stand still, so this is worked out once)
          const t = (3500 - y) / SUN[1];
          // airfields are left in the sun: runway and buildings are not drawn with shadows, so the grass would not match
          if (overhead < 1e9 && t > 0 && coverAt(ci * 16 + i, cj * 16 + j) !== 3) d *= 1 - 0.7 * Math.max(0, cloudAt((ci * 16 + i) * CELL + SUN[0] * t, (cj * 16 + j) * CELL + SUN[2] * t, overhead));
          const k = (((cj * 16 + j) & MASK) * SIZE) + ((ci * 16 + i) & MASK);
          kinds[k] = kind;
          direct[k] = d;
          open[k] = o;
        }
    },

    /** Colours the ground and sky pixels of rows y0..y1. Ground pixels are marked by their alpha. */
    paint(c: Camera, W: number, H: number, y0: number, y1: number, pixels: Uint32Array, depth: Float32Array) {
      const { px, py, pz, F, sky: air } = c, HAZE = air.haze, { tint: light, night, cloud: threshold, cloudRgb } = air;
      const textures = (seasons[air.season] ??= paintTextures(air.season));
      let index = 0;
      // where the sun or moon falls on the picture, if it is ahead
      let orb = air.orb, orbX = 0, orbY = 0;
      if (orb) {
        const [ox, oy, oz] = orb.dir, a = ox * c.cy - oz * c.sy, b = ox * c.sy + oz * c.cy;
        const up = oy * c.cp - b * c.sp, ahead = oy * c.sp + b * c.cp;
        if (ahead > 0.3) {
          orbX = W / 2 + (F * (a * c.cr - up * c.sr)) / ahead;
          orbY = H / 2 - (F * (a * c.sr + up * c.cr)) / ahead;
        } else orb = null;
      }
      // clouds throw shadows when the sun is out; water and air take on the colour of the sky above
      const shade = !night && air.sun > 0.5;
      const BLUE = [0, 1, 2].map(n => HAZE[n] * 0.45 + air.top[n] * 0.55);
      const discR = orb ? orb.size * F : 0, glowR = orb ? orb.glow * F : 0;
      for (let y = y0; y < y1; y++) {
        // the ray through the first pixel of the row, and its change from pixel to pixel (at distance 1 ahead)
        const v = (H / 2 - y - 0.5) / F, u0 = (0.5 - W / 2) / F;
        const a0 = u0 * c.cr + v * c.sr, c0 = -u0 * c.sr + v * c.cr, da = c.cr / F, dc = -c.sr / F;
        const up0 = c0 * c.cp + c.sp, b0 = -c0 * c.sp + c.cp, dup = dc * c.cp, db = -dc * c.sp;
        let rx = a0 * c.cy + b0 * c.sy, rz = -a0 * c.sy + b0 * c.cy, ry = up0;
        const drx = da * c.cy + db * c.sy, drz = -da * c.sy + db * c.cy, dry = dup;
        // light and haze change slowly: they are worked out every few pixels, the texture for each
        let done = -2, until = 0, last = 0, mr = 0, mg = 0, mb = 0, tree = 0, tr = 0, tg = 0, tb = 0, ar = 0, ag = 0, ab = 0, level = 0, flat = 0, haze = 0;
        for (let x = 0; x < W; x++, index++, rx += drx, ry += dry, rz += drz) {
          const mark = pixels[index] >>> 24;
          if (mark !== 0xfe && mark !== 0xfd) continue; // only the ground is textured
          const w = depth[index];
          if (w === 0) continue;
          // EXPERIMENT: every second row takes the colour of the row above where the ground runs on
          if ((globalThis as any).ROWS2 && (y & 1) && y > y0) { const a = depth[index - W]; if (a < w * 1.02 && a > w * 0.96) { pixels[index] = pixels[index - W]; continue; } }
          // the ground is coloured for every second pixel: the next one takes the same
          if (done === x - 1 && w < last * 1.02 && w > last * 0.98) { pixels[index] = pixels[index - 1]; continue; }
          const z = 1 / w, wx = px + rx * z, wz = pz + rz * z;
          // bend the borders between kinds of ground
          const k = (((((wz * WARP_PER + OFF) | 0) & (WARP - 1)) * WARP) + (((wx * WARP_PER + OFF) | 0) & (WARP - 1))) * 2;
          const bx = bend[k] * BENT, bz = bend[k + 1] * BENT;
          let kind = kinds[(((((wz + bz) * PER_CELL + OFF + 0.5) | 0) & MASK) * SIZE) + ((((wx + bx) * PER_CELL + OFF + 0.5) | 0) & MASK)];
          // narrow rivers must not be bent to pieces: near water, go by how much water the four cells around hold
          const qx = wx * PER_CELL + OFF, qz = wz * PER_CELL + OFF;
          const beside = kinds[((((qz + 0.5) | 0) & MASK) * SIZE) + (((qx + 0.5) | 0) & MASK)];
          let shallow = 0;
          if (kind === M.water || beside === M.water) {
            const i = qx | 0, j = qz | 0, fx = qx - i + (soft[k >> 3 & 65535] - 0.5) * 0.3, fz = qz - j;
            const r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0 = i & MASK, c1 = (i + 1) & MASK;
            const share = (kinds[r0 + c0] === M.water ? (1 - fx) * (1 - fz) : 0) + (kinds[r0 + c1] === M.water ? fx * (1 - fz) : 0)
              + (kinds[r1 + c0] === M.water ? (1 - fx) * fz : 0) + (kinds[r1 + c1] === M.water ? fx * fz : 0);
            if (share > 0.38) { kind = M.water; shallow = share < 0.9 ? (0.9 - share) * 1.9 : 0; }
            else if (kind === M.water) kind = beside === M.water ? M.meadow : beside;
          }
          const jump = x === 0 || w > last * 1.03 || w < last * 0.97;
          if (x >= until || jump) {
            until = x + 6;
            const far = z * Math.sqrt(rx * rx + ry * ry + rz * rz);
            // light, smoothly between the four corners
            const gx = wx * PER_CELL + OFF, gz = wz * PER_CELL + OFF, i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j;
            const r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0i = i & MASK, c1i = (i + 1) & MASK;
            const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
            const sun = (direct[r0 + c0i] * w00 + direct[r0 + c1i] * w10 + direct[r1 + c0i] * w01 + direct[r1 + c1i] * w11) / 255;
            const sky = (open[r0 + c0i] * w00 + open[r0 + c1i] * w10 + open[r1 + c0i] * w01 + open[r1 + c1i] * w11) / 200;
            const up = py + ry * z; // height of the ground here
            // the air between is bluish, more of it the further and the lower one looks
            const veil = far / (far + 22000) * (up < 600 ? 0.8 : 0.8 * Math.max(0, 1 - (up - 600) / 2500));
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
            const tint = (0.88 + soft[((((wz * BROAD + OFF) | 0) & 255) << 8) | (((wx * BROAD + OFF) | 0) & 255)] * 0.24) * (mark === 0xfd ? 0.6 : 1) * (1 - haze) * (1 - veil);
            const beam = sun * air.sun, dome = sky * air.ambient, k = tint;
            tr = (1.02 * beam + 0.50 * dome) * k * light[0]; tg = (0.95 * beam + 0.55 * dome) * k * light[1]; tb = (0.82 * beam + 0.66 * dome) * k * light[2];
            if (jump) { mr = tr; mg = tg; mb = tb; }
            const scatter = veil * (1 - haze);
            ar = HAZE[0] * haze + BLUE[0] * scatter; ag = HAZE[1] * haze + BLUE[1] * scatter; ab = HAZE[2] * haze + BLUE[2] * scatter;
            tree = shade && far < 9000 ? sun * (1 - far / 9000) : 0; // how strongly woods show their height
          }
          last = w;
          // towards the light found last, gently: steps of a few pixels showed as stripes on steep slopes
          mr += (tr - mr) * 0.45; mg += (tg - mg) * 0.45; mb += (tb - mb) * 0.45;
          const n = TEX >> level, s = PER_TEXEL / (1 << level);
          let tu = wx * s + OFF, tv = wz * s + OFF;
          if (level === 0) { // close by, the texels would show as steps: shake the edges between them
            const q = ((((wz * 1.9 + OFF) | 0) & 255) << 8) | (((wx * 1.9 + OFF) | 0) & 255);
            tu += (soft[q] - 0.5) * 2.2;
            tv += (soft[q ^ 0x5a5a] - 0.5) * 2.2;
          }
          const texel = textures[kind][level][(((tv | 0) & (n - 1)) * n) + ((tu | 0) & (n - 1))];
          let r = ((texel >> 16) & 255) * mr + ar, g = ((texel >> 8) & 255) * mg + ag, b = (texel & 255) * mb + ab;
          // woods stand up: they throw a shadow on the open land, and their sunny edge catches the light
          if (tree > 0.05 && (kind === M.farm || kind === M.meadow || kind === M.forest || kind === M.alp)) {
            const sunward = kinds[(((((wz + bz + SUN[2] * 34) * PER_CELL + OFF + 0.5) | 0) & MASK) * SIZE) + ((((wx + bx + SUN[0] * 34) * PER_CELL + OFF + 0.5) | 0) & MASK)];
            if ((sunward === M.forest) !== (kind === M.forest)) {
              const by = kind === M.forest ? 1 + 0.35 * tree : 1 - 0.45 * tree;
              r = (r - ar) * by + ar; g = (g - ag) * by + ag; b = (b - ab) * by + ab;
            }
          }
          if (night && (kind === M.town || kind === M.city)) {
            // far off the single lamps average out: made brighter there, so that towns still glow
            const lit = (glow ??= paintLamps())[kind === M.city ? 1 : 0][level][(((tv | 0) & (n - 1)) * n) + ((tu | 0) & (n - 1))]
              * (1 - haze * 0.8) * (1 + (level > 3 ? 3 : level) * 0.45);
            r += lit; g += lit * 0.74; b += lit * 0.4;
          }
          if (kind === M.water) { // mirrors the sky when seen flat
            // the bed shows through near the shore
            if (shallow > 0) { r += (84 * mr + ar - r) * shallow; g += (128 * mg + ag - g) * shallow; b += (116 * mb + ab - b) * shallow; }
            const m = flat * (1 - haze);
            r += (HAZE[0] - r) * m; g += (HAZE[1] - g) * m; b += (HAZE[2] - b) * m;
            // the sun or moon glitters on it
            if (orb) {
              const [ox, oy, oz] = orb.dir, toward = (rx * ox - ry * oy + rz * oz) / Math.sqrt(rx * rx + ry * ry + rz * rz);
              if (toward > 0.93) {
                const near = (toward - 0.93) / 0.07;
                const spark = soft[((((wz / 2.3 + OFF) | 0) & 255) << 8) | (((wx / 2.3 + OFF) | 0) & 255)] > 0.6 ? 1 : 0.3;
                const k = near * near * spark * orb.strength * (1 - haze);
                r += (orb.rgb[0] - r) * k; g += (orb.rgb[1] - g) * k; b += (orb.rgb[2] - b) * k;
              }
            }
          }
          pixels[index] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
          done = x;
        }
        index -= W;
        if (orb) {
          const dy = y + 0.5 - orbY;
          if (Math.abs(dy) < glowR)
            for (let x = Math.max(0, Math.floor(orbX - glowR)), end = Math.min(W, orbX + glowR); x < end; x++) {
              if (depth[index + x] !== 0) continue;
              const r = Math.hypot(x + 0.5 - orbX, dy);
              if (r >= glowR) continue;
              const fade = 1 - r / glowR, k = Math.max(Math.min(1, discR + 0.5 - r), fade * fade * fade * orb.strength);
              const p = pixels[index + x], red = p & 255, g = (p >> 8) & 255, b = (p >> 16) & 255;
              pixels[index + x] = 0xff000000 | ((b + (orb.rgb[2] - b) * k) << 16) | ((g + (orb.rgb[1] - g) * k) << 8) | (red + (orb.rgb[0] - red) * k);
            }
        }
        // clouds at 3500 m, seen from below
        if (py >= 3300) { index += W; continue; }
        let cx = a0 * c.cy + b0 * c.sy, cz = -a0 * c.sy + b0 * c.cy, cu = up0;
        let seenAt = -99, c0v = 0, c1v = 0;
        for (let x = 0; x < W; x++, index++, cx += drx, cu += dry, cz += drz) {
          if (depth[index] !== 0 || cu <= 0.012) continue;
          if (night && threshold > 0.4) { // stars, fixed to the sky
            const l = 420 / Math.sqrt(cx * cx + cu * cu + cz * cz);
            if (hash((cx * l + OFF) | 0, ((cz * l + OFF) | 0) * 911 + ((cu * l) | 0)) < 0.0009) pixels[index] = 0xfff0e8e0;
          }
          // EXPERIMENT: clouds worked out every CLOUD pixels and blended between
          const CLOUD: number = (globalThis as any).CLOUD ?? 1;
          let cover: number;
          if (CLOUD === 1) {
            const t = (3500 - py) / cu;
            cover = cloudAt(px + cx * t, pz + cz * t, threshold);
            if (cover <= 0) continue;
            cover *= Math.max(0, 1 - t * Math.sqrt(cx * cx + cz * cz) / 60000);
          } else {
            const at = x - (x % CLOUD), f = (x - at) / CLOUD;
            if (at !== seenAt) {
              const sample = (n: number) => {
                const ox = cx + drx * (n - x), oz = cz + drz * (n - x), ou = cu + dry * (n - x), t = (3500 - py) / Math.max(0.012, ou);
                return Math.max(0, cloudAt(px + ox * t, pz + oz * t, threshold)) * Math.max(0, 1 - t * Math.sqrt(ox * ox + oz * oz) / 60000);
              };
              c0v = at === seenAt + CLOUD ? c1v : sample(at);
              c1v = sample(at + CLOUD);
              seenAt = at;
            }
            cover = c0v + (c1v - c0v) * f;
            if (cover <= 0.004) continue;
          }
          const p = pixels[index], r = p & 255, g = (p >> 8) & 255, b = (p >> 16) & 255;
          pixels[index] = 0xff000000 | ((b + (cloudRgb[2] - b) * cover) << 16) | ((g + (cloudRgb[1] - g) * cover) << 8) | (r + (cloudRgb[0] - r) * cover);
        }
      }
    },
  };
}
