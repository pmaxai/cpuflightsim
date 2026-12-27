import { FLEET, stallSpeed } from './aircraft';
import { local, place, runwayHeight, type Airport } from './airports';
import type { State, Touch } from './flight';
import type { Face, Vec3 } from './world';

/** Where the glide path meets the runway, metres past the threshold. */
export const aimPoint = (a: Airport) => Math.min(320, a.length * 0.2);
/** A sensible speed over the threshold, m/s: a third above the stall with full flaps. */
export const approachSpeed = (plane: number) => stallSpeed(FLEET[plane], FLEET[plane].flapDegrees.length - 1) * 1.3;

/** The same runway, landed on from the other end. */
export function reversed(a: Airport): Airport {
  const [x, z] = place(a, a.length, 0);
  return { ...a, x, z, heading: a.heading + Math.PI, elevation: runwayHeight(a, a.length), slope: -a.slope, runways: a.runways.map(o => -o), also: undefined };
}

/** The end of the runway this aircraft is coming to, or nothing if it is not on an approach. */
export function approach(s: State, a: Airport): Airport | null {
  for (const end of [a, reversed(a)]) {
    const p = local(end, s.x, s.z), turned = Math.cos(s.yaw - end.heading);
    // and not merely passing over, far above the glide path
    const high = s.y - end.elevation > 250 + Math.max(0, -p.along) * Math.tan((end.glide * Math.PI) / 180) * 2;
    if (p.along < 100 && p.along > -9000 && Math.abs(p.across) < 250 + Math.max(0, -p.along) * 0.2 && turned > 0.5 && !high) return end;
  }
  return null;
}

/** Square hoops along the glide path: fly through them and the runway is where you arrive. */
export function guideFaces(s: State, airports: Airport[]): Face[] {
  if (!s.airborne || FLEET[s.plane].rotor) return [];
  for (const airport of airports) {
    const a = approach(s, airport);
    if (!a) continue;
    const aim = aimPoint(a), slope = Math.tan((a.glide * Math.PI) / 180), mine = local(a, s.x, s.z).along;
    const faces: Face[] = [];
    for (let out = 500; out <= 6000; out += 500) {
      const along = aim - out;
      if (along < mine + 60) continue; // passed
      const y = runwayHeight(a, aim) + out * slope + 2, half = 22, t = 0.6 + Math.min(2, (along - mine) / 1500);
      const at = (across: number, up: number): Vec3 => {
        const [x, z] = place(a, along, across);
        return [x, y + up, z];
      };
      for (const [x0, x1, y0, y1] of [[-half, half, 12, 12 + t], [-half, half, -12 - t, -12], [-half - t, -half, -12, 12], [half, half + t, -12, 12]])
        faces.push({ c: '#58ff9a', unlit: true, glow: true, bias: 0.01, p: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)] });
    }
    return faces;
  }
  return [];
}

export interface Rating {
  score: number; grade: string; code: string;
  lines: [string, string, number][]; // what was measured, the value, points lost
}

/** Marks out of 100 for a touchdown, or null if it was not on an airfield's runway. */
export function rate(t: Touch, plane: number, airports: Airport[]): Rating | null {
  if (FLEET[plane].rotor) return null; // runway marks mean nothing to a helicopter
  for (const airport of airports) {
    for (const strip of [airport, ...(airport.also ?? [])]) {
      const p = local(strip, t.x, t.z);
      const offset = strip.runways.map(o => p.across - o).sort((m, n) => Math.abs(m) - Math.abs(n))[0];
      if (p.along < -5 || p.along > strip.length + 5 || Math.abs(offset) > strip.width / 2 + 1) continue;
      // which way was it landed?
      const back = Math.cos(t.yaw - strip.heading) < 0, end = back ? reversed(strip) : strip;
      const past = (back ? strip.length - p.along : p.along) - aimPoint(end);
      const fast = (t.speed - approachSpeed(plane) * 0.92) * 3.6, crab = Math.abs(Math.atan2(Math.sin(t.yaw - end.heading), Math.cos(t.yaw - end.heading))) * 180 / Math.PI;
      const lost = (v: number, free: number, per: number, most: number) => Math.min(most, Math.round(Math.max(0, v - free) * per));
      const lines: Rating['lines'] = [
        ['Sink rate', `${t.sink.toFixed(1)} m/s`, lost(t.sink, 0.6, 18, 40)],
        ['Off centreline', `${Math.abs(offset).toFixed(1)} m`, lost(Math.abs(offset), 2, 2, 20)],
        ['Touchdown point', `${Math.abs(past).toFixed(0)} m ${past < 0 ? 'short' : 'long'}`, lost(Math.abs(past), 80, 0.06, 20)],
        ['Speed', `${Math.round(t.speed * 3.6)} km/h`, lost(Math.abs(fast), 20, 0.4, 20)],
        ['Heading', `${crab.toFixed(0)} deg off`, lost(crab, 3, 2, 10)],
      ];
      const score = t.crashed ? 0 : Math.max(0, 100 - lines.reduce((n, l) => n + l[2], 0));
      const grade = t.crashed ? 'Crash' : score >= 90 ? 'Excellent' : score >= 75 ? 'Good' : score >= 50 ? 'Acceptable' : 'Rough';
      return { score, grade, code: airport.code, lines };
    }
  }
  return null;
}

const STORE = 'cpuflightsim.best';
/** Keeps the best mark per airfield and aircraft; returns the one to beat. */
export function record(r: Rating, plane: number): number {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, number>, key = `${r.code}/${plane}`;
    const before = all[key] ?? 0;
    if (r.score > before) localStorage.setItem(STORE, JSON.stringify({ ...all, [key]: r.score }));
    return before;
  } catch { return 0; } // private window
}

export function drawRating(g: CanvasRenderingContext2D, W: number, H: number, r: Rating, best: number): void {
  const w = 360, h = 190, x = (W - w) / 2, y = 90;
  g.fillStyle = 'rgba(10,18,30,.85)';
  g.fillRect(x, y, w, h);
  g.textAlign = 'center';
  g.fillStyle = r.score >= 75 ? '#7dff9b' : r.score >= 50 ? '#ffe070' : '#ff8070';
  g.font = 'bold 22px monospace';
  g.fillText(`${r.grade} landing at ${r.code}: ${r.score}`, W / 2, y + 32);
  g.font = '14px monospace';
  r.lines.forEach(([what, value, lost], n) => {
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.fillText(what, x + 24, y + 62 + n * 21);
    g.fillText(value, x + 180, y + 62 + n * 21);
    g.textAlign = 'right';
    g.fillStyle = lost ? '#ffb070' : '#7dff9b';
    g.fillText(lost ? `-${lost}` : 'ok', x + w - 24, y + 62 + n * 21);
  });
  g.textAlign = 'center';
  g.fillStyle = '#9bd';
  g.fillText(r.score > best ? (best ? `New best (was ${best})` : 'First mark here') : `Best here: ${best}`, W / 2, y + h - 14);
}
