import { flameFaces } from './flame';
import { helicopter } from './helimodel';
import type { State } from './flight';
import { airliner, aerobatic, fighter, highWing } from './models';
import { bizjet, concorde, delta, glider, transport, turboprop } from './newmodels';
import type { P, Part } from './shapes';
import type { Face, Vec3, World } from './world';
import { SUN } from './look';

const MODELS = [highWing, aerobatic, fighter, airliner, glider, turboprop, bizjet, delta, transport, helicopter, concorde]; // as FLEET

const hex = (v: number) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0');

const SKY = [150, 184, 226], HORIZON = [224, 232, 240], GROUND = [78, 88, 62];

/**
 * Sunlight on paint: warm from the sun, bluish from the sky above, a little back from the ground,
 * the sky and the land mirrored in the gloss, and a highlight where the sun is mirrored to the eye.
 */
function paint(rgb: number[], n: Vec3, at: Vec3, eye: Vec3 | undefined, matt: boolean): [number, number, number] {
  let ex = 0, ey = 1, ez = 0;
  if (eye) {
    ex = eye[0] - at[0]; ey = eye[1] - at[1]; ez = eye[2] - at[2];
    const e = Math.hypot(ex, ey, ez) || 1;
    ex /= e; ey /= e; ez /= e;
  }
  const [nx, ny, nz] = n;
  const diffuse = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]);
  const hx = SUN[0] + ex, hy = SUN[1] + ey, hz = SUN[2] + ez, h = Math.hypot(hx, hy, hz) || 1;
  const gloss = eye && !matt ? Math.max(0, (nx * hx + ny * hy + nz * hz) / h) ** 40 * 110 : 0;
  const sky = 0.54 + 0.2 * ny;
  // what the surface mirrors: much at a flat angle, little when looked at squarely
  const facing = Math.max(0, nx * ex + ny * ey + nz * ez);
  const mirror = !eye || matt ? 0 : 0.05 + 0.4 * (1 - facing) ** 3;
  const ry = 2 * facing * ny - ey; // how far up the mirrored ray goes
  const up = Math.max(0, Math.min(1, ry * 1.6)), land = Math.max(0, Math.min(1, -ry * 5));
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const seen = ry > 0 ? HORIZON[k] + (SKY[k] - HORIZON[k]) * up : HORIZON[k] + (GROUND[k] - HORIZON[k]) * land;
    const own = rgb[k] * (sky * (k === 0 ? 0.92 : k === 1 ? 0.98 : 1.1) + diffuse * (k === 0 ? 0.55 : k === 1 ? 0.51 : 0.44));
    out[k] = Math.min(255, own * (1 - mirror) + seen * mirror + gloss);
  }
  return out;
}
const channels = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
// wheels, tyres, the dark insides of engines: these do not shine
const MATT = new Set(['#1d1f22', '#2c2f33', '#14171b', '#17191c', '#15171a', '#2a2d31']);

