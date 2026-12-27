import type { State } from './flight';
import type { Face, Vec3, World } from './world';

/** Model coordinates: metres right, up and forward of the centre. */
type P = [number, number, number];
interface Part { c: string; p: P[]; bias?: number }

const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A body cross-section: position along the length, half width, half height, centre height. */
type Section = [f: number, w: number, h: number, y: number];
const around = ([f, w, h, y]: Section, sides: number, i: number): P => {
  const a = ((i + 0.5) / sides) * Math.PI * 2;
  return [Math.cos(a) * w, y + Math.sin(a) * h, f];
};
function loft(out: Part[], sections: Section[], sides: number, color: (segment: number, angle: number) => string) {
  for (let s = 0; s + 1 < sections.length; s++)
    for (let i = 0; i < sides; i++)
      out.push({
        c: color(s, ((i + 1) / sides) * Math.PI * 2 % (Math.PI * 2)),
        p: [around(sections[s], sides, i), around(sections[s], sides, i + 1), around(sections[s + 1], sides, i + 1), around(sections[s + 1], sides, i)],
      });
}

interface Surface {
  root: P; tip: P;              // leading edge at both ends
  rootChord: number; tipChord: number;
  thick: number;
  top: string; under: string;
  vertical?: boolean;
  /** Hinged rear part: share of the chord, span it covers (0..1) and deflection in radians (+ trailing edge down or right). */
  hinge?: { chord: number; from: number; to: number; angle: number; color: string };
}
/** A wing or tail surface with some thickness and a movable trailing edge. */
function surface(out: Part[], s: Surface) {
  const cuts = [...new Set([0, 0.25, 0.5, 0.75, 1, s.hinge?.from ?? 0, s.hinge?.to ?? 1])].sort((a, b) => a - b);
  const lift = (p: P, d: number): P => (s.vertical ? [p[0] + d, p[1], p[2]] : [p[0], p[1] + d, p[2]]);
  const section = (t: number) => {
    const le = mix(s.root, s.tip, t), chord = s.rootChord + (s.tipChord - s.rootChord) * t;
    return { le, chord, back: (share: number): P => [le[0], le[1], le[2] - chord * share] };
  };
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = section(cuts[i]), b = section(cuts[i + 1]);
    const h = s.hinge && cuts[i] >= s.hinge.from && cuts[i + 1] <= s.hinge.to ? s.hinge : null;
    const end = h ? 1 - h.chord : 1;
    for (const [side, color] of [[1, s.top], [-1, s.under]] as const) {
      const bulge = (s.thick * side) / 2;
      out.push({ c: color, p: [a.le, b.le, lift(b.back(0.3), bulge), lift(a.back(0.3), bulge)] });
      out.push({ c: color, p: [lift(a.back(0.3), bulge), lift(b.back(0.3), bulge), b.back(end), a.back(end)] });
    }
    if (h) {
      const trail = (x: ReturnType<typeof section>): P => {
        const hinge = x.back(end), length = x.chord * h.chord;
        const swing = Math.sin(h.angle) * length;
        return lift([hinge[0], hinge[1], hinge[2] - Math.cos(h.angle) * length], s.vertical ? swing : -swing);
      };
      out.push({ c: h.color, p: [a.back(end), b.back(end), trail(b), trail(a)] });
    }
  }
}
/** The same surface on both sides; the left one may deflect differently. */
function pair(out: Part[], s: Surface, leftAngle = s.hinge?.angle ?? 0) {
  surface(out, s);
  const flip = ([r, u, f]: P): P => [-r, u, f];
  surface(out, { ...s, root: flip(s.root), tip: flip(s.tip), hinge: s.hinge && { ...s.hinge, angle: leftAngle } });
}

