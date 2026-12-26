import type { State } from './flight';
import type { Vec3, World } from './world';

const NEAR = 1;

export function render(g: CanvasRenderingContext2D, W: number, H: number, world: World, s: State): void {
  const F = W * 0.7;
  const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), cp = Math.cos(s.pitch), sp = Math.sin(s.pitch),
    cr = Math.cos(s.roll), sr = Math.sin(s.roll);

  // world to camera: yaw, pitch, roll
  const cam = (q: Vec3): Vec3 => {
    const x = q[0] - s.x, y = q[1] - s.y, z = q[2] - s.z;
    const a = x * cy - z * sy, b = x * sy + z * cy, c = y * cp - b * sp, d = y * sp + b * cp;
    return [a * cr - c * sr, a * sr + c * cr, d];
  };
  const sx = (v: Vec3) => W / 2 + (v[0] / v[2]) * F;
  const syy = (v: Vec3) => H / 2 - (v[1] / v[2]) * F;

  const clip = (v: Vec3[]): Vec3[] => {
    const out: Vec3[] = [];
    for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length], ia = a[2] > NEAR, ib = b[2] > NEAR;
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      }
    }
    return out;
  };
  const trace = (v: Vec3[]) => {
    g.beginPath();
    v.forEach((q, i) => (i ? g.lineTo(sx(q), syy(q)) : g.moveTo(sx(q), syy(q))));
    g.closePath();
  };
  const poly = (v: Vec3[], color: string) => {
    v = clip(v);
    if (v.length < 3) return;
    g.fillStyle = color;
    trace(v);
    g.fill();
  };

  g.fillStyle = '#8cc4ee';
  g.fillRect(0, 0, W, H);
  const R = 60000;
  poly(([[-R, -R], [R, -R], [R, R], [-R, R]]).map(([x, z]) => cam([x + s.x, 0, z + s.z])), world.ground);
  for (const f of world.flat) poly(f.p.map(cam), f.c);

  world.solid
    .map(f => {
      const v = f.p.map(cam);
      return { v, c: f.c, d: v.reduce((sum, q) => sum + Math.hypot(q[0], q[1], q[2]), 0) / v.length };
    })
    .sort((a, b) => b.d - a.d)
    .forEach(f => poly(f.v, f.c));

  g.strokeStyle = '#ff8c00';
  g.lineWidth = 4;
  world.rings.forEach((r, n) => {
    if (s.passed[n]) return;
    const pts: Vec3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.283;
      pts.push(cam([r.x + Math.cos(a) * 40, r.y + Math.sin(a) * 40, r.z]));
    }
    if (pts.every(q => q[2] > NEAR)) { trace(pts); g.stroke(); }
  });
}
