import { FLEET } from './aircraft';
import type { Airport } from './airports';
import type { State } from './flight';
import { compass } from './geo';
import { guidance } from './nav';

/** Destination line, autopilot line and the two landing needles. */
export function drawNavigation(g: CanvasRenderingContext2D, W: number, H: number, s: State, airport: Airport): void {
  const n = guidance(s, airport);
  g.font = '14px monospace';
  g.textAlign = 'left';
  g.fillStyle = '#ffb0ee';
  const eta = n.seconds && n.seconds < 36000 ? `  ${Math.floor(n.seconds / 60)}:${String(Math.floor(n.seconds % 60)).padStart(2, '0')}` : '';
  g.fillText(`TO ${airport.code} ${airport.name}  ${(n.distance / 1000).toFixed(1)} km  bearing ${String(compass((n.bearing * Math.PI) / 180, s.x, s.z)).padStart(3, '0')}${eta}`, 14, 72);
  const ap = s.autopilot;
  if (ap) {
    g.fillStyle = '#7dff9b';
    const heading = compass(ap.heading, s.x, s.z);
    g.fillText(`AUTOPILOT ${ap.mode === 'nav' ? 'NAV' : ap.mode === 'land' ? 'LAND' : 'HOLD'}  ALT ${Math.round((ap.target ?? ap.altitude) - 2)} m  HDG ${heading}  SPEED ${Math.round(ap.speed * 3.6)} km/h`, 14, 90);
  }
  if (!n.ils || FLEET[s.plane].rotor) return; // the needles are for runway approaches
  const dots = (v: number, full: number) => Math.max(-1, Math.min(1, v / full));
  const span = 90, y = H * 0.5 + 130, x = W * 0.5 + 190;
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(W / 2 - span, y); g.lineTo(W / 2 + span, y);
  g.moveTo(W / 2, y - 8); g.lineTo(W / 2, y + 8);
  g.moveTo(x, H / 2 - span); g.lineTo(x, H / 2 + span);
  g.moveTo(x - 8, H / 2); g.lineTo(x + 8, H / 2);
  g.stroke();
  g.fillStyle = '#ff4fd8';
  const diamond = (px: number, py: number) => {
    g.beginPath();
    g.moveTo(px, py - 8); g.lineTo(px + 8, py); g.lineTo(px, py + 8); g.lineTo(px - 8, py);
    g.closePath();
    g.fill();
  };
  diamond(W / 2 + dots(n.ils.localizer, 5) * span, y);
  diamond(x, H / 2 - dots(n.ils.glideslope, 1.4) * span);
}
