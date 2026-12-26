/** Light trainer, modelled on the Cessna 172S at maximum weight. SI units, angles in radians. */
export const AIRCRAFT = {
  mass: 1157,          // kg (2550 lb)
  wingArea: 16.2,      // m² (174 sq ft)
  aspectRatio: 7.4,
  oswald: 0.75,
  cd0: 0.031,
  cl0: 0.3,
  cdIdle: 0.012,       // extra drag of a windmilling propeller at idle
  clAlpha: 5,          // per radian
  // per flap notch: 0, 10, 20, 30 degrees
  flapDegrees: [0, 10, 20, 30],
  flapCl: [0, 0.3, 0.55, 0.72],
  flapCd: [0, 0.01, 0.03, 0.06],
  clMax: [1.54, 1.68, 1.79, 1.87],
  /** Full-throttle propeller thrust in N at airspeed v. */
  thrust: (v: number) => Math.max(0, 2400 + 1.15 * v - 0.252 * v * v),
};
export const RHO = 1.225;
export const G = 9.81;

export const stallAlpha = (flaps: number) => (AIRCRAFT.clMax[flaps] - AIRCRAFT.cl0 - AIRCRAFT.flapCl[flaps]) / AIRCRAFT.clAlpha;
export const stallSpeed = (flaps: number) => Math.sqrt((2 * AIRCRAFT.mass * G) / (RHO * AIRCRAFT.wingArea * AIRCRAFT.clMax[flaps]));

export function liftCoefficient(alpha: number, flaps: number): number {
  const base = AIRCRAFT.cl0 + AIRCRAFT.flapCl[flaps], max = AIRCRAFT.clMax[flaps], stall = stallAlpha(flaps);
  if (alpha > stall) return Math.max(max - (alpha - stall) * 4, Math.sin(2 * alpha));
  const cl = base + AIRCRAFT.clAlpha * alpha;
  return cl < -1 ? Math.min(-1 - (cl + 1) * 0.8, Math.sin(2 * alpha)) : cl;
}

export function dragCoefficient(alpha: number, flaps: number): number {
  const cl = liftCoefficient(alpha, flaps);
  const induced = (cl * cl) / (Math.PI * AIRCRAFT.aspectRatio * AIRCRAFT.oswald);
  const separated = alpha > stallAlpha(flaps) ? 1.2 * Math.sin(alpha - stallAlpha(flaps)) : 0;
  return AIRCRAFT.cd0 + AIRCRAFT.flapCd[flaps] + induced + separated;
}
