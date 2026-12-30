import { FLEET } from './aircraft';
import type { Camera } from './camera';
import { GEAR_HEIGHT, type State } from './flight';
import { convergence } from './geo';

const DEG = Math.PI / 180;
type G = CanvasRenderingContext2D;

/** What the panel shows besides the aircraft itself. */
export interface Aim { bearing: number; distance: number; code: string }

/** Window frame and a panel with flight, navigation and engine displays, drawn over the outside view. */
export function drawCockpit(g: G, W: number, H: number, s: State, ground: number, aim: Aim): void {
  const top = H * 0.64;
  const shape = (color: string, points: [number, number][]) => {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  shape('#24272b', [[0, 0], [W, 0], [W, H * 0.06], [W * 0.5, H * 0.03], [0, H * 0.06]]);
  shape('#24272b', [[0, 0], [W * 0.035, 0], [W * 0.1, top + 20], [0, top + 40]]);
  shape('#24272b', [[W, 0], [W * 0.965, 0], [W * 0.9, top + 20], [W, top + 40]]);
  shape('#1b1d20', [[0, top + 30], [W * 0.2, top - 8], [W * 0.5, top + 14], [W * 0.8, top - 8], [W, top + 30], [W, H], [0, H]]);

  const y = top + 30, h = Math.max(70, H - 92 - y), mid = y + h / 2;
  const wide = Math.min(h * 1.25, W * 0.17), tape = Math.min(72, W * 0.06);
  attitude(g, W / 2 - wide / 2, y, wide, h, s);
  const craft = FLEET[s.plane];
  speedTape(g, W / 2 - wide / 2 - tape - 6, y, tape, h, s.airspeed * 3.6, 10, 'km/h');
  speedTape(g, W / 2 + wide / 2 + 6, y, tape, h, Math.max(0, s.y - GEAR_HEIGHT), 100, 'm');
  climbBar(g, W / 2 + wide / 2 + tape + 12, y, 14, h, s.vel[1]);

  const radius = h / 2;
  compass(g, W / 2 + wide / 2 + tape + 46 + radius, mid, radius, s, aim);

  // engine and configuration
  const x = W / 2 - wide / 2 - tape - 32 - Math.max(150, W * 0.12), w = Math.max(150, W * 0.12);
  box(g, x, y, w, h);
  g.font = '12px monospace';
  g.textAlign = 'left';
  const bar = (row: number, label: string, part: number, colour: string, text: string) => {
    const by = y + 16 + row * Math.min(22, h / 6);
    g.fillStyle = '#9aa4ae';
    g.fillText(label, x + 8, by + 4);
    g.fillStyle = '#2b3036';
    g.fillRect(x + 56, by - 5, w - 108, 10);
    g.fillStyle = colour;
    g.fillRect(x + 56, by - 5, (w - 108) * Math.max(0, Math.min(1, part)), 10);
    g.fillStyle = '#e8ecf0';
    g.fillText(text, x + w - 46, by + 4);
  };
  bar(0, 'THR', s.thr, s.afterburner && s.thr > 0.9 ? '#ff8c2a' : '#58c878', `${Math.round(s.thr * 100)}%`);
  bar(1, 'FLAPS', s.flaps / Math.max(1, craft.flapDegrees.length - 1), '#62a8e8', `${craft.flapDegrees[s.flaps]}`);
  bar(2, 'GEAR', s.gear, s.gear > 0.99 ? '#58c878' : '#d8b040', s.gear > 0.99 ? 'DOWN' : s.gear < 0.01 ? 'UP' : '...');
  bar(3, 'AGL', (s.y - GEAR_HEIGHT - Math.max(0, ground)) / 500, '#8b9096', `${Math.max(0, Math.round(s.y - GEAR_HEIGHT - Math.max(0, ground)))}`);
}

function box(g: G, x: number, y: number, w: number, h: number): void {
  g.fillStyle = '#0c0d0e';
  g.fillRect(x, y, w, h);
  g.strokeStyle = '#596068';
  g.lineWidth = 2;
  g.strokeRect(x, y, w, h);
}

/** Artificial horizon with a pitch ladder and bank marks. */
function attitude(g: G, x: number, y: number, w: number, h: number, s: State): void {
  const cx = x + w / 2, cy = y + h / 2, perDeg = h / 40;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-s.roll);
  const horizon = (s.pitch / DEG) * perDeg, big = w + h;
  g.fillStyle = '#3f86c9';
  g.fillRect(-big, horizon - big * 4, big * 2, big * 4);
  g.fillStyle = '#8a5a2b';
  g.fillRect(-big, horizon, big * 2, big * 4);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 1.5;
  g.font = '10px monospace';
  g.textAlign = 'center';
  for (let a = -60; a <= 60; a += 5) {
    const line = horizon - a * perDeg;
    if (Math.abs(line) > h * 0.42) continue;
    const half = a === 0 ? w : a % 10 ? w * 0.08 : w * 0.17;
    g.beginPath();
    g.moveTo(-half, line);
    g.lineTo(half, line);
    g.stroke();
    if (a && a % 10 === 0) g.fillText(`${Math.abs(a)}`, half + 10, line + 3);
  }
  g.restore();
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5;
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const r = h * 0.46, t = a * DEG, len = a % 30 === 0 ? 8 : 4;
    g.beginPath();
    g.moveTo(Math.sin(t) * r, -Math.cos(t) * r);
    g.lineTo(Math.sin(t) * (r - len), -Math.cos(t) * (r - len));
    g.stroke();
  }
  g.rotate(-s.roll);
  g.fillStyle = '#ffd200';
  g.beginPath();
  g.moveTo(0, -h * 0.46 + 8); g.lineTo(-5, -h * 0.46 + 17); g.lineTo(5, -h * 0.46 + 17);
  g.fill();
  g.restore();
  g.strokeStyle = '#ffd200';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - w * 0.3, cy); g.lineTo(cx - w * 0.1, cy); g.lineTo(cx - w * 0.1, cy + 6);
  g.moveTo(cx + w * 0.3, cy); g.lineTo(cx + w * 0.1, cy); g.lineTo(cx + w * 0.1, cy + 6);
  g.stroke();
  g.strokeStyle = '#596068';
  g.lineWidth = 2;
  g.strokeRect(x, y, w, h);
}