/** A wheel: an eight-sided disc on each face, and the tread. */
function wheel(out: Part[], [x, y, z]: P, radius: number, width: number) {
  const rim = (side: number, i: number, r = radius): P => {
    const a = (i / 8) * Math.PI * 2;
    return [x + (side * width) / 2, y + Math.sin(a) * r, z + Math.cos(a) * r];
  };
  for (const side of [-1, 1]) {
    out.push({ c: '#1d1f22', p: Array.from({ length: 8 }, (_, i) => rim(side, i)) });
    out.push({ c: '#c9ced4', bias: 0.002, p: Array.from({ length: 8 }, (_, i) => rim(side * 1.05, i, radius * 0.45)) });
  }
  for (let i = 0; i < 8; i++) out.push({ c: '#2c2f33', p: [rim(-1, i), rim(1, i), rim(1, i + 1), rim(-1, i + 1)] });
}
function strut(out: Part[], a: P, b: P, width: number, c = '#8a9097') {
  out.push({ c, p: [[a[0], a[1], a[2] + width], [a[0], a[1], a[2] - width], [b[0], b[1], b[2] - width], [b[0], b[1], b[2] + width]] });
  out.push({ c, p: [[a[0] + width, a[1], a[2]], [a[0] - width, a[1], a[2]], [b[0] - width, b[1], b[2]], [b[0] + width, b[1], b[2]]] });
}
/** Propeller blades and spinner; the blades turn with the given angle. */
function propeller(out: Part[], nose: number, y: number, radius: number, turn: number, blades: number, spinner: string) {
  for (let i = 0; i < blades; i++) {
    const a = turn + (i / blades) * Math.PI * 2;
    const at = (r: number, off: number): P => [Math.cos(a + off) * r, y + Math.sin(a + off) * r, nose + 0.12];
    out.push({ c: '#2b2d31', p: [at(0.15, -0.5), at(radius * 0.9, -0.06), at(radius * 0.9, 0.06), at(0.15, 0.5)] });
    out.push({ c: '#f2c200', p: [at(radius * 0.9, -0.06), at(radius, -0.045), at(radius, 0.045), at(radius * 0.9, 0.06)] });
  }
  loft(out, [[nose - 0.1, 0.24, 0.24, y], [nose + 0.45, 0.02, 0.02, y]], 8, () => spinner);
}
const light = (out: Part[], [x, y, z]: P, c: string, size = 0.14) =>
  out.push({ c, bias: 0.004, p: [[x, y + size, z], [x, y, z + size], [x, y - size, z], [x, y, z - size]] });

interface Moves { aileron: number; elevator: number; rudder: number; flap: number; turn: number; gear: number; flame: number; brake: number }

