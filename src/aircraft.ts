export interface Aircraft {
  name: string;
  mass: number; wingArea: number; aspectRatio: number; oswald: number;
  cd0: number; cdIdle: number; cl0: number; clAlpha: number;
  clMax: number[];          // per flap notch
  clMin: number;            // inverted stall
  flapDegrees: number[]; flapCl: number[]; flapCd: number[];
  thrust(v: number): number; // full-throttle thrust in N at airspeed v
  rollRate: number;          // rad/s with full deflection
  elevatorUp: number; elevatorDown: number; // degrees of angle of attack
  pitchStiffness: number; pitchDamping: number;
  trim: number;              // starting trim, degrees
  maxTouchdown: number;      // m/s over the ground
  takeoffHint: string;
}

/** Light trainer, modelled on the Cessna 172S at maximum weight. SI units. */
const TRAINER: Aircraft = {
  name: 'Trainer (Cessna 172)',
  mass: 1157,          // kg (2550 lb)
  wingArea: 16.2,      // m² (174 sq ft)
  aspectRatio: 7.4,
  oswald: 0.75,
  cd0: 0.031,
  cdIdle: 0.012,       // extra drag of a windmilling propeller at idle
  cl0: 0.3,
  clAlpha: 5,          // per radian
  flapDegrees: [0, 10, 20, 30],
  flapCl: [0, 0.3, 0.55, 0.72],
  flapCd: [0, 0.01, 0.03, 0.06],
  clMax: [1.54, 1.68, 1.79, 1.87],
  clMin: -1,
  thrust: v => Math.max(0, 2400 + 1.15 * v - 0.252 * v * v),
  rollRate: 1.6, elevatorUp: 11, elevatorDown: 9, pitchStiffness: 9, pitchDamping: 3,
  trim: 7, maxTouchdown: 45,
  takeoffHint: 'At 100 km/h hold Down arrow for a second to lift off',
};

/** Aerobatic monoplane in the class of the Extra 300: symmetric wing, lots of power. */
const AEROBATIC: Aircraft = {
  name: 'Aerobatic',
  mass: 820, wingArea: 10.7, aspectRatio: 6, oswald: 0.8,
  cd0: 0.022, cdIdle: 0.02, cl0: 0, clAlpha: 4.8,
  flapDegrees: [0], flapCl: [0], flapCd: [0],
  clMax: [1.5], clMin: -1.5,
  thrust: v => Math.min(3800, (0.8 * 224000) / Math.max(v, 1)),
  rollRate: 4.5, elevatorUp: 14, elevatorDown: 14, pitchStiffness: 30, pitchDamping: 8,
  trim: 3, maxTouchdown: 55,
  takeoffHint: 'At 130 km/h hold Down arrow briefly to lift off',
};

export const FLEET = [TRAINER, AEROBATIC];
export const RHO = 1.225;
export const G = 9.81;

export const stallAlpha = (a: Aircraft, flaps: number) => (a.clMax[flaps] - a.cl0 - a.flapCl[flaps]) / a.clAlpha;
export const stallSpeed = (a: Aircraft, flaps: number) => Math.sqrt((2 * a.mass * G) / (RHO * a.wingArea * a.clMax[flaps]));

export function liftCoefficient(a: Aircraft, alpha: number, flaps: number): number {
  const base = a.cl0 + a.flapCl[flaps], max = a.clMax[flaps], stall = stallAlpha(a, flaps);
  if (alpha > stall) return Math.max(max - (alpha - stall) * 4, Math.sin(2 * alpha));
  const cl = base + a.clAlpha * alpha;
  return cl < a.clMin ? Math.min(a.clMin - (cl - a.clMin) * 0.8, Math.sin(2 * alpha)) : cl;
}

export function dragCoefficient(a: Aircraft, alpha: number, flaps: number): number {
  const cl = liftCoefficient(a, alpha, flaps), stall = stallAlpha(a, flaps);
  const induced = (cl * cl) / (Math.PI * a.aspectRatio * a.oswald);
  const separated = alpha > stall ? 1.2 * Math.sin(alpha - stall) : 0;
  return a.cd0 + a.flapCd[flaps] + induced + separated;
}
