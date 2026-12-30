/*
 * The map's projection: Lambert's conformal conic, x metres east and z metres north of the
 * origin (tools/geo.py does the same). Shapes and angles are true everywhere and distances are
 * within a percent from Barcelona to Berlin. Away from the middle meridian, north of the map
 * and true north part a little: convergence() says by how much.
 */
import austria from '../places/austria.json';

const R = 6371000, D = Math.PI / 180;
const [lat0, lon0] = austria.origin, [p1, p2] = austria.parallels;
const t = (lat: number) => Math.tan(Math.PI / 4 + (lat * D) / 2);
const n = Math.log(Math.cos(p1 * D) / Math.cos(p2 * D)) / Math.log(t(p2) / t(p1));
const F = (Math.cos(p1 * D) * t(p1) ** n) / n;
const rho = (lat: number) => (R * F) / t(lat) ** n;
const rho0 = rho(lat0);

export function project(lat: number, lon: number): [number, number] {
  const r = rho(lat), a = n * (lon - lon0) * D;
  return [r * Math.sin(a), rho0 - r * Math.cos(a)];
}

export function unproject(x: number, z: number): [lat: number, lon: number] {
  const r = Math.hypot(x, rho0 - z);
  return [(2 * Math.atan(((R * F) / r) ** (1 / n)) - Math.PI / 2) / D, lon0 + Math.atan2(x, rho0 - z) / n / D];
}

/** True bearing minus the direction on the map at a point, rad: add it to a map heading to get the compass. */
export const convergence = (x: number, z: number) => Math.atan2(x, rho0 - z);

/** A map heading as the compass shows it: whole degrees, 0..359. The invented world is flat and true. */
export const compass = (yaw: number, x: number, z: number) =>
  ((Math.round(((yaw + convergence(x, z)) * 180) / Math.PI) % 360) + 360) % 360;
