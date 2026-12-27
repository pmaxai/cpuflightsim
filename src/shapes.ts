/* The building blocks of the aircraft models, in their own coordinates. */

/** Model coordinates: metres right, up and forward of the centre. */
export type P = [number, number, number];
export interface Part { c: string; p: P[]; bias?: number }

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
  for (let s = 0; s + 1 < sections.length; s++)
    for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) {
      const from = between(s, t0), to = between(s, t1);
      for (let i = 0; i < round; i++)
        out.push({
          c: color(s, ((i + 1) / round) * Math.PI * 2 % (Math.PI * 2)),
          p: [around(from, round, i), around(from, round, i + 1), around(to, round, i + 1), around(to, round, i)],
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
export function propeller(out: Part[], nose: number, y: number, radius: number, turn: number, blades: number, spinner: string) {
  for (let i = 0; i < blades; i++) {
    const a = turn + (i / blades) * Math.PI * 2;
    const at = (r: number, off: number): P => [Math.cos(a + off) * r, y + Math.sin(a + off) * r, nose + 0.12];
    out.push({ c: '#2b2d31', p: [at(0.15, -0.5), at(radius * 0.9, -0.06), at(radius * 0.9, 0.06), at(0.15, 0.5)] });
    out.push({ c: '#f2c200', p: [at(radius * 0.9, -0.06), at(radius, -0.045), at(radius, 0.045), at(radius * 0.9, 0.06)] });
  }
  loft(out, [[nose - 0.1, 0.24, 0.24, y], [nose + 0.45, 0.02, 0.02, y]], 8, () => spinner);
}
export const light = (out: Part[], [x, y, z]: P, c: string, size = 0.14) =>
  out.push({ c, bias: 0.004, p: [[x, y + size, z], [x, y, z + size], [x, y - size, z], [x, y, z - size]] });

export interface Moves { aileron: number; elevator: number; rudder: number; flap: number; turn: number; gear: number; flame: number; brake: number }

