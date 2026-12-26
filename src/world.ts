export type Vec3 = [number, number, number]; // metres: x east, y up, z north
export interface Face { c: string; p: Vec3[] }
export interface Box { x: number; z: number; w: number; h: number }
export interface Peak { x: number; z: number; w: number; h: number }
export interface Ring { x: number; y: number; z: number }
export interface World {
  ground: string;
  flat: Face[];   // drawn first, in order
  solid: Face[];  // depth sorted
  boxes: Box[];
  peaks: Peak[];
  rings: Ring[];
  onRunway(x: number, z: number): boolean;
}

/** The fictional world. A real-terrain world only has to return the same shape. */
export function createWorld(): World {
  const flat: Face[] = [], solid: Face[] = [], boxes: Box[] = [], peaks: Peak[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const quad = (x0: number, z0: number, x1: number, z1: number, c: string) =>
    flat.push({ c, p: [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]] });

  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 16000, z = (rnd() - 0.5) * 16000, s = 100 + rnd() * 350;
    quad(x, z, x + s, z + s, ['#4f8a3c', '#7a9a45', '#a3924f', '#3f7436'][i % 4]);
  }
  quad(1500, -6000, 1900, 6000, '#2f6fa8');
  quad(-30, -100, 30, 1300, '#444');
  for (let z = -60; z < 1280; z += 80) quad(-1.5, z, 1.5, z + 40, '#eee');

  function box(x: number, z: number, w: number, h: number, colors: string[]) {
    const base: Vec3[] = [[x - w, 0, z - w], [x + w, 0, z - w], [x + w, 0, z + w], [x - w, 0, z + w]];
    const up = (p: Vec3): Vec3 => [p[0], h, p[2]];
    base.forEach((p, i) => {
      const q = base[(i + 1) % 4];
      solid.push({ c: colors[p[0] === q[0] ? 1 : 0], p: [p, q, up(q), up(p)] });
    });
    solid.push({ c: colors[2], p: base.map(up) });
    boxes.push({ x, z, w, h });
  }
  for (let i = 0; i < 50; i++) {
    const x = -900 + rnd() * 600, z = 1800 + rnd() * 900, w = 15 + rnd() * 20, h = 20 + rnd() * 100;
    box(x, z, w, h, ['#9aa3ad', '#7d8791', '#c3cad1']);
  }
  box(90, 200, 12, 35, ['#d8d0c0', '#b8b0a0', '#c0392b']);

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.283, r = 5500 + rnd() * 2500;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, w = 600 + rnd() * 700, h = 300 + rnd() * 600;
    peaks.push({ x, z, w, h });
    const b: Vec3[] = [[x - w, 0, z], [x, 0, z - w], [x + w, 0, z], [x, 0, z + w]];
    b.forEach((p, j) => solid.push({ c: ['#6b6355', '#7d7565', '#8c8473', '#5d5649'][j], p: [p, b[(j + 1) % 4], [x, h, z]] }));
  }

  // spaced for a climb of about 3.5 m/s; the last one sits on the approach to the runway
  const rings = ([[0, 130, 2000], [600, 220, 3400], [2200, 300, 1800], [2200, 300, -600], [0, 200, -2200], [0, 60, -900]] as Vec3[])
    .map(([x, y, z]) => ({ x, y, z }));

  return {
    ground: '#5c8f42', flat, solid, boxes, peaks, rings,
    onRunway: (x, z) => Math.abs(x) < 30 && z > -100 && z < 1300,
  };
}
