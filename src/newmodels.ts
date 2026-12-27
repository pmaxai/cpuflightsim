import { around, door, light, loft, pair, propeller, registration, skinOf, strut, surface, wheel, type Moves, type P, type Part, type Section } from './shapes';

/** Builds something once on each side, `x` metres out. */
function engines(out: Part[], places: [number, number][], build: () => void) {
  for (const [x, y] of places) {
    const start = out.length;
    build();
    for (const part of out.slice(start)) part.p = part.p.map(([r, u, f]): P => [r + x, u + y, f]);
  }
}
const windows = (out: Part[], x: number, y: number, from: number, to: number, step: number, color = '#24405e') => {
  for (const side of [-1, 1])
    for (let f = from; f > to; f -= step)
      out.push({ c: color, bias: 0.004, p: [[side * x, y + 0.2, f + 0.17], [side * x, y + 0.2, f - 0.17], [side * x, y - 0.18, f - 0.17], [side * x, y - 0.18, f + 0.17]] });
};
const intake = (out: Part[], section: Section, c = '#14171b') =>
  out.push({ c, bias: 0.001, p: Array.from({ length: 12 }, (_, i) => around(section, 12, i)) });

/** A self-launching glider: very long thin wings and a T-tail. */
export function glider(out: Part[], m: Moves) {
  const white = '#f7f8fa', red = '#d9342b', shade = '#dfe4ea';
  const hull: Section[] = [[2.6, 0.03, 0.03, -0.2], [2.0, 0.3, 0.36, -0.18], [0.9, 0.46, 0.58, -0.1], [-0.3, 0.42, 0.52, -0.05], [-1.6, 0.18, 0.22, 0.05], [-4.6, 0.09, 0.12, 0.15]];
  registration(out, skinOf(hull), 0.02, -1.1, 0.2, '#2b3440');
  loft(out, hull, 12, s => (s === 0 ? red : white));
  loft(out, [[1.85, 0.05, 0.03, 0.14], [1.2, 0.33, 0.32, 0.2], [0.2, 0.36, 0.38, 0.22], [-0.4, 0.1, 0.1, 0.3]], 12, () => '#3b6486'); // canopy
  const wing = { thick: 0.13, top: white, under: shade };
  pair(out, { ...wing, root: [0.3, 0.25, 0.4], tip: [5, 0.45, 0.3], rootChord: 1.15, tipChord: 0.9, hinge: { chord: 0.2, from: 0, to: 1, angle: m.flap, color: shade } });
  pair(out, { ...wing, thick: 0.09, root: [5, 0.45, 0.3], tip: [9, 0.85, 0.1], rootChord: 0.9, tipChord: 0.42, hinge: { chord: 0.26, from: 0, to: 0.9, angle: -m.aileron, color: shade } }, m.aileron);
  pair(out, { ...wing, root: [9, 0.85, 0.1], tip: [9.15, 1.4, -0.1], rootChord: 0.42, tipChord: 0.2, thick: 0.05, top: red, under: red });
  surface(out, { root: [0, 0.2, -3.7], tip: [0, 1.6, -4.4], rootChord: 1.1, tipChord: 0.7, thick: 0.08, top: white, under: white, vertical: true, hinge: { chord: 0.35, from: 0, to: 1, angle: m.rudder, color: red } });
  pair(out, { root: [0, 1.62, -4.45], tip: [1.5, 1.62, -4.65], rootChord: 0.7, tipChord: 0.4, thick: 0.06, top: white, under: shade, hinge: { chord: 0.35, from: 0, to: 1, angle: -m.elevator, color: red } });
  strut(out, [0, -0.55, 0.5], [0, -0.82, 0.5], 0.05);
  wheel(out, [0, -0.85, 0.5], 0.22, 0.14);
  for (const x of [-0.5, 0.5]) { strut(out, [x * 0.4, -0.5, 0.45], [x, -0.92, 0.45], 0.03); wheel(out, [x, -0.95, 0.45], 0.12, 0.07); }
  propeller(out, 2.6, -0.2, 0.75, m.turn, 2, red, m.spinning);
}

