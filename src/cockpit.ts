import { FLEET } from './aircraft';
import { GEAR_HEIGHT, type State } from './flight';

/** Window frame, instrument panel and three basic dials, drawn over the outside view. */
export function drawCockpit(g: CanvasRenderingContext2D, W: number, H: number, s: State): void {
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

  const radius = Math.max(20, Math.min((H - 88 - top - 40) / 2, W * 0.07));
  const y = top + 30 + radius;
  const dial = (x: number, label: string) => {
    g.fillStyle = '#0c0d0e';
    g.strokeStyle = '#8b9096';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#c8ccd0';
    g.font = '12px monospace';
    g.textAlign = 'center';
    g.fillText(label, x, y + radius * 0.6);
  };
  const needle = (x: number, turns: number, length: number) => {
    const a = turns * Math.PI * 2;
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.sin(a) * length, y - Math.cos(a) * length);
    g.stroke();
  };
  const left = W / 2 - radius * 2.4, right = W / 2 + radius * 2.4;

  dial(left, 'km/h');
  needle(left, Math.min(s.airspeed * 3.6 / FLEET[s.plane].dial, 0.94), radius * 0.85);

  dial(W / 2, '');
  g.save();
  g.beginPath();
  g.arc(W / 2, y, radius - 3, 0, Math.PI * 2);
  g.clip();
  g.translate(W / 2, y);
  g.rotate(-s.roll);
  const horizon = Math.max(-radius, Math.min(radius, (s.pitch * 180 / Math.PI) * (radius / 30)));
  g.fillStyle = '#3f86c9';
  g.fillRect(-radius * 2, -radius * 2, radius * 4, radius * 2 + horizon);
  g.fillStyle = '#8a5a2b';
  g.fillRect(-radius * 2, horizon, radius * 4, radius * 2);
  g.restore();
  g.strokeStyle = '#ffd200';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(W / 2 - radius * 0.6, y); g.lineTo(W / 2 - radius * 0.2, y);
  g.moveTo(W / 2 + radius * 0.2, y); g.lineTo(W / 2 + radius * 0.6, y);
  g.stroke();

  dial(right, 'alt m');
  const alt = Math.max(0, s.y - GEAR_HEIGHT);
  needle(right, alt / 10000, radius * 0.5);  // short: thousands
  needle(right, alt / 1000, radius * 0.85);  // long: hundreds
}
