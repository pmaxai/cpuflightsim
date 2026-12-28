/* The ground and sky painter of src/photo.ts, line for line, for WebAssembly (experiment).
 * Built with -msimd128 the three colour channels are computed together. */
#include <stdint.h>
#define SIZE 2048
#define MASK (SIZE - 1)
#define TEX 512
#define WARP 1024
#define OFF (1 << 20)
#define CELL 75.0
#define PER_CELL (1.0 / CELL)
#define PER_TEXEL (1.0 / 4)
#define BROAD (1.0 / 610)
#define BENT 1.5f
#define WARP_PER (1.0 / 3)
enum { water, farm, meadow, forest, town, rock, snow, alp, city };

/* camera and sky, written by the caller */
typedef struct {
  double px, py, pz, cy, sy, cp, sp, cr, sr, F, distance, clear;
  double haze[3], top[3], light[3], cloudRgb[3], orbRgb[3], orbDir[3];
  double sun, ambient, cloud, orbSize, orbGlow, orbStrength;
  int32_t night, hasOrb;
} Cam;

static uint8_t kinds[SIZE * SIZE], direct[SIZE * SIZE], opn[SIZE * SIZE];
static int8_t bend[WARP * WARP * 2];
static float soft[65536];
static int32_t textures[9][TEX * TEX * 4 / 3 + 16];
static int32_t levelAt[10];
static uint8_t glow[2][TEX * TEX * 4 / 3 + 16];
static Cam cam;
static uint32_t pix[1280 * 800];
static float dep[1280 * 800];
#define SUNX -0.64
#define SUNZ -0.52

#define EXPORT(name) __attribute__((export_name(name)))
EXPORT("kinds") uint8_t *k_(void) { return kinds; }
EXPORT("direct") uint8_t *d_(void) { return direct; }
EXPORT("open") uint8_t *o_(void) { return opn; }
EXPORT("bend") int8_t *b_(void) { return bend; }
EXPORT("soft") float *s_(void) { return soft; }
EXPORT("texture") int32_t *t_(int kind, int level) { int at = 0; for (int l = 0; l < level; l++) at += (TEX >> l) * (TEX >> l); levelAt[level] = at; return textures[kind] + at; }
EXPORT("glow") uint8_t *g_(int city_, int level) { int at = 0; for (int l = 0; l < level; l++) at += (TEX >> l) * (TEX >> l); return glow[city_] + at; }
EXPORT("camera") Cam *c_(void) { return &cam; }
EXPORT("pixels") uint32_t *p_(void) { return pix; }
EXPORT("depth") float *z_(void) { return dep; }

static inline double hashd(int32_t x, int32_t z) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)z * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (double)(h ^ (h >> 16)) / 4294967296.0;
}
static inline float fminf_(float a, float b) { return a < b ? a : b; }
static inline double root(double v) { return __builtin_sqrt(v); }

static inline float cloudAt(double wx, double wz, double threshold) {
  double gx = wx / 130, gz = wz / 130;
  int i = (int)__builtin_floor(gx), j = (int)__builtin_floor(gz);
  float fx = gx - i, fz = gz - j;
  int a = i & 255, b = (i + 1) & 255, c = (j & 255) << 8, d = ((j + 1) & 255) << 8;
  float big = (soft[c | a] * (1 - fx) + soft[c | b] * fx) * (1 - fz) + (soft[d | a] * (1 - fx) + soft[d | b] * fx) * fz;
  float wisps = soft[(((int)(wz / 31) & 255) << 8) | ((int)(wx / 31) & 255)];
  return fminf_(1, (big * 0.8f + wisps * 0.2f - (float)threshold) * 4);
}

