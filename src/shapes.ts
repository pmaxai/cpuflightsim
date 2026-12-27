/* The building blocks of the aircraft models, in their own coordinates. */

/** Model coordinates: metres right, up and forward of the centre. */
export type P = [number, number, number];
/** n: which way the surface faces at each corner, for smooth shading. mist: see-through, 0..1. */
export interface Part { c: string; p: P[]; bias?: number; n?: P[]; mist?: number; flame?: { radius: number; length: number }; fine?: boolean } // fine: a marking, left out when far off

export const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A body cross-section: position along the length, half width, half height, centre height. */
export type Section = [f: number, w: number, h: number, y: number];
export const around = ([f, w, h, y]: Section, sides: number, i: number): P => {
  const a = ((i + 0.5) / sides) * Math.PI * 2;
  return [Math.cos(a) * w, y + Math.sin(a) * h, f];
};
export function loft(out: Part[], sections: Section[], sides: number, color: (segment: number, angle: number) => string) {
  const round = sides < 8 ? sides : Math.max(sides, Math.round(sides * 1.5));
  // a curve through the given cross-sections, never bulging beyond the two it runs between
  const between = (s: number, t: number) => {
    const at = (n: number) => sections[Math.max(0, Math.min(sections.length - 1, n))];
    return sections[s].map((v, k) => {
      const [a, b, c, d] = [at(s - 1)[k], v, at(s + 1)[k], at(s + 2)[k]];
      if (k === 0) return b + (c - b) * t;
      const x = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      return Math.max(Math.min(b, c), Math.min(Math.max(b, c), x));
    }) as Section;
  };
  const rings: Section[] = [between(0, 0)], segment: number[] = [];
  for (let s = 0; s + 1 < sections.length; s++)
    for (const t of [0.5, 1]) { rings.push(between(s, t)); segment.push(s); }
  // which way the skin faces: round the cross-section, and leaning with the taper along the body
  const normals = rings.map((ring, r) => {
    const a = rings[Math.max(0, r - 1)], b = rings[Math.min(rings.length - 1, r + 1)], df = b[0] - a[0] || 1;
    const dw = (b[1] - a[1]) / df, dh = (b[2] - a[2]) / df, dy = (b[3] - a[3]) / df, [, w, h] = ring;
    return Array.from({ length: round }, (_, i): P => {
      const angle = ((i + 0.5) / round) * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
      const x = h * c, y = w * s, z = -(dw * h * c * c + dh * w * s * s + dy * w * s), l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    });
  });
  for (let r = 0; r + 1 < rings.length; r++) {
    const from = rings[r], to = rings[r + 1];
    for (let i = 0; i < round; i++)
      out.push({
        c: color(segment[r], ((i + 1) / round) * Math.PI * 2 % (Math.PI * 2)),
        p: [around(from, round, i), around(from, round, i + 1), around(to, round, i + 1), around(to, round, i)],
        n: [normals[r][i], normals[r][(i + 1) % round], normals[r + 1][(i + 1) % round], normals[r + 1][i]],
      });
  }
}

