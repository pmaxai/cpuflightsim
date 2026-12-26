import type { Scene } from './scene';

export interface View { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; distance: number }

const SKY = [140, 196, 238];
const NEAR = 2;

/** Renders rows y0..y1 of a W x H picture into pixels (RGBA), with a depth buffer. Returns triangles drawn. */
export function renderBand(scene: Scene, view: View, W: number, H: number, y0: number, y1: number, pixels: Uint32Array, depth: Float32Array): number {
  const rows = y1 - y0;
  pixels.fill(0xff000000 | (SKY[2] << 16) | (SKY[1] << 8) | SKY[0]);
  depth.fill(0);
  const F = W * 0.7;
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch),
    cr = Math.cos(view.roll), sr = Math.sin(view.roll);
  const { size, cell, height, color } = scene;
  const reach = Math.ceil(view.distance / cell);
  const ci = Math.floor(view.x / cell), cj = Math.floor(view.z / cell);
  const span = reach * 2 + 2;
  // camera-space vertices of the visible square, computed once
  const vx = new Float32Array(span * span), vy = new Float32Array(span * span), vz = new Float32Array(span * span);
  const wrap = (n: number) => ((n % size) + size) % size;
  for (let b = 0; b < span; b++)
    for (let a = 0; a < span; a++) {
      const i = ci - reach + a, j = cj - reach + b;
      const x = i * cell - view.x, y = height[wrap(j) * size + wrap(i)] - view.y, z = j * cell - view.z;
      const p = x * cy - z * sy, q = x * sy + z * cy, u = y * cp - q * sp, d = y * sp + q * cp;
      const n = b * span + a;
      vx[n] = p * cr - u * sr; vy[n] = p * sr + u * cr; vz[n] = d;
    }

  let drawn = 0;
  const xs = [0, 0, 0, 0], ys = [0, 0, 0, 0], ws = [0, 0, 0, 0];
  const tri = [0, 0, 0];
  const fill = (ax: number, ay: number, aw: number, bx: number, by: number, bw: number, cx: number, cyy: number, cw: number, rgba: number) => {
    let area = (bx - ax) * (cyy - ay) - (by - ay) * (cx - ax);
    if (area === 0) return;
    if (area < 0) { let t = bx; bx = cx; cx = t; t = by; by = cyy; cyy = t; t = bw; bw = cw; cw = t; area = -area; }
    const top = Math.max(y0, Math.ceil(Math.min(ay, by, cyy) - 0.5)), bottom = Math.min(y1 - 1, Math.floor(Math.max(ay, by, cyy) - 0.5));
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), right = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    if (top > bottom || left > right) return;
    drawn++;
    // 1/z is linear in screen space
    const dwx = ((bw - aw) * (cyy - ay) - (cw - aw) * (by - ay)) / area;
    const dwy = ((cw - aw) * (bx - ax) - (bw - aw) * (cx - ax)) / area;
    for (let y = top; y <= bottom; y++) {
      // the span of this row, from the three edges
      let from = left, to = right;
      const py = y + 0.5;
      for (let e = 0; e < 3; e++) {
        const px = e === 0 ? ax : e === 1 ? bx : cx, qy = e === 0 ? ay : e === 1 ? by : cyy;
        const ex = (e === 0 ? bx : e === 1 ? cx : ax) - px, ey = (e === 0 ? by : e === 1 ? cyy : ay) - qy;
        const k = ex * (py - qy);
        if (ey > 0) to = Math.min(to, Math.floor(px + k / ey - 0.5));
        else if (ey < 0) from = Math.max(from, Math.ceil(px + k / ey - 0.5));
        else if (k < 0) to = -1;
      }
      let index = (y - y0) * W + from;
      let w = aw + dwx * (from + 0.5 - ax) + dwy * (py - ay);
      for (let x = from; x <= to; x++, index++, w += dwx)
        if (w > depth[index]) { depth[index] = w; pixels[index] = rgba; }
    }
  };

  const emit = (colorIndex: number) => {
    // clip against the near plane, then project
    let n = 0;
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3], za = vz[a], zb = vz[b];
      if (za > NEAR) { const w = 1 / za; xs[n] = W / 2 + vx[a] * F * w; ys[n] = H / 2 - vy[a] * F * w; ws[n] = w; n++; }
      if (za > NEAR !== zb > NEAR) {
        const t = (NEAR - za) / (zb - za), w = 1 / NEAR;
        xs[n] = W / 2 + (vx[a] + (vx[b] - vx[a]) * t) * F * w;
        ys[n] = H / 2 - (vy[a] + (vy[b] - vy[a]) * t) * F * w;
        ws[n] = w; n++;
      }
    }
    if (n < 3) return;
    const distance = Math.hypot(vx[tri[0]], vy[tri[0]], vz[tri[0]]);
    const haze = Math.min(1, (distance / view.distance) ** 2);
    const r = color[colorIndex] + (SKY[0] - color[colorIndex]) * haze,
      g = color[colorIndex + 1] + (SKY[1] - color[colorIndex + 1]) * haze,
      b = color[colorIndex + 2] + (SKY[2] - color[colorIndex + 2]) * haze;
    const rgba = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    for (let k = 1; k + 1 < n; k++) fill(xs[0], ys[0], ws[0], xs[k], ys[k], ws[k], xs[k + 1], ys[k + 1], ws[k + 1], rgba);
  };

  if (rows <= 0) return 0;
  for (let b = 0; b < span - 1; b++)
    for (let a = 0; a < span - 1; a++) {
      const n = b * span + a, k = (wrap(cj - reach + b) * size + wrap(ci - reach + a)) * 6;
      tri[0] = n; tri[1] = n + 1; tri[2] = n + span + 1; emit(k);
      tri[0] = n; tri[1] = n + span + 1; tri[2] = n + span; emit(k + 3);
    }
  return drawn;
}