function highWing(out: Part[], m: Moves) {
  const white = '#f4f6f8', trim = '#c0392b';
  loft(out, [[2.45, 0.3, 0.32, -0.12], [1.75, 0.55, 0.55, -0.08], [1.1, 0.62, 0.72, 0.05], [-0.2, 0.62, 0.78, 0.1], [-1.2, 0.5, 0.55, 0.05], [-4.7, 0.09, 0.2, 0.22]], 10,
    (s, a) => (s === 0 ? trim : (s === 2 || s === 3) && Math.sin(a) > 0.1 && Math.sin(a) < 0.9 ? '#2b4560' : Math.sin(a) < -0.5 ? '#d5dae0' : white));
  for (const x of [-0.6, 0.6]) out.push({ c: trim, bias: 0.003, p: [[x, -0.05, 1.6], [x, -0.22, 1.6], [x * 0.25, 0.12, -4.3], [x * 0.25, 0.2, -4.3]] });
  const wing = { thick: 0.22, top: white, under: '#dde2e8' };
  pair(out, { ...wing, root: [0, 1.0, 0.95], tip: [2.6, 1.05, 0.95], rootChord: 1.6, tipChord: 1.6, hinge: { chord: 0.25, from: 0.25, to: 1, angle: m.flap, color: '#e3e7ec' } });
  pair(out, { ...wing, root: [2.6, 1.05, 0.95], tip: [5.3, 1.15, 0.8], rootChord: 1.6, tipChord: 1.15, hinge: { chord: 0.24, from: 0, to: 0.75, angle: -m.aileron, color: '#c9d0d8' } }, m.aileron);
  pair(out, { ...wing, thick: 0.14, root: [5.3, 1.15, 0.8], tip: [5.6, 1.12, 0.6], rootChord: 1.15, tipChord: 0.8, top: trim, under: trim });
  pair(out, { root: [0.05, 0.25, -3.6], tip: [1.85, 0.25, -4.0], rootChord: 1.15, tipChord: 0.75, thick: 0.1, top: white, under: '#dde2e8', hinge: { chord: 0.4, from: 0, to: 1, angle: -m.elevator, color: '#d0d6dd' } });
  surface(out, { root: [0, 0.3, -3.1], tip: [0, 1.95, -4.35], rootChord: 1.7, tipChord: 0.75, thick: 0.1, top: trim, under: trim, vertical: true, hinge: { chord: 0.35, from: 0, to: 1, angle: m.rudder, color: white } });
  for (const x of [-1, 1]) {
    strut(out, [x * 0.55, -0.45, 0.45], [x * 2.6, 0.98, 0.45], 0.05, white); // wing strut
    strut(out, [x * 0.45, -0.55, 0.35], [x * 1.15, -1.62, 0.3], 0.06);
    wheel(out, [x * 1.2, -1.7, 0.3], 0.3, 0.2);
  }
  strut(out, [0, -0.5, 1.9], [0, -1.7, 2.05], 0.05);
  wheel(out, [0, -1.75, 2.05], 0.25, 0.14);
  propeller(out, 2.45, -0.12, 0.95, m.turn, 2, '#e8ecef');
}

function aerobatic(out: Part[], m: Moves) {
  const red = '#d62d20', yellow = '#f2c200', white = '#f7f7f2';
  loft(out, [[2.4, 0.42, 0.42, -0.05], [1.7, 0.55, 0.58, -0.02], [0.6, 0.55, 0.68, 0.02], [-0.8, 0.45, 0.55, 0.02], [-4.4, 0.07, 0.18, 0.18]], 10,
    (s, a) => (s === 0 ? yellow : Math.sin(a) < -0.4 ? white : red));
  loft(out, [[0.9, 0.1, 0.05, 0.66], [0.2, 0.34, 0.34, 0.68], [-0.7, 0.3, 0.3, 0.62], [-1.5, 0.08, 0.05, 0.48]], 10, () => '#35597a'); // canopy
  const wing = { thick: 0.2, under: white, hinge: { chord: 0.3, from: 0, to: 1, color: red } };
  pair(out, { ...wing, root: [0.4, -0.35, 1.0], tip: [2.4, -0.3, 0.8], rootChord: 1.8, tipChord: 1.35, top: yellow, hinge: { ...wing.hinge, angle: -m.aileron, color: red } }, m.aileron);
  pair(out, { ...wing, root: [2.4, -0.3, 0.8], tip: [3.9, -0.25, 0.65], rootChord: 1.35, tipChord: 0.95, top: red, hinge: { ...wing.hinge, angle: -m.aileron, color: yellow } }, m.aileron);
  pair(out, { root: [0.05, 0.2, -3.35], tip: [1.6, 0.2, -3.9], rootChord: 1.15, tipChord: 0.6, thick: 0.09, top: yellow, under: white, hinge: { chord: 0.45, from: 0, to: 1, angle: -m.elevator, color: red } });
  surface(out, { root: [0, 0.3, -2.9], tip: [0, 1.75, -4.1], rootChord: 1.55, tipChord: 0.65, thick: 0.09, top: yellow, under: yellow, vertical: true, hinge: { chord: 0.45, from: 0, to: 1, angle: m.rudder, color: red } });
  for (const x of [-1, 1]) {
    strut(out, [x * 0.35, -0.55, 1.1], [x * 1.05, -1.6, 1.05], 0.09, red);
    wheel(out, [x * 1.1, -1.72, 1.05], 0.28, 0.2);
  }
  strut(out, [0, 0.05, -4.1], [0, -0.55, -4.4], 0.04);
  wheel(out, [0, -0.6, -4.4], 0.12, 0.08);
  propeller(out, 2.4, -0.05, 1.05, m.turn, 3, white);
}