typedef float v4 __attribute__((vector_size(16)));
static inline v4 clamp255(v4 v) { return __builtin_wasm_pmin_f32x4(v, (v4){255, 255, 255, 255}); }
static inline uint32_t pack(v4 v) {
  typedef int32_t i4 __attribute__((vector_size(16)));
  typedef uint8_t b16 __attribute__((vector_size(16)));
  i4 n = __builtin_wasm_trunc_saturate_s_i32x4_f32x4(clamp255(v));
  b16 b = (b16)n;
  b16 s = __builtin_shufflevector(b, b, 0, 4, 8, 0, 0, 4, 8, 0, 0, 4, 8, 0, 0, 4, 8, 0);
  return 0xff000000u | (((uint32_t)((i4)s)[0]) & 0xffffff);
}
static inline v4 unpackTexel(int32_t t) { return (v4){(float)((t >> 16) & 255), (float)((t >> 8) & 255), (float)(t & 255), 0}; }
static inline v4 splat(float a) { return (v4){a, a, a, a}; }

typedef int32_t i4 __attribute__((vector_size(16)));
#define SEL(c, a, b) ((v4)__builtin_wasm_bitselect((i4)(a), (i4)(b), (i4)(c)))
#define TOI(v) __builtin_wasm_trunc_saturate_s_i32x4_f32x4(v)
#define VMIN(a, b) __builtin_wasm_pmin_f32x4(a, b)
#define VMAX(a, b) __builtin_wasm_pmax_f32x4(a, b)
#define LANES(j) for (int j = 0; j < 4; j++)

/* what stays the same for a whole picture, for the four-at-a-time path */
typedef struct {
  double wpx, wpz;        /* camera position within each table's period */
  double cx, cz, qx, qz, tx, tz, bx_, bz_;
} Base;
static inline double wrap(double v, double period) { return v - __builtin_floor(v / period) * period; }

/* light and haze at one spot: the same working as in the scalar path */
typedef struct { v4 light, air; float tree; int level; float flat, haze; } Light;
static inline Light lightAt(double rx, double ry, double rz, float w, int shade, v4 HAZE, v4 BLUE, uint32_t mark) {
  Light o;
  const Cam *c = &cam;
  double z = 1 / (double)w, wx = c->px + rx * z, wz = c->pz + rz * z;
  float far = z * root(rx * rx + ry * ry + rz * rz);
  double gx = wx * PER_CELL + OFF, gz = wz * PER_CELL + OFF;
  int i = (int)gx, j = (int)gz;
  float fx = gx - i, fz = gz - j;
  int r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0i = i & MASK, c1i = (i + 1) & MASK;
  float w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
  float sun = (direct[r0 + c0i] * w00 + direct[r0 + c1i] * w10 + direct[r1 + c0i] * w01 + direct[r1 + c1i] * w11) / 255;
  float sky = (opn[r0 + c0i] * w00 + opn[r0 + c1i] * w10 + opn[r1 + c0i] * w01 + opn[r1 + c1i] * w11) / 200;
  float up = c->py + ry * z;
  float veil = far / (far + 22000) * (up < 600 ? 0.8f : 0.8f * __builtin_wasm_max_f32(0, 1 - (up - 600) / 2500));
  float steep = __builtin_fabs(ry) * z / far;
  float texels = (far / c->F) / (4 * __builtin_sqrtf(steep > 0.1f ? steep : 0.1f));
  o.level = 0;
  while (o.level < 9 && texels > 1.4f * (1 << o.level)) o.level++;
  o.flat = 1 - steep;
  o.flat = o.flat * o.flat * o.flat * 0.85f;
  float haze = fminf_(1, far / c->distance);
  haze *= haze;
  haze += (haze * haze - haze) * (float)c->clear;
  o.haze = haze;
  float tint = (0.88f + soft[(((int)(wz * BROAD + OFF) & 255) << 8) | ((int)(wx * BROAD + OFF) & 255)] * 0.24f) * (mark == 0xfd ? 0.6f : 1) * (1 - haze) * (1 - veil);
  float beam = sun * (float)c->sun, dome = sky * (float)c->ambient;
  o.light = (splat(beam) * (v4){1.02f, 0.95f, 0.82f, 0} + splat(dome) * (v4){0.50f, 0.55f, 0.66f, 0}) * splat(tint) * (v4){(float)c->light[0], (float)c->light[1], (float)c->light[2], 0};
  float scatter = veil * (1 - haze);
  o.air = HAZE * splat(haze) + BLUE * splat(scatter);
  o.tree = shade && far < 9000 ? sun * (1 - far / 9000) : 0;
  return o;
}

