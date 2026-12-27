import { disc, light, loft, registration, ring, strut, type Moves, type P, type Part } from './shapes';

/** A light rescue helicopter: red and white, a shrouded tail rotor, skids. */
export function helicopter(out: Part[], m: Moves) {
  const red = '#d63a2a', white = '#f4f5f7', glass = '#2b4a68', dark = '#2a2d31', grey = '#aab2ba';
  // cabin: a glazed nose, a red belly
  loft(out, [[3.4, 0.08, 0.08, -0.35], [2.9, 0.6, 0.6, -0.22], [1.8, 0.95, 0.95, 0], [0, 1.0, 1.0, 0.02], [-1.6, 0.85, 0.85, 0.08], [-2.6, 0.35, 0.4, 0.3]], 14,
    (s, a) => (s < 3 && s > -1 && Math.sin(a) > -0.15 && s < 2 ? glass : Math.sin(a) < -0.2 ? red : s >= 3 && Math.sin(a) > 0.55 ? red : white));
  // engine cowling and mast
  loft(out, [[0.9, 0.1, 0.1, 1.0], [0.3, 0.55, 0.38, 1.05], [-1.4, 0.55, 0.4, 1.05], [-2.4, 0.15, 0.15, 0.85]], 10, () => red);
  strut(out, [0, 1.3, 0], [0, 1.75, 0], 0.1, dark);
  // tail boom, fin with the tail rotor in it, stabiliser
  loft(out, [[-2.3, 0.36, 0.38, 0.35], [-4.5, 0.2, 0.22, 0.45], [-6.6, 0.12, 0.14, 0.55]], 10, (_, a) => (Math.sin(a) < 0 ? white : red));
  out.push({ c: red, p: [[0, 0.5, -6.0], [0, 2.0, -7.3], [0, 2.0, -7.8], [0, 0.4, -7.2]] });
  out.push({ c: white, p: [[0, 0.5, -6.3], [0, -0.3, -7.1], [0, -0.3, -7.5], [0, 0.45, -7.2]] });
  const hub: P = [0, 0.75, -6.9];
  for (let i = 0; i < 5; i++) {
    const a = m.turn * 4 + (i / 5) * Math.PI * 2;
    for (const x of [-0.14, 0.14])
      out.push({ c: dark, bias: 0.003, p: [[x, hub[1], hub[2]], [x, hub[1] + Math.sin(a - 0.12) * 0.55, hub[2] + Math.cos(a - 0.12) * 0.55], [x, hub[1] + Math.sin(a + 0.12) * 0.55, hub[2] + Math.cos(a + 0.12) * 0.55]] });
  }
  for (const x of [-1, 1]) out.push({ c: white, p: [[x * 0.15, 0.55, -5.0], [x * 1.4, 0.55, -5.2], [x * 1.4, 0.55, -5.7], [x * 0.15, 0.55, -5.6]] });
  registration(out, () => 0.24, 0.42, -3.9, 0.22, white);
  if (m.spinning) {
    disc(out, 5.1, 0.14, dark, (r, a) => [Math.cos(a) * r, 1.79, Math.sin(a) * r]);
    ring(out, 4.7, 5.1, 0.25, '#f2c200', (r, a) => [Math.cos(a) * r, 1.8, Math.sin(a) * r]);
  }
  // the main rotor: four blades
  for (let i = 0; i < 4; i++) {
    const a = m.turn + (i / 4) * Math.PI * 2, at = (r: number, off: number): P => [Math.cos(a) * r - Math.sin(a) * off, 1.8, Math.sin(a) * r + Math.cos(a) * off];
    out.push({ c: dark, p: [at(0.3, -0.12), at(4.7, -0.16), at(4.7, 0.16), at(0.3, 0.12)] });
    out.push({ c: '#f2c200', p: [at(4.7, -0.16), at(5.1, -0.15), at(5.1, 0.15), at(4.7, 0.16)] });
  }
  // skids
  for (const x of [-1, 1]) {
    strut(out, [x * 1.15, -1.9, 2.0], [x * 1.15, -1.9, -1.6], 0.07, grey);
    strut(out, [x * 1.15, -1.9, 2.0], [x * 1.15, -1.65, 2.35], 0.07, grey);
    for (const z of [1.1, -0.9]) strut(out, [x * 0.6, -0.8, z], [x * 1.15, -1.9, z], 0.07, grey);
  }
  light(out, [-1.0, 0.1, 0.5], '#ff2a2a');
  light(out, [1.0, 0.1, 0.5], '#2aff5a');
}
