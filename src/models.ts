import { around, door, light, loft, pair, propeller, registration, skinOf, strut, surface, wheel, type Moves, type P, type Part, type Section } from './shapes';

export function highWing(out: Part[], m: Moves) {
  const white = '#f4f6f8', trim = '#c0392b';
  const hull: Section[] = [[2.45, 0.3, 0.32, -0.12], [1.75, 0.55, 0.55, -0.08], [1.1, 0.62, 0.72, 0.05], [-0.2, 0.62, 0.78, 0.1], [-1.2, 0.5, 0.55, 0.05], [-4.7, 0.09, 0.2, 0.22]];
  registration(out, skinOf(hull), 0.15, -2.3, 0.3, '#2b3440');
  door(out, skinOf(hull), -0.45, 0.62, 0.55, 0.95);
  loft(out, hull, 10,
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
  propeller(out, 2.45, -0.12, 0.95, m.turn, 2, '#e8ecef', m.spinning);
}

export function aerobatic(out: Part[], m: Moves) {
  const red = '#d62d20', yellow = '#f2c200', white = '#f7f7f2';
  const hull: Section[] = [[2.4, 0.42, 0.42, -0.05], [1.7, 0.55, 0.58, -0.02], [0.6, 0.55, 0.68, 0.02], [-0.8, 0.45, 0.55, 0.02], [-4.4, 0.07, 0.18, 0.18]];
  registration(out, skinOf(hull), 0.2, -2.2, 0.28, '#ffffff');
  loft(out, hull, 10,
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
  propeller(out, 2.4, -0.05, 1.05, m.turn, 3, white, m.spinning);
}

export function fighter(out: Part[], m: Moves) {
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

export function airliner(out: Part[], m: Moves) {
  const white = '#f3f5f8', grey = '#b7bec7', blue = '#1f5fa8';
  const hull: Section[] = [[17.6, 0.15, 0.15, 0], [16.6, 0.9, 0.9, 0.1], [14.6, 1.5, 1.55, 0.25], [12.5, 1.7, 1.75, 0.3], [7, 1.7, 1.75, 0.3], [1, 1.7, 1.75, 0.3], [-5, 1.7, 1.75, 0.3], [-9.5, 1.5, 1.45, 0.6], [-14, 0.9, 0.9, 1.2], [-17.5, 0.15, 0.25, 1.65]];
  registration(out, skinOf(hull), 0.08, -6.5, 0.55, blue);
  for (const f of [13, -10.2]) door(out, skinOf(hull), -0.15, 1.45, f, 1);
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