EXPORT("paint")
void paint(int W, int H, int y0, int y1, uint32_t *pixels, const float *depth) {
  const Cam *c = &cam;
  const double px = c->px, py = c->py, pz = c->pz, F = c->F;
  const v4 HAZE = {(float)c->haze[0], (float)c->haze[1], (float)c->haze[2], 0};
  int index = 0, orb = c->hasOrb;
  double orbX = 0, orbY = 0;
  if (orb) {
    double ox = c->orbDir[0], oy = c->orbDir[1], oz = c->orbDir[2], a = ox * c->cy - oz * c->sy, b = ox * c->sy + oz * c->cy;
    double up = oy * c->cp - b * c->sp, ahead = oy * c->sp + b * c->cp;
    if (ahead > 0.3) { orbX = W / 2.0 + (F * (a * c->cr - up * c->sr)) / ahead; orbY = H / 2.0 - (F * (a * c->sr + up * c->cr)) / ahead; }
    else orb = 0;
  }
  const int shade = !c->night && c->sun > 0.5;
  const v4 BLUE = HAZE * splat(0.45f) + (v4){(float)c->top[0], (float)c->top[1], (float)c->top[2], 0} * splat(0.55f);
  const double discR = orb ? c->orbSize * F : 0, glowR = orb ? c->orbGlow * F : 0;
  /* positions relative to a corner that every table repeats at, so that single precision is enough */
  const double CB = CELL * SIZE, BB = 3.0 * WARP, TB = 4.0 * TEX;
  const float cpx = wrap(px, CB), cpz = wrap(pz, CB), bpx = wrap(px, BB), bpz = wrap(pz, BB), tpx = wrap(px, TB), tpz = wrap(pz, TB);
  for (int y = y0; y < y1; y++) {
    double v = (H / 2.0 - y - 0.5) / F, u0 = (0.5 - W / 2.0) / F;
    double a0 = u0 * c->cr + v * c->sr, c0 = -u0 * c->sr + v * c->cr, da = c->cr / F, dc = -c->sr / F;
    double up0 = c0 * c->cp + c->sp, b0 = -c0 * c->sp + c->cp, dup = dc * c->cp, db = -dc * c->sp;
    double rx = a0 * c->cy + b0 * c->sy, rz = -a0 * c->sy + b0 * c->cy, ry = up0;
    double drx = da * c->cy + db * c->sy, drz = -da * c->sy + db * c->cy, dry = dup;
    int done = -2, until = 0, level = 0;
    float last = 0, tree = 0, flat = 0, haze = 0;
    v4 m = {0}, t = {0}, air = {0};
    for (int x = 0; x < W; x++, index++, rx += drx, ry += dry, rz += drz) {
      /* eight pixels of unbroken ground are done as four pairs side by side */
      while (!c->night && (x & 7) == 0 && x + 8 < W) {
        i4 pa = *(const i4 *)(pixels + index);
        i4 pb = *(const i4 *)(pixels + index + 4);
        uint32_t mk = pixels[index] >> 24;
        if (mk != 0xfe && mk != 0xfd) break;
        i4 want = (i4){0} + (int)mk;
        typedef unsigned int u4 __attribute__((vector_size(16)));
        i4 same = ((i4)((u4)pa >> 24) == want) & ((i4)((u4)pb >> 24) == want);
        if (!__builtin_wasm_all_true_i32x4(same)) break;
        v4 da4 = *(const v4 *)(depth + index), db4 = *(const v4 *)(depth + index + 4);
        v4 ws = __builtin_shufflevector(da4, db4, 0, 2, 4, 6);
        float w0 = ws[0];
        v4 lo = splat(w0 * 0.9f), hi = splat(w0 * 1.1f);
        i4 near = (da4 > lo) & (da4 < hi) & (db4 > lo) & (db4 < hi);
        if (w0 == 0 || !__builtin_wasm_all_true_i32x4(near)) break;
        v4 kx = {0, 2, 4, 6};
        v4 zs = splat(1) / ws;
        v4 vx = (splat((float)rx) + kx * splat((float)drx)) * zs, vz = (splat((float)rz) + kx * splat((float)drz)) * zs;
        /* bent borders */
        i4 ku = TOI((vx + splat(bpx)) * splat((float)WARP_PER) + splat(WARP * 8.0f)) & ((i4){0} + (WARP - 1));
        i4 kv = TOI((vz + splat(bpz)) * splat((float)WARP_PER) + splat(WARP * 8.0f)) & ((i4){0} + (WARP - 1));
        i4 kk = (kv * ((i4){0} + WARP) + ku) << 1;
        v4 bendx, bendz;
        LANES(j) { bendx[j] = bend[kk[j]]; bendz[j] = bend[kk[j] + 1]; }
        v4 gx = (vx + splat(cpx)) * splat((float)PER_CELL) + splat(SIZE * 4 + 0.5f), gz = (vz + splat(cpz)) * splat((float)PER_CELL) + splat(SIZE * 4 + 0.5f);
        v4 hx = gx + bendx * splat((float)(BENT * PER_CELL)), hz = gz + bendz * splat((float)(BENT * PER_CELL));
        i4 m2047 = (i4){0} + MASK, row = (i4){0} + SIZE;
        i4 cell = (TOI(hz) & m2047) * row + (TOI(hx) & m2047);
        i4 plain = (TOI(gz) & m2047) * row + (TOI(gx) & m2047);
        int kind4[4], wet = 0;
        LANES(j) { kind4[j] = kinds[cell[j]]; wet |= kind4[j] == water || kinds[plain[j]] == water; }
        if (wet) break; /* shores are left to the scalar path */
        Light at = lightAt(rx + 7 * drx, ry + 7 * dry, rz + 7 * drz, depth[index + 7], shade, HAZE, BLUE, mk);
        int jumped = x == 0 || w0 > last * 1.03f || w0 < last * 0.97f;
        if (jumped) { Light first = lightAt(rx, ry, rz, w0, shade, HAZE, BLUE, mk); m = first.light; air = first.air; level = first.level; tree = first.tree; }
        /* light: in a straight line from the block before to this one's end */
        v4 step = {0.125f, 0.375f, 0.625f, 0.875f};
        v4 mr = splat(m[0]) + step * splat(at.light[0] - m[0]), mg = splat(m[1]) + step * splat(at.light[1] - m[1]), mb = splat(m[2]) + step * splat(at.light[2] - m[2]);
        v4 ar = splat(air[0]) + step * splat(at.air[0] - air[0]), ag = splat(air[1]) + step * splat(at.air[1] - air[1]), ab = splat(air[2]) + step * splat(at.air[2] - air[2]);
        level = at.level;
        int n = TEX >> level;
        float s = 0.25f / (1 << level);
        v4 tu = (vx + splat(tpx)) * splat(s) + splat(n * 16.0f), tv = (vz + splat(tpz)) * splat(s) + splat(n * 16.0f);
        if (level == 0) {
          i4 qu = TOI((vx + splat(tpx)) * splat(1.9f) + splat(4096.0f)) & ((i4){0} + 255), qv = TOI((vz + splat(tpz)) * splat(1.9f) + splat(4096.0f)) & ((i4){0} + 255);
          i4 q = (qv << 8) | qu;
          v4 su, sv;
          LANES(j) { su[j] = soft[q[j]]; sv[j] = soft[q[j] ^ 0x5a5a]; }
          tu += (su - splat(0.5f)) * splat(2.2f);
          tv += (sv - splat(0.5f)) * splat(2.2f);
        }
        i4 nm = (i4){0} + (n - 1);
        i4 ti = (TOI(tv) & nm) * ((i4){0} + n) + (TOI(tu) & nm) + ((i4){0} + levelAt[level]);
        i4 texel;
        LANES(j) texel[j] = textures[kind4[j]][ti[j]];
        i4 byte = (i4){0} + 255;
        v4 r = __builtin_convertvector((texel >> 16) & byte, v4) * mr + ar;
        v4 g = __builtin_convertvector((texel >> 8) & byte, v4) * mg + ag;
        v4 b = __builtin_convertvector(texel & byte, v4) * mb + ab;
        float treeNow = at.tree;
        if (treeNow > 0.05f) {
          v4 ux = gx + bendx * splat((float)(BENT * PER_CELL)) + splat((float)(SUNX * 34 * PER_CELL)), uz = gz + bendz * splat((float)(BENT * PER_CELL)) + splat((float)(SUNZ * 34 * PER_CELL));
          i4 sw = (TOI(uz) & m2047) * row + (TOI(ux) & m2047);
          v4 by;
          LANES(j) {
            int kd = kind4[j], open_ = kd == farm || kd == meadow || kd == forest || kd == alp;
            by[j] = open_ && ((kinds[sw[j]] == forest) != (kd == forest)) ? (kd == forest ? 1 + 0.35f * treeNow : 1 - 0.45f * treeNow) : 1;
          }
          r = (r - ar) * by + ar; g = (g - ag) * by + ag; b = (b - ab) * by + ab;
        }
        v4 top = splat(255);
        i4 out = TOI(VMIN(r, top)) | (TOI(VMIN(g, top)) << 8) | (TOI(VMIN(b, top)) << 16) | ((i4){0} + (int)0xff000000);
        *(i4 *)(pixels + index) = __builtin_shufflevector(out, out, 0, 0, 1, 1);
        *(i4 *)(pixels + index + 4) = __builtin_shufflevector(out, out, 2, 2, 3, 3);
        m = at.light; air = at.air; t = at.light; tree = at.tree; flat = at.flat; haze = at.haze;
        last = depth[index + 7]; done = x + 7; until = x + 8;
        x += 8; index += 8; rx += 8 * drx; ry += 8 * dry; rz += 8 * drz;
      }
      if (x >= W) break;
      uint32_t mark = pixels[index] >> 24;
      if (mark != 0xfe && mark != 0xfd) continue;
      float w = depth[index];
      if (w == 0) continue;
      if (done == x - 1 && w < last * 1.02f && w > last * 0.98f) { pixels[index] = pixels[index - 1]; continue; }
      double z = 1 / (double)w, wx = px + rx * z, wz = pz + rz * z;
      int k = ((((int)(wz * WARP_PER + OFF) & (WARP - 1)) * WARP) + ((int)(wx * WARP_PER + OFF) & (WARP - 1))) * 2;
      double bx = bend[k] * BENT, bz = bend[k + 1] * BENT;
      int kind = kinds[(((int)((wz + bz) * PER_CELL + OFF + 0.5) & MASK) * SIZE) + ((int)((wx + bx) * PER_CELL + OFF + 0.5) & MASK)];
      double qx = wx * PER_CELL + OFF, qz = wz * PER_CELL + OFF;
      int beside = kinds[(((int)(qz + 0.5) & MASK) * SIZE) + ((int)(qx + 0.5) & MASK)];
      float shallow = 0;
      if (kind == water || beside == water) {
        int i = (int)qx, j = (int)qz;
        float fx = qx - i + (soft[k >> 3 & 65535] - 0.5f) * 0.3f, fz = qz - j;
        int r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0i = i & MASK, c1i = (i + 1) & MASK;
        float share = (kinds[r0 + c0i] == water ? (1 - fx) * (1 - fz) : 0) + (kinds[r0 + c1i] == water ? fx * (1 - fz) : 0)
          + (kinds[r1 + c0i] == water ? (1 - fx) * fz : 0) + (kinds[r1 + c1i] == water ? fx * fz : 0);
        if (share > 0.38f) { kind = water; shallow = share < 0.9f ? (0.9f - share) * 1.9f : 0; }
        else if (kind == water) kind = beside == water ? meadow : beside;
      }
      int jump = x == 0 || w > last * 1.03f || w < last * 0.97f;
      if (x >= until || jump) {
        until = x + 6;
        double len = root(rx * rx + ry * ry + rz * rz);
        float far = z * len;
        double gx = wx * PER_CELL + OFF, gz = wz * PER_CELL + OFF;
        int i = (int)gx, j = (int)gz;
        float fx = gx - i, fz = gz - j;
        int r0 = (j & MASK) * SIZE, r1 = ((j + 1) & MASK) * SIZE, c0i = i & MASK, c1i = (i + 1) & MASK;
        float w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
        float sun = (direct[r0 + c0i] * w00 + direct[r0 + c1i] * w10 + direct[r1 + c0i] * w01 + direct[r1 + c1i] * w11) / 255;
        float sky = (opn[r0 + c0i] * w00 + opn[r0 + c1i] * w10 + opn[r1 + c0i] * w01 + opn[r1 + c1i] * w11) / 200;
        float up = py + ry * z;
        float veil = far / (far + 22000) * (up < 600 ? 0.8f : 0.8f * __builtin_wasm_max_f32(0, 1 - (up - 600) / 2500));
        float steep = __builtin_fabs(ry) * z / far;
        float texels = (far / F) / (4 * __builtin_sqrtf(steep > 0.1f ? steep : 0.1f));
        level = 0;
        while (level < 9 && texels > 1.4f * (1 << level)) level++;
        flat = 1 - steep;
        flat = flat * flat * flat * 0.85f;
        haze = fminf_(1, far / c->distance);
        haze *= haze;
        haze += (haze * haze - haze) * (float)c->clear;
        float tint = (0.88f + soft[(((int)(wz * BROAD + OFF) & 255) << 8) | ((int)(wx * BROAD + OFF) & 255)] * 0.24f) * (mark == 0xfd ? 0.6f : 1) * (1 - haze) * (1 - veil);
        float beam = sun * (float)c->sun, dome = sky * (float)c->ambient;
        t = (splat(beam) * (v4){1.02f, 0.95f, 0.82f, 0} + splat(dome) * (v4){0.50f, 0.55f, 0.66f, 0}) * splat(tint) * (v4){(float)c->light[0], (float)c->light[1], (float)c->light[2], 0};
        if (jump) m = t;
        float scatter = veil * (1 - haze);
        air = HAZE * splat(haze) + BLUE * splat(scatter);
        tree = shade && far < 9000 ? sun * (1 - far / 9000) : 0;
      }
      last = w;
      m += (t - m) * splat(0.45f);
      int n = TEX >> level;
      double s = PER_TEXEL / (1 << level);
      double tu = wx * s + OFF, tv = wz * s + OFF;
      if (level == 0) {
        int q = (((int)(wz * 1.9 + OFF) & 255) << 8) | ((int)(wx * 1.9 + OFF) & 255);
        tu += (soft[q] - 0.5f) * 2.2f;
        tv += (soft[q ^ 0x5a5a] - 0.5f) * 2.2f;
      }
      int at = (((int)tv & (n - 1)) * n) + ((int)tu & (n - 1));
      v4 rgb = unpackTexel(textures[kind][levelAt[level] + at]) * m + air;
      if (tree > 0.05f && (kind == farm || kind == meadow || kind == forest || kind == alp)) {
        int sunward = kinds[(((int)((wz + bz + SUNZ * 34) * PER_CELL + OFF + 0.5) & MASK) * SIZE) + ((int)((wx + bx + SUNX * 34) * PER_CELL + OFF + 0.5) & MASK)];
        if ((sunward == forest) != (kind == forest)) {
          float by = kind == forest ? 1 + 0.35f * tree : 1 - 0.45f * tree;
          rgb = (rgb - air) * splat(by) + air;
        }
      }
      if (c->night && (kind == town || kind == city)) {
        float lit = glow[kind == city][levelAt[level] + at] * (1 - haze * 0.8f) * (1 + (level > 3 ? 3 : level) * 0.45f);
        rgb += splat(lit) * (v4){1, 0.74f, 0.4f, 0};
      }
      if (kind == water) {
        if (shallow > 0) rgb += ((v4){84, 128, 116, 0} * m + air - rgb) * splat(shallow);
        float mir = flat * (1 - haze);
        rgb += (HAZE - rgb) * splat(mir);
        if (orb) {
          double ox = c->orbDir[0], oy = c->orbDir[1], oz = c->orbDir[2], toward = (rx * ox - ry * oy + rz * oz) / root(rx * rx + ry * ry + rz * rz);
          if (toward > 0.93) {
            float near = (toward - 0.93) / 0.07;
            float spark = soft[(((int)(wz / 2.3 + OFF) & 255) << 8) | ((int)(wx / 2.3 + OFF) & 255)] > 0.6f ? 1 : 0.3f;
            float kk = near * near * spark * (float)c->orbStrength * (1 - haze);
            rgb += ((v4){(float)c->orbRgb[0], (float)c->orbRgb[1], (float)c->orbRgb[2], 0} - rgb) * splat(kk);
          }
        }
      }
      pixels[index] = pack(rgb);
      done = x;
    }
    index -= W;
    if (orb) {
      double dy = y + 0.5 - orbY;
      if (__builtin_fabs(dy) < glowR)
        for (int x = (int)__builtin_wasm_max_f64(0, __builtin_floor(orbX - glowR)); x < W && x < orbX + glowR; x++) {
          if (depth[index + x] != 0) continue;
          double r = root((x + 0.5 - orbX) * (x + 0.5 - orbX) + dy * dy);
          if (r >= glowR) continue;
          double fade = 1 - r / glowR, k = __builtin_wasm_max_f64(__builtin_wasm_min_f64(1, discR + 0.5 - r), fade * fade * fade * c->orbStrength);
          uint32_t p = pixels[index + x];
          v4 o = {(float)(p & 255), (float)((p >> 8) & 255), (float)((p >> 16) & 255), 0};
          o += ((v4){(float)c->orbRgb[0], (float)c->orbRgb[1], (float)c->orbRgb[2], 0} - o) * splat(k);
          pixels[index + x] = pack(o);
        }
    }
    if (py >= 3300) { index += W; continue; }
    double cx = a0 * c->cy + b0 * c->sy, cz = -a0 * c->sy + b0 * c->cy, cu = up0;
    const v4 cloud = {(float)c->cloudRgb[0], (float)c->cloudRgb[1], (float)c->cloudRgb[2], 0};
    for (int x = 0; x < W; x++, index++, cx += drx, cu += dry, cz += drz) {
      if (depth[index] != 0 || cu <= 0.012) continue;
      if (c->night && c->cloud > 0.4) {
        double l = 420 / root(cx * cx + cu * cu + cz * cz);
        if (hashd((int)(cx * l + OFF), (int)(cz * l + OFF) * 911 + (int)(cu * l)) < 0.0009) pixels[index] = 0xfff0e8e0;
      }
      double tt = (3500 - py) / cu;
      float cover = cloudAt(px + cx * tt, pz + cz * tt, c->cloud);
      if (cover <= 0) continue;
      cover *= __builtin_wasm_max_f32(0, 1 - (float)(tt * root(cx * cx + cz * cz)) / 60000);
      uint32_t p = pixels[index];
      v4 o = {(float)(p & 255), (float)((p >> 8) & 255), (float)((p >> 16) & 255), 0};
      o += (cloud - o) * splat(cover);
      pixels[index] = pack(o);
    }
  }
}
