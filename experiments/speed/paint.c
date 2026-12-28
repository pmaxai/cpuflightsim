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