/** A twin turboprop airliner with a high wing and a T-tail. */
export function turboprop(out: Part[], m: Moves) {
  const white = '#f4f6f8', green = '#1f7a5a', grey = '#c2c9d0';
  const hull: Section[] = [[12, 0.1, 0.1, -0.1], [11.2, 0.7, 0.75, 0], [9.6, 1.25, 1.3, 0.15], [6, 1.35, 1.4, 0.2], [-4, 1.35, 1.4, 0.2], [-8, 0.9, 0.95, 0.65], [-12.6, 0.15, 0.3, 1.15]];
  registration(out, skinOf(hull), 0.6, -8, 0.6, green);
  for (const f of [9, -5.3]) door(out, skinOf(hull), -0.4, 1.05, f, 0.85);
  loft(out, hull, 14,
    (_, a) => (Math.sin(a) < -0.75 ? grey : Math.sin(a) < -0.35 ? green : white));
  for (const x of [-1, 1]) out.push({ c: '#1c2f45', bias: 0.004, p: [[x * 0.08, 1.12, 10.7], [x * 0.85, 0.95, 10.3], [x * 1.12, 0.65, 9.6], [x * 0.08, 1.42, 9.8]] });
  windows(out, 1.34, 0.55, 8, -5, 0.95);
  const wing = { top: white, under: grey };
  pair(out, { ...wing, root: [0, 1.62, 1.9], tip: [4.8, 1.68, 1.6], rootChord: 2.9, tipChord: 2.5, thick: 0.4, hinge: { chord: 0.24, from: 0.2, to: 1, angle: m.flap, color: grey } });
  pair(out, { ...wing, root: [4.8, 1.68, 1.6], tip: [13.6, 1.85, 0.5], rootChord: 2.5, tipChord: 1.15, thick: 0.25, hinge: { chord: 0.26, from: 0.35, to: 0.95, angle: -m.aileron, color: grey } }, m.aileron);
  engines(out, [[-4.3, 0], [4.3, 0]], () => {
    loft(out, [[4.3, 0.34, 0.34, 1.35], [3.4, 0.55, 0.62, 1.28], [0.4, 0.5, 0.55, 1.3], [-2.2, 0.12, 0.15, 1.5]], 10, s => (s === 0 ? green : white));
    propeller(out, 4.3, 1.35, 1.9, m.turn, 6, green, m.spinning);
  });
  surface(out, { root: [0, 1.2, -8.2], tip: [0, 5.2, -11.8], rootChord: 4.2, tipChord: 2.2, thick: 0.25, top: green, under: green, vertical: true, hinge: { chord: 0.3, from: 0, to: 1, angle: m.rudder * 0.7, color: white } });
  pair(out, { root: [0, 5.25, -11.9], tip: [4.4, 5.3, -12.9], rootChord: 2.1, tipChord: 1.1, thick: 0.15, top: white, under: grey, hinge: { chord: 0.35, from: 0, to: 1, angle: -m.elevator * 0.5, color: grey } });
  if (m.brake) for (const x of [-1, 1]) out.push({ c: '#e8ecef', p: [[x * 1.6, 1.8, 0.2], [x * 3.8, 1.85, 0.1], [x * 3.8, 2.4, -0.3], [x * 1.6, 2.35, -0.2]] });
  light(out, [-13.6, 1.85, 0.2], '#ff2a2a', 0.2);
  light(out, [13.6, 1.85, 0.2], '#2aff5a', 0.2);
  if (m.gear > 0) {
    const drop = -1 - 0.7 * m.gear;
    for (const x of [-1, 1]) { strut(out, [x * 1.2, -0.7, -0.8], [x * 2.0, drop, -1.0], 0.12); for (const dx of [-0.2, 0.2]) wheel(out, [x * 2.0 + dx, drop, -1.0], 0.4, 0.22); }
    strut(out, [0, -0.9, 8], [0, drop, 8], 0.09);
    for (const dx of [-0.16, 0.16]) wheel(out, [dx, drop - 0.1, 8], 0.3, 0.16);
  }
}

