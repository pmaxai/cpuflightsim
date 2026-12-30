import type { View } from './camera';
import { FLEET } from './aircraft';
import { compass } from './geo';
import { GEAR_HEIGHT, stalled, WINDS, type State } from './flight';

export interface Perf { fps: number; ms: number; info: string }

export function drawHud(g: CanvasRenderingContext2D, W: number, H: number, s: State, perf: Perf, view: View, ground: number): void {
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  if (view === 'front' || view === 'cockpit') {
  g.moveTo(W / 2 - 30, H / 2); g.lineTo(W / 2 - 10, H / 2);
  g.moveTo(W / 2 + 10, H / 2); g.lineTo(W / 2 + 30, H / 2);
  }
  g.stroke();

  g.fillStyle = 'rgba(0,0,0,.65)';
  g.fillRect(0, H - 88, W, 88);
  g.fillRect(0, 0, W, 34);
  g.fillStyle = '#fff';
  g.font = '18px monospace';
  g.textAlign = 'left';
  const hdg = compass(s.yaw, s.x, s.z);
  const rings = s.passed.filter(Boolean).length;
  const climb = `${s.vel[1] >= 0 ? '+' : ''}${s.vel[1].toFixed(1)}`;
  g.fillText(`AIRSPEED ${Math.round(s.airspeed * 3.6)} km/h${FLEET[s.plane].fbw ? `  MACH ${s.mach.toFixed(2)}` : ''}   ALT ${Math.round(s.y - GEAR_HEIGHT)} m   HEIGHT ${Math.max(0, Math.round(s.y - GEAR_HEIGHT - Math.max(0, ground)))} m   CLIMB ${climb} m/s   HDG ${hdg}${s.passed.length ? `   RINGS ${rings}/${s.passed.length}` : ''}`, 14, H - 62);
  const wind = WINDS[s.wind];
  const windText = wind.speed ? `${Math.round(wind.speed * 3.6)} km/h from ${wind.from}, ground speed ${Math.round(Math.hypot(s.vel[0], s.vel[2]) * 3.6)}` : 'calm';
  g.fillText(`THROTTLE ${Math.round(s.thr * 100)}%${s.braking ? '  BRAKES' : ''}${s.afterburner ? ' + AFTERBURNER' : ''}   FLAPS ${FLEET[s.plane].flapDegrees[s.flaps]}   ASSIST ${FLEET[s.plane].fbw ? 'fly-by-wire' : s.assist ? 'on' : 'off'}   TRIM ${FLEET[s.plane].fbw || s.assist ? 'auto' : ((s.trim * 180) / Math.PI).toFixed(1)}   WIND ${windText}`, 14, H - 38);
  if (s.fuel !== undefined || (s.power ?? 1) < 1) {
    const low = (s.fuel ?? 1) <= 0.25 || (s.power ?? 1) < 1;
    g.fillStyle = low ? '#ff6a5a' : '#fff';
    g.fillText([s.fuel === undefined ? '' : `FUEL ${Math.ceil(s.fuel * 100)}%`, (s.power ?? 1) < 1 ? `ENGINE POWER ${Math.round((s.power ?? 1) * 100)}%` : ''].join('   ').trim(), 14, 92);
    g.fillStyle = '#fff';
  }
  g.font = '13px monospace';
  g.fillText('W/S throttle  Arrows fly  F/V flaps  Space brake  1-6/U plane  7-9 field  P to  Z auto  . time-lapse  M map  C camera  Enter replay  X look  R restart  , smoke  T best run  0 hoops  Y sound  Esc menu', 14, H - 14, W - 28);
  g.textAlign = 'right';
  g.fillText(`${W}x${H}  ${perf.fps.toFixed(0)} FPS  ${perf.ms.toFixed(1)} ms`, W - 10, 54);
  g.fillText(perf.info, W - 10, 72);
  g.textAlign = 'center';
  g.fillText(s.msg, W / 2, 22);
  g.textAlign = 'left';
  g.font = '14px monospace';
  g.fillText(FLEET[s.plane].name, 14, 54);
  g.textAlign = 'center';
  if (!s.crashed && stalled(s)) {
    g.fillStyle = '#f33';
    g.font = 'bold 28px monospace';
    g.fillText('STALL', W / 2, H / 2 - 60);
  }
}