/** A scale that slides past a fixed window showing the value. */
function speedTape(g: G, x: number, y: number, w: number, h: number, value: number, step: number, unit: string): void {
  box(g, x, y, w, h);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const per = h / (step * 6), cy = y + h / 2;
  g.strokeStyle = g.fillStyle = '#aab2ba';
  g.lineWidth = 1;
  g.font = '11px monospace';
  g.textAlign = 'center';
  for (let v = Math.ceil((value - step * 3.5) / step) * step; v <= value + step * 3.5; v += step) {
    if (v < 0) continue;
    const line = cy - (v - value) * per;
    g.beginPath();
    g.moveTo(x + w - 8, line);
    g.lineTo(x + w, line);
    g.stroke();
    if (Math.round(v / step) % 2 === 0) g.fillText(`${v}`, x + w / 2 - 4, line + 4);
  }
  g.restore();
  g.fillStyle = '#000';
  g.fillRect(x + 2, cy - 11, w - 4, 22);
  g.strokeStyle = '#fff';
  g.strokeRect(x + 2, cy - 11, w - 4, 22);
  g.fillStyle = '#7dff9b';
  g.font = 'bold 15px monospace';
  g.textAlign = 'center';
  g.fillText(`${Math.round(value)}`, x + w / 2, cy + 5);
  g.fillStyle = '#8a929a';
  g.font = '10px monospace';
  g.fillText(unit, x + w / 2, y + h - 4);
}