function fighter(out: Part[], m: Moves) {
  const top = '#7f8a96', side = '#96a0ab', belly = '#b4bcc4';
  const shade = (_: number, a: number) => (Math.sin(a) > 0.6 ? top : Math.sin(a) < -0.6 ? belly : side);
  loft(out, [[8, 0.03, 0.03, 0], [6.4, 0.32, 0.32, 0.02], [4, 0.6, 0.55, 0.05], [1, 0.95, 0.7, 0], [-3, 0.95, 0.65, 0], [-5.6, 0.6, 0.55, 0], [-6.4, 0.5, 0.5, 0]], 10,
    (s, a) => (s === 0 ? '#59616b' : s === 5 ? '#4a5058' : shade(s, a)));
  loft(out, [[4.9, 0.08, 0.05, 0.52], [3.7, 0.38, 0.52, 0.55], [2.4, 0.36, 0.45, 0.55], [0.9, 0.12, 0.08, 0.6]], 10, () => '#2f5677'); // canopy
  loft(out, [[3.0, 0.5, 0.3, -0.72], [0.6, 0.55, 0.35, -0.65], [-2, 0.3, 0.2, -0.45]], 8, (s, a) => (s === 0 && Math.sin(a) < 0.99 ? side : belly)); // intake
  out.push({ c: '#15171a', p: Array.from({ length: 8 }, (_, i) => around([3.01, 0.42, 0.24, -0.72], 8, i)) });
  out.push({ c: '#17191c', p: Array.from({ length: 10 }, (_, i) => around([-6.41, 0.42, 0.42, 0], 10, i)) });
  pair(out, { root: [0.6, 0.05, 3.6], tip: [1.6, 0.05, 1.0], rootChord: 5.4, tipChord: 3.6, thick: 0.14, top, under: belly }); // strakes
  pair(out, { root: [1.5, 0.03, 1.2], tip: [4.9, 0.03, -2.0], rootChord: 4, tipChord: 1.2, thick: 0.16, top, under: belly, hinge: { chord: 0.24, from: 0, to: 0.75, angle: m.flap - m.aileron, color: side } }, m.flap + m.aileron);
  pair(out, { root: [0.7, -0.1, -4.2], tip: [2.9, -0.35, -6], rootChord: 2, tipChord: 0.8, thick: 0.1, top, under: belly, hinge: { chord: 0.9, from: 0, to: 1, angle: -m.elevator * 0.6, color: top } });
  surface(out, { root: [0, 0.6, -2.4], tip: [0, 3.5, -5.4], rootChord: 3.4, tipChord: 1.2, thick: 0.14, top: side, under: side, vertical: true, hinge: { chord: 0.28, from: 0.1, to: 0.8, angle: m.rudder, color: top } });
  for (const x of [-4.95, 4.95]) {
    loft(out, [[-1.6, 0.02, 0.02, 0.03], [-2.0, 0.09, 0.09, 0.03], [-3.6, 0.09, 0.09, 0.03]].map(s => s as Section), 6, () => '#e6e9ec');
    // move the missile rail just built out to the wing tip
    for (const part of out.slice(-12)) part.p = part.p.map(([r, u, f]): P => [r + x, u, f]);
    light(out, [x * 1.02, 0.03, -2.3], x < 0 ? '#ff2a2a' : '#2aff5a');
  }
  for (const a of [-1, 1])
    for (let i = 0; i < 3 && m.flame > 0; i++) {
      const r = 0.38 - i * 0.1, from = -6.4 - i * 0.9, to = from - 1.3 - 0.4 * Math.abs(Math.sin(m.turn * 3 + i));
      const c = ['#8fc4ff', '#ffb02e', '#ff6a1a'][i];
      out.push({ c, p: [[-r, 0, from], [0, a * r, from], [r, 0, from], [0, 0, to]] });
    }
  if (m.brake) // airbrake petals beside the nozzle
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        out.push({ c: '#c0392b', p: [[x * 0.55, y * 0.15, -4.8], [x * 1.3, y * 0.15, -4.8], [x * 1.3, y * 0.8, -6.3], [x * 0.55, y * 0.8, -6.3]] });
  if (m.gear > 0) {
    const drop = -0.6 - 1.15 * m.gear;
    for (const x of [-1, 1]) { strut(out, [x * 0.8, -0.4, -1.2], [x * 1.25, drop, -1.3], 0.07); wheel(out, [x * 1.3, drop, -1.3], 0.35, 0.24); }
    strut(out, [0, -0.6, 3.2], [0, drop, 3.4], 0.06);
    wheel(out, [0, drop, 3.4], 0.25, 0.16);
  }
}