/** A business jet: engines on the tail, swept wing, T-tail. */
export function bizjet(out: Part[], m: Moves) {
  const white = '#f5f6f8', gold = '#b8923a', dark = '#23344d', grey = '#c6ccd3';
  const hull: Section[] = [[9.4, 0.04, 0.04, -0.15], [8.2, 0.45, 0.45, -0.05], [6.6, 0.85, 0.92, 0.08], [4, 0.95, 1.0, 0.12], [-3.5, 0.95, 1.0, 0.12], [-6.5, 0.55, 0.6, 0.4], [-9.3, 0.08, 0.12, 0.65]];
  door(out, skinOf(hull), -0.3, 0.8, 5.8, 0.8);
  loft(out, hull, 14,
    (s, a) => (Math.sin(a) < -0.45 ? dark : Math.sin(a) < -0.25 && s > 0 ? gold : white));
  for (const x of [-1, 1]) out.push({ c: '#16283e', bias: 0.004, p: [[x * 0.06, 0.8, 7.7], [x * 0.55, 0.68, 7.4], [x * 0.8, 0.42, 6.7], [x * 0.06, 1.05, 6.7]] });
  windows(out, 0.95, 0.36, 4.4, -2.5, 1.05);
  pair(out, { root: [0.8, -0.5, 1.7], tip: [7.6, -0.05, -1.9], rootChord: 3.4, tipChord: 1.2, thick: 0.25, top: grey, under: grey, hinge: { chord: 0.24, from: 0, to: 0.6, angle: m.flap, color: '#aab2bc' } });
  pair(out, { root: [7.6, -0.05, -1.9], tip: [8.2, 1.0, -2.9], rootChord: 1.2, tipChord: 0.5, thick: 0.08, top: white, under: gold, vertical: true });
  engines(out, [[-1.65, 0], [1.65, 0]], () => {
    loft(out, [[-2.6, 0.55, 0.55, 0.55], [-3.3, 0.63, 0.63, 0.55], [-5.2, 0.52, 0.52, 0.55], [-6, 0.35, 0.35, 0.55]], 12, s => (s === 0 ? '#d9dde2' : white));
    intake(out, [-2.59, 0.45, 0.45, 0.55]);
    registration(out, () => 0.62, 0.55, -4.2, 0.3, dark); // on the engine pods, moved out with them
  });
  for (const x of [-1, 1]) strut(out, [x * 0.7, 0.4, -4.2], [x * 1.2, 0.55, -4.2], 0.45, grey);
  surface(out, { root: [0, 0.8, -5.6], tip: [0, 4.0, -8.8], rootChord: 3.2, tipChord: 1.6, thick: 0.2, top: dark, under: dark, vertical: true, hinge: { chord: 0.3, from: 0, to: 1, angle: m.rudder * 0.7, color: gold } });
  pair(out, { root: [0, 4.05, -8.9], tip: [3.4, 4.1, -10.4], rootChord: 1.7, tipChord: 0.7, thick: 0.12, top: white, under: grey, hinge: { chord: 0.35, from: 0, to: 1, angle: -m.elevator * 0.5, color: grey } });
  if (m.brake) for (const x of [-1, 1]) out.push({ c: '#e8ecef', p: [[x * 2, -0.2, -0.8], [x * 5.5, 0, -2], [x * 5.5, 0.55, -2.4], [x * 2, 0.4, -1.3]] });
  light(out, [-8.2, 1.0, -3], '#ff2a2a', 0.18);
  light(out, [8.2, 1.0, -3], '#2aff5a', 0.18);
  if (m.gear > 0) {
    const drop = -0.7 - 0.95 * m.gear;
    for (const x of [-1, 1]) { strut(out, [x * 1.3, -0.5, -0.9], [x * 1.7, drop, -1.1], 0.09); wheel(out, [x * 1.75, drop, -1.1], 0.37, 0.25); }
    strut(out, [0, -0.7, 6], [0, drop, 6.1], 0.07);
    wheel(out, [0, drop, 6.1], 0.28, 0.18);
  }
}

