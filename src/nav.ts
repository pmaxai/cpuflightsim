import { local, place, runwayHeight, type Airport } from './airports';
import { GEAR_HEIGHT, type State } from './flight';

const DEG = Math.PI / 180;
export const bearing = (dx: number, dz: number) => (Math.atan2(dx, dz) / DEG + 360) % 360;

export interface Guidance {
  distance: number;      // to the threshold, m
  bearing: number;       // degrees
  seconds: number | null;
  /** Instrument landing needles, in degrees; null outside their range. Positive: the runway line is to the right, the glide path above. */
  ils: { localizer: number; glideslope: number } | null;
}

export function guidance(s: State, airport: Airport): Guidance {
  const dx = airport.x - s.x, dz = airport.z - s.z, distance = Math.hypot(dx, dz);
  const speed = Math.hypot(s.vel[0], s.vel[2]);
  const p = local(airport, s.x, s.z);
  // measured from aiming points beyond the runway end and just past the threshold
  const localizer = Math.atan2(-p.across, airport.length + 300 - p.along) / DEG;
  const out = 300 - p.along;
  const above = s.y - GEAR_HEIGHT - runwayHeight(airport, 300);
  const glideslope = airport.glide - Math.atan2(above, Math.max(out, 1)) / DEG;
  const inRange = p.along < 250 && out < 30000 && Math.abs(localizer) < 20;
  return { distance, bearing: bearing(dx, dz), seconds: speed > 10 ? distance / speed : null, ils: inRange ? { localizer, glideslope } : null };
}

/** Fields with a hill in the usual approach: the autopilot comes to these from the other end. */
const OTHER_END = new Set(['LOIJ']);
/** The runway as it is approached on autopilot. */
export function approachFrom(a: Airport): Airport {
  if (!OTHER_END.has(a.code)) return a;
  const [x, z] = place(a, a.length, 0);
  return { ...a, x, z, heading: a.heading + Math.PI, elevation: runwayHeight(a, a.length), slope: -a.slope };
}

/** Where the autopilot steers: 12 km out on the approach, then down the runway line. */
/** Where the final approach is joined, m before the threshold: closer in where a mountain stands further out. */
export const finalLength = (a: Airport): number => a.code === 'LOWI' ? 7000 : 12000;

export function steerTo(s: State, a: Airport): { heading: number; onFinal: boolean } {
  const p = local(a, s.x, s.z);
  if (p.along < 0 && p.along > -15000 && Math.abs(p.across) < 2500)
    return { heading: a.heading - Math.max(-0.6, Math.min(0.6, p.across / 1500)), onFinal: true };
  const [fx, fz] = place(a, -finalLength(a), 0);
  return { heading: Math.atan2(fx - s.x, fz - s.z), onFinal: false };
}