/** A face that is flat all over, lit as the side turned to the eye. */
function shine(face: Face, eye: Vec3 | undefined): Face {
  const [a, b] = face.p, c = face.p[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return face;
  // the side that can be seen is the one turned towards the eye
  const toward = eye ? nx * (eye[0] - a[0]) + ny * (eye[1] - a[1]) + nz * (eye[2] - a[2]) : ny;
  const flip = toward < 0 ? -1 / l : 1 / l;
  nx *= flip; ny *= flip; nz *= flip;
  const [r, g, bl] = paint(channels(face.c), [nx, ny, nz], a, eye, MATT.has(face.c));
  return { c: `#${hex(r)}${hex(g)}${hex(bl)}`, unlit: true, bias: face.bias, p: face.p, air: true };
}

/** A curved face: lit at each corner by the way the surface faces there, and blended between. */
function smooth(face: Face, normals: Vec3[], eye: Vec3 | undefined): Face {
  const rgb = channels(face.c), matt = MATT.has(face.c);
  const v = face.p.map((p, i) => {
    const [r, g, b] = paint(rgb, normals[i], p, eye, matt);
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  });
  return { c: face.c, unlit: true, bias: face.bias, p: face.p, air: true, v };
}

const LAMPS = new Set(['#ff2a2a', '#2aff5a', '#fff4c0', '#ff2a1a']);

/** White strobes at the wing tips and a red beacon on the highest point, each a short flash in turn. */
function flashes(parts: Part[], time: number): void {
  const beat = time % 1.3, strobe = beat < 0.09, beacon = beat > 0.65 && beat < 0.8;
  if (!strobe && !beacon) return;
  let left: P = [0, 0, 0], right: P = [0, 0, 0], top: P = [0, 0, 0];
  for (const part of parts)
    for (const p of part.p) {
      if (p[0] < left[0]) left = p;
      if (p[0] > right[0]) right = p;
      if (p[1] > top[1]) top = p;
    }
  const lamp = ([r, u, f]: P, c: string) => parts.push({ c, bias: 0.012, p: [[r - 0.18, u, f], [r, u + 0.18, f], [r + 0.18, u, f], [r, u - 0.18, f]] });
  if (strobe) for (const tip of [left, right]) lamp(tip, '#fff4c0');
  else lamp([top[0], top[1] + 0.15, top[2]], '#ff2a1a');
}

/** The aircraft's faces in world coordinates. `time` turns the propeller. */
export function planeFaces(s: State, time = 0, eye?: Vec3): Face[] {
  const parts: Part[] = [];
  MODELS[s.plane](parts, {
    aileron: s.aileron * 0.35,
    elevator: s.elevator * 0.4,
    rudder: s.rudder * 0.4,
    flap: s.flaps * 0.22,
    turn: (time * (8 + s.thr * 30)) % (Math.PI * 2),
    gear: s.gear,
    flame: s.afterburner && s.thr > 0.9 ? 1 : 0,
    brake: s.braking ? 1 : 0,
    spinning: s.airborne || s.thr > 0.05,
  });
  flashes(parts, time);
  const world = ([r, u, f]: P): Vec3 => [
    s.x + s.right[0] * r + s.up[0] * u + s.fwd[0] * f,
    s.y + s.right[1] * r + s.up[1] * u + s.fwd[1] * f,
    s.z + s.right[2] * r + s.up[2] * u + s.fwd[2] * f,
  ];
  const turned = ([r, u, f]: P): Vec3 => {
    const x = s.right[0] * r + s.up[0] * u + s.fwd[0] * f, y = s.right[1] * r + s.up[1] * u + s.fwd[1] * f, z = s.right[2] * r + s.up[2] * u + s.fwd[2] * f;
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const back: Vec3 = [-s.fwd[0], -s.fwd[1], -s.fwd[2]];
  return parts.flatMap((part, n): Face | Face[] => {
    if (part.flame) // without a viewer, as for a shadow, there is nothing to turn towards
      return eye ? flameFaces({ at: world(part.p[0]), back, right: s.right, up: s.up, ...part.flame }, eye, time + n) : [];
    const face: Face = { c: part.c, bias: part.bias, p: part.p.map(world) };
    if (part.mist) return { ...face, unlit: true, mist: part.mist, air: true };
    // lamps shine by themselves
    if (LAMPS.has(part.c)) return { ...face, unlit: true, air: true };
    return part.n ? smooth(face, part.n.map(turned), eye) : shine(face, eye);
  });
}

/**
 * The model turns about a point above the ground, so a raised nose would put the tail into the
 * runway: near the ground the whole picture is lifted until nothing is below the surface. It is
 * also drawn slightly to the front, or the paint underneath would cover the wheels.
 */
export function standOn(faces: Face[], s: State, world: World): Face[] {
  const ground = Math.max(0, world.heightAt(s.x, s.z));
  if (s.y - ground > 25) return faces;
  let low = Infinity;
  for (const f of faces) for (const p of f.p) low = Math.min(low, p[1]);
  // standing, the wheels touch; a low glider is set down as well as a long-legged jet set on top
  const lift = s.airborne ? Math.max(0, ground + 0.05 - low) : ground + 0.05 - low;
  return faces.map(f => ({ ...f, bias: (f.bias ?? 0) + 0.009, p: f.p.map(([x, y, z]): Vec3 => [x, y + lift, z]) }));
}

/** The plane's outline dropped straight down onto the ground: a strong height cue when landing. */
export function shadowFaces(faces: Face[], s: State, world: World): Face[] {
  if (s.y - world.heightAt(s.x, s.z) > 150) return [];
  return faces.filter(f => !f.mist).map(f => ({ c: '#000000', shadow: true, bias: 0.008, p: f.p.map(([x, , z]): Vec3 => [x, Math.max(0, world.heightAt(x, z)) + 0.05, z]) }));
}