export interface Surface {
  root: P; tip: P;              // leading edge at both ends
  rootChord: number; tipChord: number;
  thick: number;
  top: string; under: string;
  vertical?: boolean;
  /** Hinged rear part: share of the chord, span it covers (0..1) and deflection in radians (+ trailing edge down or right). */
  hinge?: { chord: number; from: number; to: number; angle: number; color: string };
}
/** A wing or tail surface with some thickness and a movable trailing edge. */
export function surface(out: Part[], s: Surface) {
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
      // rounded like a wing: tipped forward at the leading edge, flat at the thickest point, back at the rear
      const facing = (forward: number): P => (s.vertical ? [side, 0, forward] : [0, side, forward]);
      const nose = facing(0.55), crest = facing(0.02), tail = facing(-0.14);
      out.push({ c: color, p: [a.le, b.le, lift(b.back(0.3), bulge), lift(a.back(0.3), bulge)], n: [nose, nose, crest, crest] });
      out.push({ c: color, p: [lift(a.back(0.3), bulge), lift(b.back(0.3), bulge), b.back(end), a.back(end)], n: [crest, crest, tail, tail] });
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
export function pair(out: Part[], s: Surface, leftAngle = s.hinge?.angle ?? 0) {
  surface(out, s);
  const flip = ([r, u, f]: P): P => [-r, u, f];
  surface(out, { ...s, root: flip(s.root), tip: flip(s.tip), hinge: s.hinge && { ...s.hinge, angle: leftAngle } });
}

/** A wheel: an eight-sided disc on each face, and the tread. */
export function wheel(out: Part[], [x, y, z]: P, radius: number, width: number) {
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
export function strut(out: Part[], a: P, b: P, width: number, c = '#8a9097') {
  out.push({ c, p: [[a[0], a[1], a[2] + width], [a[0], a[1], a[2] - width], [b[0], b[1], b[2] - width], [b[0], b[1], b[2] + width]] });
  out.push({ c, p: [[a[0] + width, a[1], a[2]], [a[0] - width, a[1], a[2]], [b[0] - width, b[1], b[2]], [b[0] + width, b[1], b[2]]] });
}
/** Propeller blades and spinner; the blades turn with the given angle. */
export function propeller(out: Part[], nose: number, y: number, radius: number, turn: number, blades: number, spinner: string, spinning = false) {
  if (spinning) { // too fast to see the blades: a faint disc with a ring where the yellow tips are
    disc(out, radius, 0.22, '#4a4e55', (r, a) => [Math.cos(a) * r, y + Math.sin(a) * r, nose + 0.12]);
    ring(out, radius * 0.9, radius, 0.38, '#f6d65a', (r, a) => [Math.cos(a) * r, y + Math.sin(a) * r, nose + 0.13]);
  }
  for (let i = 0; i < blades && !spinning; i++) {
    const a = turn + (i / blades) * Math.PI * 2;
    const at = (r: number, off: number): P => [Math.cos(a + off) * r, y + Math.sin(a + off) * r, nose + 0.12];
    out.push({ c: '#2b2d31', p: [at(0.15, -0.5), at(radius * 0.9, -0.06), at(radius * 0.9, 0.06), at(0.15, 0.5)] });
    out.push({ c: '#f2c200', p: [at(radius * 0.9, -0.06), at(radius, -0.045), at(radius, 0.045), at(radius * 0.9, 0.06)] });
  }
  loft(out, [[nose - 0.1, 0.24, 0.24, y], [nose + 0.45, 0.02, 0.02, y]], 8, () => spinner);
}
const SIDES = 16;
/** A see-through disc, as a spinning propeller or rotor appears; `at` places a point by radius and angle. */
export function disc(out: Part[], radius: number, mist: number, c: string, at: (r: number, a: number) => P) {
  for (let i = 0; i < SIDES; i += 2) out.push({ c, mist, p: [at(0, 0), ...[i, i + 1, i + 2].map(k => at(radius, (k / SIDES) * Math.PI * 2))] });
}
export function ring(out: Part[], inner: number, outer: number, mist: number, c: string, at: (r: number, a: number) => P) {
  for (let i = 0; i < SIDES; i++) {
    const a = (i / SIDES) * Math.PI * 2, b = ((i + 1) / SIDES) * Math.PI * 2;
    out.push({ c, mist, p: [at(inner, a), at(outer, a), at(outer, b), at(inner, b)] });
  }
}

/* ---------- markings ---------- */

// strokes on a grid two wide and four high, enough for a registration
const LETTERS: Record<string, number[][]> = {
  O: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 0, 2, 0], [0, 4, 2, 4]],
  E: [[0, 0, 0, 4], [0, 0, 2, 0], [0, 2, 1.6, 2], [0, 4, 2, 4]],
  C: [[0, 0, 0, 4], [0, 0, 2, 0], [0, 4, 2, 4]],
  P: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 2, 2, 4], [0, 2, 2, 2]],
  U: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 0, 2, 0]],
  '-': [[0.3, 2, 1.7, 2]],
};
/** Which way the side of the body faces there, so that paint on it is lit like the paint around it. */
const facingOut = (skin: (u: number, f: number) => number, side: number, [, u, f]: P): P => {
  const lean = (skin(u + 0.05, f) - skin(u - 0.05, f)) / 0.1, l = Math.hypot(1, lean);
  return [side / l, -lean / l, 0];
};
/**
 * The registration on both sides of the body, `high` metres tall, centred at `middle` along it.
 * `skin` gives how far out the side is at a height and place, so that the letters lie on it.
 */