/** Climb and sink, up to 15 m/s either way, finer near level flight. */
function climbBar(g: G, x: number, y: number, w: number, h: number, climb: number): void {
  box(g, x, y, w, h);
  const cy = y + h / 2, part = Math.sign(climb) * Math.sqrt(Math.min(1, Math.abs(climb) / 15));
  g.fillStyle = climb >= 0 ? '#58c878' : '#e0a040';
  g.fillRect(x + 3, Math.min(cy, cy - part * h / 2), w - 6, Math.abs(part) * h / 2);
  g.fillStyle = '#fff';
  g.fillRect(x, cy - 1, w, 2);
}

/** Heading turns under a fixed aircraft; the pink pointer shows the way to where one is going. */
function compass(g: G, x: number, y: number, r: number, s: State, aim: Aim): void {
  g.fillStyle = '#0c0d0e';
  g.strokeStyle = '#596068';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.save();
  g.translate(x, y);
  g.rotate(-s.yaw - convergence(s.x, s.z));
  g.strokeStyle = g.fillStyle = '#dde3e9';
  g.font = '11px monospace';
  g.textAlign = 'center';
  g.lineWidth = 1;
  for (let d = 0; d < 360; d += 15) {
    g.save();
    g.rotate(d * DEG);
    g.beginPath();
    g.moveTo(0, -r + 1);
    g.lineTo(0, -r + (d % 45 ? 4 : 7));
    g.stroke();
    if (d % 90 === 0) g.fillText('NESW'[d / 90], 0, -r + 17);
    g.restore();
  }
  g.rotate(aim.bearing * DEG + convergence(s.x, s.z));
  g.fillStyle = '#ff4fd8';
  g.beginPath();
  g.moveTo(0, -r + 20); g.lineTo(-6, -r + 32); g.lineTo(-2, -r + 30); g.lineTo(-2, -r * 0.2); g.lineTo(2, -r * 0.2); g.lineTo(2, -r + 30); g.lineTo(6, -r + 32);
  g.fill();
  g.restore();
  g.fillStyle = '#ffd200';
  g.beginPath();
  g.moveTo(x, y - 8); g.lineTo(x + 6, y + 6); g.lineTo(x - 6, y + 6);
  g.fill();
  g.font = '10px monospace';
  g.textAlign = 'center';
  g.fillStyle = '#ffb0ee';
  g.fillText(`${aim.code} ${(aim.distance / 1000).toFixed(1)}`, x, y + r * 0.55);
}

/**
 * Where the aircraft is really going, marked on the view ahead: put this on the spot where the
 * runway begins and that is where the wheels will be.
 */
export function drawFlightPath(g: G, W: number, H: number, s: State, eye: Camera): void {
  if (!s.airborne || s.crashed || Math.hypot(...s.vel) < 15) return;
  const cy = Math.cos(eye.yaw), sy = Math.sin(eye.yaw), cp = Math.cos(eye.pitch), sp = Math.sin(eye.pitch),
    cr = Math.cos(eye.roll), sr = Math.sin(eye.roll);
  const [dx, dy, dz] = s.vel;
  const a = dx * cy - dz * sy, b = dx * sy + dz * cy, c = dy * cp - b * sp, d = dy * sp + b * cp;
  if (d <= 0) return;
  const F = W * 0.7, x = W / 2 + ((a * cr - c * sr) / d) * F, y = H / 2 - ((a * sr + c * cr) / d) * F;
  if (x < 20 || x > W - 20 || y < 40 || y > H * 0.66) return;
  g.strokeStyle = '#7dff9b';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, 7, 0, Math.PI * 2);
  g.moveTo(x - 16, y); g.lineTo(x - 7, y);
  g.moveTo(x + 7, y); g.lineTo(x + 16, y);
  g.moveTo(x, y - 7); g.lineTo(x, y - 13);
  g.stroke();
}