function airliner(out: Part[], m: Moves) {
  const white = '#f3f5f8', grey = '#b7bec7', blue = '#1f5fa8';
  const hull: Section[] = [[17.6, 0.15, 0.15, 0], [16.6, 0.9, 0.9, 0.1], [14.6, 1.5, 1.55, 0.25], [12.5, 1.7, 1.75, 0.3], [7, 1.7, 1.75, 0.3], [1, 1.7, 1.75, 0.3], [-5, 1.7, 1.75, 0.3], [-9.5, 1.5, 1.45, 0.6], [-14, 0.9, 0.9, 1.2], [-17.5, 0.15, 0.25, 1.65]];
  loft(out, hull, 16, (_, a) => (Math.sin(a) < -0.75 ? grey : Math.sin(a) < -0.3 ? blue : white));
  // cockpit windows and the row of cabin windows
  for (const x of [-1, 1]) {
    out.push({ c: '#1c2f45', bias: 0.004, p: [[x * 0.1, 1.5, 15.6], [x * 1.0, 1.3, 15.2], [x * 1.45, 0.95, 14.2], [x * 0.1, 1.9, 14.5]] });
    for (let f = 11.5; f > -9; f -= 1.15) {
      const at = (dy: number, df: number): P => [x * 1.69, 0.72 + dy, f + df];
      out.push({ c: '#24405e', bias: 0.004, p: [at(0.24, 0.2), at(0.24, -0.2), at(-0.2, -0.2), at(-0.2, 0.2)] });
    }
  }
  const wing = { top: '#c3cad2', under: grey };
  pair(out, { ...wing, root: [1.3, -0.6, 4.6], tip: [6.2, -0.2, 1.4], rootChord: 7.4, tipChord: 4.1, thick: 0.6, hinge: { chord: 0.22, from: 0, to: 1, angle: m.flap, color: '#9aa3ad' } });
  pair(out, { ...wing, root: [6.2, -0.2, 1.4], tip: [11.5, 0.2, -1.7], rootChord: 4.1, tipChord: 2.7, thick: 0.4, hinge: { chord: 0.24, from: 0, to: 0.6, angle: m.flap, color: '#9aa3ad' } });
  pair(out, { ...wing, root: [11.5, 0.2, -1.7], tip: [17, 0.65, -5], rootChord: 2.7, tipChord: 1.5, thick: 0.25, hinge: { chord: 0.26, from: 0.1, to: 0.8, angle: -m.aileron, color: '#9aa3ad' } }, m.aileron);
  pair(out, { root: [17, 0.65, -5], tip: [17.5, 2.6, -6.5], rootChord: 1.5, tipChord: 0.6, thick: 0.12, top: blue, under: blue, vertical: true });
  pair(out, { root: [0.8, 0.7, -12.4], tip: [7.1, 1.25, -16.2], rootChord: 3.6, tipChord: 1.3, thick: 0.25, top: '#c3cad2', under: grey, hinge: { chord: 0.3, from: 0, to: 1, angle: -m.elevator * 0.5, color: '#9aa3ad' } });
  surface(out, { root: [0, 1.6, -10], tip: [0, 7.8, -16.4], rootChord: 6, tipChord: 2.2, thick: 0.35, top: blue, under: blue, vertical: true, hinge: { chord: 0.28, from: 0.05, to: 0.95, angle: m.rudder * 0.7, color: '#2a74c4' } });
  for (const x of [-5.4, 5.4]) {
    const start = out.length;
    loft(out, [[5.2, 0.85, 0.85, -1.05], [4.6, 1.0, 1.0, -1.05], [2.4, 0.9, 0.9, -1.05], [0.9, 0.55, 0.55, -1.0]], 12, s => (s === 0 ? '#d9dde2' : s === 2 ? '#8d96a0' : blue));
    out.push({ c: '#14171b', bias: 0.001, p: Array.from({ length: 12 }, (_, i) => around([5.21, 0.74, 0.74, -1.05], 12, i)) });
    out.push({ c: '#aab1b9', bias: 0.004, p: Array.from({ length: 6 }, (_, i) => around([5.22, 0.22, 0.22, -1.05], 6, i)) });
    strut(out, [0, -0.2, 3.4], [0, -0.3, 0.8], 0.12, grey);
    for (const part of out.slice(start)) part.p = part.p.map(([r, u, f]): P => [r + x, u, f]);
  }
  if (m.brake) // spoilers standing up from the wings
    for (const x of [-1, 1])
      out.push({ c: '#e8ecef', p: [[x * 2.5, -0.1, -0.6], [x * 10.5, 0.45, -3], [x * 10.5, 1.15, -3.5], [x * 2.5, 0.8, -1.3]] });
  light(out, [-17.5, 2.6, -6.6], '#ff2a2a', 0.25);
  light(out, [17.5, 2.6, -6.6], '#2aff5a', 0.25);
  light(out, [0, 7.9, -17.6], '#ffffff', 0.2);
  if (m.gear > 0) {
    const drop = -1 - 0.75 * m.gear;
    for (const x of [-1, 1]) {
      strut(out, [x * 2.7, -0.7, -1.9], [x * 2.8, drop, -2.2], 0.14);
      for (const dx of [-0.32, 0.32]) wheel(out, [x * 2.8 + dx, drop, -2.2], 0.55, 0.3);
    }
    strut(out, [0, -1.1, 12.2], [0, drop, 12.2], 0.1);
    for (const dx of [-0.22, 0.22]) wheel(out, [dx, drop - 0.1, 12.2], 0.38, 0.2);
  }
}