/** A delta-winged interceptor with foreplanes, in the class of the Eurofighter. */
export function delta(out: Part[], m: Moves) {
  const top = '#8a939c', side = '#9ea6ae', belly = '#b8bec5';
  const paint = (_: number, a: number) => (Math.sin(a) > 0.6 ? top : Math.sin(a) < -0.6 ? belly : side);
  loft(out, [[8.2, 0.03, 0.03, 0.05], [6.6, 0.36, 0.38, 0.08], [4.4, 0.62, 0.66, 0.1], [1, 1.05, 0.72, 0], [-4, 1.15, 0.66, 0], [-6.4, 0.9, 0.52, 0]], 12, (s, a) => (s === 0 ? '#6b737c' : paint(s, a)));
  loft(out, [[5.4, 0.06, 0.05, 0.6], [4.2, 0.36, 0.5, 0.68], [2.8, 0.34, 0.44, 0.66], [1.2, 0.1, 0.08, 0.66]], 12, () => '#35597a');
  loft(out, [[3.2, 0.82, 0.34, -0.66], [0.5, 0.85, 0.42, -0.6], [-2.5, 0.5, 0.25, -0.4]], 10, (_, a) => (Math.sin(a) > 0.6 ? side : belly));
  intake(out, [3.21, 0.72, 0.27, -0.66]);
  engines(out, [[-0.52, 0], [0.52, 0]], () => {
    loft(out, [[-6.2, 0.5, 0.5, 0], [-7.0, 0.42, 0.42, 0]], 10, () => '#4a5058');
    intake(out, [-7.01, 0.34, 0.34, 0], '#17191c');
  });
  pair(out, { root: [0.9, -0.15, 2.3], tip: [5.4, -0.15, -4.1], rootChord: 7.6, tipChord: 1.1, thick: 0.18, top, under: belly, hinge: { chord: 0.16, from: 0.05, to: 0.95, angle: m.flap - m.aileron - m.elevator * 0.4, color: side } }, m.flap + m.aileron - m.elevator * 0.4);
  pair(out, { root: [0.6, 0.3, 5.0], tip: [2.3, 0.15, 3.6], rootChord: 1.5, tipChord: 0.5, thick: 0.08, top: side, under: belly });
  surface(out, { root: [0, 0.6, -2.2], tip: [0, 3.6, -5.8], rootChord: 4, tipChord: 1.2, thick: 0.16, top: side, under: side, vertical: true, hinge: { chord: 0.25, from: 0.05, to: 0.75, angle: m.rudder, color: top } });
  for (const x of [-1, 1]) {
    out.push({ c: '#d52b1e', bias: 0.004, p: [[x * 3.0, -0.04, -3.0], [x * 3.6, -0.04, -3.45], [x * 3.0, -0.04, -3.9], [x * 2.4, -0.04, -3.45]] }); // roundels
    out.push({ c: '#ffffff', bias: 0.006, p: [[x * 3.0, -0.03, -3.3], [x * 3.25, -0.03, -3.45], [x * 3.0, -0.03, -3.6], [x * 2.75, -0.03, -3.45]] });
    light(out, [x * 5.5, -0.15, -4.4], x < 0 ? '#ff2a2a' : '#2aff5a');
  }
  for (const x of [-0.52, 0.52])
    for (let i = 0; i < 3 && m.flame > 0; i++) {
      const r = 0.32 - i * 0.09, from = -7 - i * 0.8, to = from - 1.2 - 0.4 * Math.abs(Math.sin(m.turn * 3 + i));
      const c = ['#8fc4ff', '#ffb02e', '#ff6a1a'][i];
      for (const a of [-1, 1]) out.push({ c, p: [[x - r, 0, from], [x, a * r, from], [x + r, 0, from], [x, 0, to]] });
    }
  if (m.brake) out.push({ c: '#c0392b', p: [[-0.5, 0.75, 0], [0.5, 0.75, 0], [0.5, 1.9, -1.5], [-0.5, 1.9, -1.5]] });
  if (m.gear > 0) {
    const drop = -0.6 - 1.15 * m.gear;
    for (const x of [-1, 1]) { strut(out, [x * 1.0, -0.4, -1.3], [x * 1.55, drop, -1.4], 0.08); wheel(out, [x * 1.62, drop, -1.4], 0.37, 0.24); }
    strut(out, [0, -0.6, 3.6], [0, drop, 3.8], 0.07);
    wheel(out, [0, drop, 3.8], 0.27, 0.17);
  }
}

