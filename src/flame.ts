/*
 * Afterburner flames: light, not paint. Each corner carries its own colour and how much it covers,
 * both fading to nothing at the rim, so the flame has no outline.
 */
import type { Face, Vec3 } from './world';

/** 0xaarrggbb: the light given off, and the share of what is behind that it hides. */
type Glow = number;
const glow = (r: number, g: number, b: number, cover: number): Glow =>
  Math.round(cover * 255) * 0x1000000 + Math.round(r) * 0x10000 + Math.round(g) * 0x100 + Math.round(b);
const NONE = 0;

export interface Exhaust {
  at: Vec3;      // middle of the nozzle
  back: Vec3;    // the way the jet goes
  right: Vec3;
  up: Vec3;
  radius: number;
  length: number;
}

const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// along the flame: how far, how wide, and the colour down the middle
const SHEATH: [number, number, Glow][] = [
  [0, 0.95, glow(150, 170, 255, 0.55)],
  [0.12, 1.2, glow(190, 140, 230, 0.5)],
  [0.3, 1.1, glow(255, 150, 90, 0.55)],
  [0.55, 0.85, glow(245, 115, 30, 0.45)],
  [0.8, 0.55, glow(170, 60, 10, 0.25)],
  [1, 0.15, NONE],
];
const CORE: [number, number, Glow][] = [
  [0, 0.6, glow(255, 250, 245, 0.95)],
  [0.18, 0.48, glow(205, 225, 255, 0.85)],
  [0.36, 0.3, glow(150, 180, 255, 0.5)],
  [0.55, 0.08, NONE],
];
// across the flame, seen from behind: how far along, how wide, middle and rim
const SLICES: [number, number, Glow, Glow][] = [
  [0.005, 0.95, glow(255, 225, 190, 0.95), glow(235, 100, 30, 0.65)],
  [0.03, 0.5, glow(215, 230, 255, 0.85), NONE],
  [0.14, 1.35, glow(150, 110, 210, 0.4), NONE],
  [0.4, 1.2, glow(150, 70, 20, 0.25), NONE],
];
const SIDES = 14;

/** The faces of one flame, seen from `eye`; `beat` makes it flicker. */
export function flameFaces(x: Exhaust, eye: Vec3, beat: number): Face[] {
  const faces: Face[] = [];
  const flicker = 1 + 0.07 * Math.sin(beat * 47) + 0.05 * Math.sin(beat * 89 + 2);
  const length = x.length * flicker, r = x.radius;
  const face = (p: Vec3[], v: Glow[]) => faces.push({ c: '#ff8c32', p, v, flare: true, mist: 1, air: true, unlit: true });
  const along = (t: number) => add(x.at, x.back, t * length);

  // the length of it: strips turned to the viewer, bright down the middle
  const middle = along(0.3);
  const view = unit([eye[0] - middle[0], eye[1] - middle[1], eye[2] - middle[2]]);
  const b = x.back;
  const side = unit([b[1] * view[2] - b[2] * view[1], b[2] * view[0] - b[0] * view[2], b[0] * view[1] - b[1] * view[0]]);
  for (const profile of [SHEATH, CORE])
    for (let i = 0; i + 1 < profile.length; i++) {
      const [t0, w0, c0] = profile[i], [t1, w1, c1] = profile[i + 1], a = along(t0), z = along(t1);
      for (const s of [-1, 1]) face([add(a, side, s * w0 * r), a, z, add(z, side, s * w1 * r)], [NONE, c0, c1, NONE]);
    }

  // shock diamonds: bright knots where the jet is squeezed, fainter the further out
  for (let n = 0; n < 4; n++) {
    const at = along(0.13 + n * 0.115), wide = r * (0.62 - n * 0.09), long = wide * 1.5 * flicker;
    const c = glow(255, 232 - n * 18, 215 - n * 40, 0.85 - n * 0.16);
    const rim = [add(at, side, wide), add(at, x.back, long), add(at, side, -wide), add(at, x.back, -long)];
    for (let k = 0; k < 4; k++) face([at, rim[k], rim[(k + 1) % 4]], [c, NONE, NONE]);
  }

  // the hot mouth of the nozzle and the glow behind it
  for (const [t, size, centre, edge] of SLICES) {
    const at = along(t);
    const rim = (k: number) => {
      const a = (k / SIDES) * Math.PI * 2;
      return add(add(at, x.right, Math.cos(a) * r * size * flicker), x.up, Math.sin(a) * r * size * flicker);
    };
    for (let k = 0; k < SIDES; k++) face([at, rim(k), rim(k + 1)], [centre, edge, edge]);
  }
  return faces;
}
