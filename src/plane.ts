import { helicopter } from './helimodel';
import type { State } from './flight';
import { airliner, aerobatic, fighter, highWing } from './models';
import { bizjet, concorde, delta, glider, transport, turboprop } from './newmodels';
import type { P, Part } from './shapes';
import type { Face, Vec3, World } from './world';
import { SUN } from './look';

const MODELS = [highWing, aerobatic, fighter, airliner, glider, turboprop, bizjet, delta, transport, helicopter, concorde]; // as FLEET

const hex = (v: number) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0');

/**
 * Sunlight on paint: warm from the sun, bluish from the sky above, a little back from the ground,
 * and a highlight where the surface mirrors the sun towards the eye.
 */
function shine(face: Face, eye: Vec3 | undefined): Face {
  const [a, b] = face.p, c = face.p[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return face;
  let ex = 0, ey = 1, ez = 0;
  if (eye) {
    ex = eye[0] - a[0]; ey = eye[1] - a[1]; ez = eye[2] - a[2];
    const e = Math.hypot(ex, ey, ez) || 1;
    ex /= e; ey /= e; ez /= e;
  }
  // the side that can be seen is the one turned towards the eye
  const flip = nx * ex + ny * ey + nz * ez < 0 ? -1 / l : 1 / l;
  nx *= flip; ny *= flip; nz *= flip;
  const diffuse = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]);
  const hx = SUN[0] + ex, hy = SUN[1] + ey, hz = SUN[2] + ez, h = Math.hypot(hx, hy, hz) || 1;
  const gloss = eye ? Math.max(0, (nx * hx + ny * hy + nz * hz) / h) ** 24 * 110 : 0;
  const sky = 0.56 + 0.18 * ny;
  const rgb = [0, 1, 2].map(k => parseInt(face.c.slice(1 + k * 2, 3 + k * 2), 16) * (sky * [0.92, 0.98, 1.1][k] + diffuse * [0.6, 0.56, 0.48][k]) + gloss);
  return { c: `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`, unlit: true, bias: face.bias, p: face.p };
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
  });
  flashes(parts, time);
  const world = ([r, u, f]: P): Vec3 => [
    s.x + s.right[0] * r + s.up[0] * u + s.fwd[0] * f,
    s.y + s.right[1] * r + s.up[1] * u + s.fwd[1] * f,
    s.z + s.right[2] * r + s.up[2] * u + s.fwd[2] * f,
  ];
  // lamps shine by themselves
  return parts.map(part => {
    const face: Face = { c: part.c, bias: part.bias, p: part.p.map(world) };
    return LAMPS.has(part.c) ? { ...face, unlit: true } : shine(face, eye);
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
  return faces.map(f => ({ c: '#000000', shadow: true, bias: 0.008, p: f.p.map(([x, , z]): Vec3 => [x, Math.max(0, world.heightAt(x, z)) + 0.05, z]) }));
}