/** A four-engined military transport, in the class of the Hercules. */
export function transport(out: Part[], m: Moves) {
  const green = '#68735f', dark = '#545e4d', belly = '#8b9384';
  loft(out, [[14.5, 0.3, 0.3, 0], [13.6, 1.3, 1.25, 0.1], [11.5, 2.1, 2.1, 0.35], [6, 2.2, 2.25, 0.4], [-4, 2.2, 2.25, 0.4], [-9, 1.6, 1.4, 1.35], [-15, 0.3, 0.45, 2.3]], 16,
    (s, a) => (s === 0 ? '#2e3330' : Math.sin(a) < -0.55 ? belly : green));
  for (const x of [-1, 1]) {
    out.push({ c: '#1d2b36', bias: 0.004, p: [[x * 0.1, 1.75, 13.2], [x * 1.25, 1.45, 12.7], [x * 1.85, 0.95, 11.6], [x * 0.1, 2.35, 11.8]] });
    loft(out, [[3.5, 0.02, 0.02, -1.3], [2, 0.01, 0.01, -1.3]], 6, () => dark);
    for (const part of out.slice(-12)) part.p = part.p.map(([r, u, f]): P => [r + x * 2, u, f]);
    out.push({ c: '#d52b1e', bias: 0.004, p: [[x * 2.21, 1.5, -5], [x * 2.21, 0.8, -5.7], [x * 2.21, 0.1, -5], [x * 2.21, 0.8, -4.3]] });
    out.push({ c: '#ffffff', bias: 0.006, p: [[x * 2.23, 1.1, -5], [x * 2.23, 0.8, -5.3], [x * 2.23, 0.5, -5], [x * 2.23, 0.8, -4.7]] });
    loft(out, [[4, 0.1, 0.1, -1.05], [2, 0.55, 0.65, -1.05], [-3, 0.55, 0.65, -1.05], [-5, 0.1, 0.1, -0.9]], 8, () => dark); // wheel housings
    for (const part of out.slice(-6 * 12)) part.p = part.p.map(([r, u, f]): P => [r + x * 2.05, u, f]);
  }
  const wing = { top: green, under: belly };
  pair(out, { ...wing, root: [0, 2.65, 2.9], tip: [9, 2.7, 2.4], rootChord: 4.9, tipChord: 4.6, thick: 0.6, hinge: { chord: 0.24, from: 0.25, to: 1, angle: m.flap, color: dark } });
  pair(out, { ...wing, root: [9, 2.7, 2.4], tip: [20, 3.2, 0.9], rootChord: 4.6, tipChord: 2.4, thick: 0.4, hinge: { chord: 0.26, from: 0.3, to: 0.95, angle: -m.aileron, color: dark } }, m.aileron);
  engines(out, [[-10.6, 0], [-5.4, 0], [5.4, 0], [10.6, 0]], () => {
    loft(out, [[5.4, 0.3, 0.3, 2.15], [4.6, 0.6, 0.75, 2.05], [1.6, 0.58, 0.72, 2.1], [-1, 0.2, 0.25, 2.5]], 10, s => (s === 0 ? '#2e3330' : green));
    propeller(out, 5.4, 2.15, 2.05, m.turn, 4, dark, m.spinning);
  });
  surface(out, { root: [0, 2.2, -9.5], tip: [0, 8.6, -14.2], rootChord: 6, tipChord: 2.8, thick: 0.4, top: green, under: green, vertical: true, hinge: { chord: 0.3, from: 0.05, to: 0.95, angle: m.rudder * 0.7, color: dark } });
  pair(out, { root: [0.6, 1.95, -11.6], tip: [8, 2.1, -13.6], rootChord: 3.6, tipChord: 1.8, thick: 0.25, ...wing, hinge: { chord: 0.32, from: 0, to: 1, angle: -m.elevator * 0.5, color: dark } });
  if (m.brake) for (const x of [-1, 1]) out.push({ c: '#c5ccc0', p: [[x * 2.4, 2.9, -0.2], [x * 8, 3, -0.4], [x * 8, 4, -1], [x * 2.4, 3.9, -0.8]] });
  light(out, [-20, 3.2, 0], '#ff2a2a', 0.28);
  light(out, [20, 3.2, 0], '#2aff5a', 0.28);
  // the wheels stay down: they are half inside their housings anyway
  for (const x of [-1, 1]) for (const f of [-0.2, -1.9]) { strut(out, [x * 2.1, -1, f], [x * 2.35, -1.6, f], 0.14); wheel(out, [x * 2.4, -1.6, f], 0.6, 0.42); }
  if (m.gear > 0) {
    const drop = -1 - 0.7 * m.gear;
    strut(out, [0, -1.6, 9.5], [0, drop, 9.5], 0.12);
    for (const dx of [-0.3, 0.3]) wheel(out, [dx, drop - 0.05, 9.5], 0.45, 0.25);
  }
}