export function registration(out: Part[], skin: (u: number, f: number) => number, u: number, middle: number, high: number, c: string) {
  const text = 'OE-CPU', unit = high / 4, step = unit * 3, width = step * text.length - unit, half = unit * 0.32;
  for (const side of [-1, 1])
    [...text].forEach((letter, n) => {
      for (const [x0, y0, x1, y1] of LETTERS[letter]) {
        // read from the nose on the left side, towards it on the right
        const point = (x: number, y: number): P => {
          const f = middle + side * (n * step + x * unit - width / 2), h = u + (y - 2) * unit;
          return [side * (skin(h, f) + 0.025), h, f];
        };
        const flat = y0 === y1, grow = half / unit;
        const corners: [number, number][] = flat ? [[x0 - grow, y0 - grow], [x1 + grow, y0 - grow], [x1 + grow, y0 + grow], [x0 - grow, y0 + grow]]
          : [[x0 - grow, y0], [x0 + grow, y0], [x1 + grow, y1], [x1 - grow, y1]];
        const p = corners.map(([x, y]) => point(x, y));
        out.push({ c, bias: 0.006, p, n: p.map(q => facingOut(skin, side, q)), fine: true });
      }
    });
}
/** How far out the side of a lofted body is, at a height and place along it. */
export const skinOf = (sections: Section[]) => (u: number, f: number): number => {
  let i = 0;
  while (i + 2 < sections.length && f < sections[i + 1][0]) i++;
  const a = sections[i], b = sections[i + 1], t = Math.max(0, Math.min(1, (a[0] - f) / (a[0] - b[0] || 1)));
  const w = a[1] + (b[1] - a[1]) * t, h = a[2] + (b[2] - a[2]) * t, y = a[3] + (b[3] - a[3]) * t;
  return w * Math.sqrt(Math.max(0.05, 1 - ((u - y) / h) ** 2));
};
/** The outline of a door on both sides of the body. */
export function door(out: Part[], skin: (u: number, f: number) => number, low: number, top: number, front: number, wide: number, c = '#7d848d') {
  const t = Math.min(0.07, wide * 0.08);
  for (const side of [-1, 1]) {
    const at = (u: number, f: number): P => [side * (skin(u, f) + 0.025), u, f];
    const line = (u0: number, u1: number, f0: number, f1: number) => {
      const p = [at(u0, f0), at(u1, f0), at(u1, f1), at(u0, f1)];
      out.push({ c, bias: 0.005, p, n: p.map(q => facingOut(skin, side, q)), fine: true });
    };
    // the uprights in short pieces, so that they follow the round of the body and do not sink into it
    for (let i = 0; i < 5; i++) {
      const u0 = low + ((top - low) * i) / 5, u1 = low + ((top - low) * (i + 1)) / 5;
      line(u0, u1, front, front - t);
      line(u0, u1, front - wide + t, front - wide);
    }
    line(top - t, top, front, front - wide);
    line(low, low + t, front, front - wide);
  }
}
/** An afterburner flame from the nozzle at `at`, pointing aft. */
export const flame = (out: Part[], at: P, radius: number, length: number) => out.push({ c: '#ff8c32', p: [at], flame: { radius, length } });
export const light = (out: Part[], [x, y, z]: P, c: string, size = 0.14) =>
  out.push({ c, bias: 0.004, p: [[x, y + size, z], [x, y, z + size], [x, y - size, z], [x, y, z - size]] });

export interface Moves { aileron: number; elevator: number; rudder: number; flap: number; turn: number; gear: number; flame: number; brake: number; spinning?: boolean }