const MODELS = [highWing, aerobatic, fighter, airliner];

/** The aircraft's faces in world coordinates. `time` turns the propeller. */
export function planeFaces(s: State, time = 0): Face[] {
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
  const world = ([r, u, f]: P): Vec3 => [
    s.x + s.right[0] * r + s.up[0] * u + s.fwd[0] * f,
    s.y + s.right[1] * r + s.up[1] * u + s.fwd[1] * f,
    s.z + s.right[2] * r + s.up[2] * u + s.fwd[2] * f,
  ];
  return parts.map(part => ({ c: part.c, bias: part.bias, p: part.p.map(world) }));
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
  const lift = Math.max(0, ground + 0.05 - low);
  return faces.map(f => ({ ...f, bias: (f.bias ?? 0) + 0.009, p: f.p.map(([x, y, z]): Vec3 => [x, y + lift, z]) }));
}

/** The plane's outline dropped straight down onto the ground: a strong height cue when landing. */
export function shadowFaces(faces: Face[], s: State, world: World): Face[] {
  if (s.y - world.heightAt(s.x, s.z) > 150) return [];
  return faces.map(f => ({ c: '#000000', shadow: true, bias: 0.008, p: f.p.map(([x, , z]): Vec3 => [x, Math.max(0, world.heightAt(x, z)) + 0.05, z]) }));
}