/** Concorde: a needle of a fuselage, an ogival wing, four engines in two boxes and a nose that droops. */
export function concorde(out: Part[], m: Moves) {
  const white = '#f4f5f7', shade = '#d5d9df', belly = '#c3c8cf', blue = '#1f3f7a';
  const start = out.length;
  loft(out, [[31, 0.04, 0.04, -0.15], [28, 0.45, 0.45, -0.05], [24, 1.05, 1.1, 0.1], [19, 1.4, 1.55, 0.2], [-14, 1.4, 1.55, 0.2], [-22, 0.9, 1, 0.45], [-31, 0.08, 0.12, 0.85]], 14,
    (s, a) => (s === 0 ? '#3a3f46' : Math.sin(a) < -0.5 ? belly : Math.sin(a) > 0.3 ? white : shade));
  // the windscreen
  for (const x of [-1, 1]) out.push({ c: '#1d2b36', bias: 0.006, p: [[x * 0.08, 1.33, 24.4], [x * 0.85, 0.95, 24], [x * 0.8, 1.35, 22.6], [x * 0.08, 1.72, 22.9]] });
  // the nose is lowered for take-off and landing, so that the pilots can see the runway
  const droop = Math.tan(0.21 * m.gear);
  for (const part of out.slice(start)) part.p = part.p.map(([r, u, f]): P => [r, f > 22.5 ? u - (f - 22.5) * droop : u, f]);
  const tail: Section[] = [[-14, 1.4, 1.55, 0.2], [-22, 0.9, 1, 0.45], [-31, 0.08, 0.12, 0.85]];
  registration(out, skinOf(tail), 0.45, -18.5, 0.75, blue);
  windows(out, 1.42, 0.45, 18, -14, 1.3);
  for (const x of [-1, 1]) out.push({ c: blue, bias: 0.005, p: [[x * 1.42, -0.1, 19], [x * 1.42, -0.1, -14], [x * 1.42, -0.4, -14], [x * 1.42, -0.4, 19]] });
  // the wing: from a long narrow strake to the broad delta, piece by piece
  const wing: [number, number, number][] = [[1.2, 15, 34], [2.6, 5, 24.2], [4.8, -2.5, 16.8], [8.2, -8.8, 10.6], [11.2, -13.2, 6.2], [12.8, -16.4, 2.6]]; // out, leading edge, chord
  for (let i = 0; i + 1 < wing.length; i++) {
    const [x0, f0, c0] = wing[i], [x1, f1, c1] = wing[i + 1], u = (x: number) => -0.75 - x * 0.03;
    const at = { root: [x0, u(x0), f0] as P, tip: [x1, u(x1), f1] as P, rootChord: c0, tipChord: c1, thick: 0.3, top: white, under: belly };
    // every piece is cut at the same share of its chord, or slits show between neighbours; the innermost does not move
    const moves = i > 0 ? 1 : 0;
    pair(out, { ...at, hinge: { chord: 0.2, from: 0, to: 1, angle: (-m.aileron * 0.6 - m.elevator * 0.5) * moves, color: i > 0 ? shade : white } }, (m.aileron * 0.6 - m.elevator * 0.5) * moves);
  }
  surface(out, { root: [0, 1.5, -13], tip: [0, 8.8, -25.5], rootChord: 13, tipChord: 3.6, thick: 0.4, top: white, under: white, vertical: true, hinge: { chord: 0.25, from: 0.05, to: 0.9, angle: m.rudder * 0.7, color: shade } });
  surface(out, { root: [0, 3.4, -18.5], tip: [0, 8.2, -25.6], rootChord: 3, tipChord: 2.4, thick: 0.44, top: blue, under: blue, vertical: true }); // a flash of colour on the fin
  engines(out, [[-4.7, 0], [4.7, 0]], () => {
    loft(out, [[-4, 1.55, 0.3, -1.15], [-7, 1.75, 0.85, -1.65], [-17, 1.75, 0.85, -1.7], [-20, 1.5, 0.65, -1.55]], 8, s => (s === 0 ? shade : '#b4bac2'));
    for (const x of [-0.8, 0.8]) {
      intake(out, [-6.9, 0.62, 0.62, -1.65], '#17191c');
      for (const part of out.slice(-1)) part.p = part.p.map(([r, u, f]): P => [r + x, u, f + 0.3]);
      intake(out, [-20.02, 0.6, 0.55, -1.55], '#2a2d31');
      for (const part of out.slice(-1)) part.p = part.p.map(([r, u, f]): P => [r + x, u, f]);
      for (let i = 0; i < 3 && m.flame > 0; i++) {
        const r = 0.55 - i * 0.15, from = -20 - i * 1.4, to = from - 2.4 - 0.7 * Math.abs(Math.sin(m.turn * 3 + i));
        for (const a of [-1, 1]) out.push({ c: ['#8fc4ff', '#ffb02e', '#ff6a1a'][i], p: [[x - r, -1.55, from], [x, -1.55 + a * r, from], [x + r, -1.55, from], [x, -1.55, to]] });
      }
    }
  });
  light(out, [-12.9, -1.15, -18.5], '#ff2a2a', 0.25);
  light(out, [12.9, -1.15, -18.5], '#2aff5a', 0.25);
  if (m.gear > 0) {
    const drop = -1.5 - 3.3 * m.gear;
    for (const x of [-1, 1]) {
      strut(out, [x * 3.3, -1, -8], [x * 3.6, drop, -8], 0.2);
      for (const f of [-7.3, -8.7]) wheel(out, [x * 3.65, drop, f], 0.62, 0.5);
    }
    strut(out, [0, -1.1, 13], [0, drop, 13.4], 0.14);
    for (const x of [-0.35, 0.35]) wheel(out, [x, drop - 0.05, 13.4], 0.45, 0.25);
  }
  // it stands high on its legs, or the tail would touch at take-off; main wheels just behind the middle
  for (const part of out) part.p = part.p.map(([r, u, f]): P => [r, u + 3.2, f + 6]);
}
