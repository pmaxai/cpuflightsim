import { GEAR_HEIGHT, stalled, type State } from './flight';

export interface Perf { fps: number; ms: number }

export function drawHud(g: CanvasRenderingContext2D, W: number, H: number, s: State, perf: Perf): void {
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(W / 2 - 30, H / 2); g.lineTo(W / 2 - 10, H / 2);
  g.moveTo(W / 2 + 10, H / 2); g.lineTo(W / 2 + 30, H / 2);
  g.stroke();

  g.fillStyle = 'rgba(0,0,0,.65)';
  g.fillRect(0, H - 64, W, 64);
  g.fillRect(0, 0, W, 34);
  g.fillStyle = '#fff';
  g.font = '18px monospace';
  g.textAlign = 'left';
  const hdg = Math.round((((s.yaw * 180) / Math.PI) % 360 + 360) % 360) % 360;
  const rings = s.passed.filter(Boolean).length;
  g.fillText(`SPEED ${Math.round(s.v * 3.6)} km/h   ALT ${Math.round(s.y - GEAR_HEIGHT)} m   HDG ${hdg}   THROTTLE ${Math.round(s.thr * 100)}%   RINGS ${rings}/${s.passed.length}`, 14, H - 38);
  g.font = '14px monospace';
  g.fillText('W/S throttle  Down/Up nose up/down  Left/Right bank  A/D rudder  Space brake  R restart', 14, H - 14);
  g.textAlign = 'right';
  g.fillText(`${W}x${H}  ${perf.fps.toFixed(0)} FPS  ${perf.ms.toFixed(1)} ms`, W - 10, 22);
  g.textAlign = 'center';
  g.fillText(s.msg, W / 2, 22);
  if (!s.crashed && stalled(s)) {
    g.fillStyle = '#f33';
    g.font = 'bold 28px monospace';
    g.fillText('STALL', W / 2, H / 2 - 60);
  }
}
