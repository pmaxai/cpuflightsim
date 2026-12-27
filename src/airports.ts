export interface Airport {
  code: string; name: string;
  x: number; z: number;      // threshold of the runway that is approached
  heading: number;           // landing direction, radians (0 north, clockwise)
  length: number; width: number;
  elevation: number; slope: number; // height at the threshold; rise per metre along the runway
  runways: number[];         // sideways offsets
  glide: number;             // approach angle, degrees
  start: { along: number; reverse: boolean };
  also?: Airport[];          // further runways in other directions
  level?: [number, number];  // across: how far the field is flat to the left and right
}

export const AIRPORTS: Airport[] = [
  { code: 'VAL', name: 'Valley Field', x: 0, z: -100, heading: 0, length: 2300, width: 60, elevation: 0, slope: 0, runways: [0], glide: 3, start: { along: 100, reverse: false } },
  { code: 'INT', name: 'Coast International', x: 38000, z: -20000, heading: Math.PI / 2, length: 3600, width: 60, elevation: 0, slope: 0, runways: [0, 500], glide: 3, start: { along: 60, reverse: false } },
  // short and sloping: land uphill, take off downhill
  { code: 'MTN', name: 'Mountain Strip', x: -32000, z: 28000, heading: 0, length: 700, width: 30, elevation: 900, slope: 0.04, runways: [0], glide: 3.5, start: { along: 680, reverse: true } },
];

/** Position relative to an airport: distance along the landing direction, and to its right. */
export function local(a: Airport, x: number, z: number): { along: number; across: number } {
  const dx = x - a.x, dz = z - a.z, s = Math.sin(a.heading), c = Math.cos(a.heading);
  return { along: dx * s + dz * c, across: dx * c - dz * s };
}
export function place(a: Airport, along: number, across: number): [number, number] {
  const s = Math.sin(a.heading), c = Math.cos(a.heading);
  return [a.x + along * s + across * c, a.z + along * c - across * s];
}
export const runwayHeight = (a: Airport, along: number) => a.elevation + a.slope * Math.max(0, Math.min(a.length, along));
const withAll = (a: Airport): Airport[] => [a, ...(a.also ?? [])];
export function onRunway(airports: Airport[], x: number, z: number): boolean {
  return airports.flatMap(withAll).some(a => {
    const p = local(a, x, z);
    return p.along >= -0.5 && p.along <= a.length + 0.5 && a.runways.some(o => Math.abs(p.across - o) <= a.width / 2);
  });
}
/** Is this spot so close to a runway that nothing should grow or be built there? */
export function nearRunway(airports: Airport[], x: number, z: number): boolean {
  return airports.flatMap(withAll).some(a => {
    const p = local(a, x, z);
    return p.along > -900 && p.along < a.length + 900 && p.across > -350 && p.across < a.runways[a.runways.length - 1] + 350;
  });
}
