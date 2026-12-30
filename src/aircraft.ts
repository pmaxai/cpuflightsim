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
  refSpeed: number;          // m/s at which the controls are fully effective
  groundPitch: number;       // highest nose angle on the runway, degrees
  rotateRate: number;        // degrees per second on the runway
  startFlaps: number;
  chase: number;             // chase camera distance, m
  dial: number;              // top of the airspeed dial, km/h
  maxBank?: number;          // degrees
  long?: boolean;            // needs a long runway
  rotor?: boolean;           // a helicopter: src/heli.ts, not the wing figures
  /** Fly-by-wire: the stick asks for g, and letting go holds the flight path. */
  fbw?: { maxG: number; minG: number };
  /** The same as an optional helper for the propeller planes (H). */
  assist?: { maxG: number; minG: number; maxClimb: number }; // maxClimb: degrees held hands off
  afterburner?: number;      // thrust multiplier
  dragRise?: { from: number; over: number; amount: number; fade: number }; // wave drag, by Mach number
  airbrake?: number;         // extra drag coefficient with Space
  brakeGrip: number;         // wheel braking, share of the weight on the wheels
  liftDump?: number;         // share of lift spoiled by Space on the ground
  lapse: number;             // how fast thrust falls as the air thins
  ram?: number;              // extra thrust per Mach number above 0.6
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
  rollRate: 1.15, elevatorUp: 11, elevatorDown: 9, pitchStiffness: 9, pitchDamping: 3,
  trim: 7, maxTouchdown: 45,
  brakeGrip: 0.35, lapse: 1,
  refSpeed: 35, groundPitch: 12, rotateRate: 18, startFlaps: 0, dial: 480,
  takeoffHint: 'At 100 km/h hold Down arrow for a second to lift off',
  assist: { maxG: 3, minG: -1, maxClimb: 8 }, chase: 17,
};

/** Aerobatic monoplane in the class of the Extra 300: symmetric wing, lots of power. */
const AEROBATIC: Aircraft = {
  name: 'Aerobatic',
  mass: 820, wingArea: 10.7, aspectRatio: 6, oswald: 0.8,
  cd0: 0.022, cdIdle: 0.02, cl0: 0, clAlpha: 4.8,
  flapDegrees: [0], flapCl: [0], flapCd: [0],
  clMax: [1.5], clMin: -1.5,
  thrust: v => Math.min(3800, (0.8 * 224000) / Math.max(v, 1)),
  rollRate: 4, elevatorUp: 14, elevatorDown: 14, pitchStiffness: 30, pitchDamping: 8,
  trim: 6, maxTouchdown: 55,
  brakeGrip: 0.4, lapse: 1,
  refSpeed: 35, groundPitch: 12, rotateRate: 18, startFlaps: 0, chase: 16, dial: 480,
  takeoffHint: 'At 130 km/h hold Down arrow briefly to lift off',
  assist: { maxG: 8, minG: -5, maxClimb: 25 },
};

/** Single-engine fighter in the class of the F-16. */
const FIGHTER: Aircraft = {
  name: 'Jet fighter',
  mass: 12000, wingArea: 28, aspectRatio: 3.2, oswald: 0.8,
  cd0: 0.022, cdIdle: 0.01, cl0: 0.05, clAlpha: 3.8,
  flapDegrees: [0, 20], flapCl: [0, 0.35], flapCd: [0, 0.03],
  clMax: [1.55, 1.75], clMin: -1,
  thrust: () => 76000,
  rollRate: 4, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 14, pitchDamping: 7,
  trim: 0, maxTouchdown: 110,
  takeoffHint: 'At 300 km/h hold Down arrow to lift off. B lights the afterburner',
  refSpeed: 80, groundPitch: 14, rotateRate: 10, startFlaps: 1, chase: 26, dial: 3200, long: true,
  fbw: { maxG: 9, minG: -3 }, afterburner: 1.65, dragRise: { from: 0.9, over: 0.25, amount: 0.03, fade: 1.2 }, airbrake: 0.12,
  brakeGrip: 0.6, liftDump: 0.7, lapse: 0.7, ram: 0.45,
};

/** Twin-engine airliner in the class of the Boeing 737-700, partly loaded. */
const AIRLINER: Aircraft = {
  name: 'Airliner (small Boeing class)',
  mass: 60000, wingArea: 125, aspectRatio: 9.4, oswald: 0.8,
  cd0: 0.022, cdIdle: 0.008, cl0: 0.2, clAlpha: 5.2,
  flapDegrees: [0, 5, 15, 30], flapCl: [0, 0.35, 0.7, 1.2], flapCd: [0, 0.006, 0.02, 0.075],
  clMax: [1.45, 1.9, 2.2, 2.6], clMin: -0.8,
  thrust: v => 220000 * Math.max(0.4, 1 - v / 700),
  rollRate: 0.4, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 5, pitchDamping: 4,
  trim: 0, maxTouchdown: 95,
  takeoffHint: 'At 260 km/h hold Down arrow to lift off',
  refSpeed: 70, groundPitch: 11, rotateRate: 4, startFlaps: 1, chase: 62, dial: 1000, long: true,
  maxBank: 40, fbw: { maxG: 2.2, minG: 0 }, dragRise: { from: 0.68, over: 0.15, amount: 0.03, fade: 0 }, airbrake: 0.07,
  brakeGrip: 0.5, liftDump: 0.85, lapse: 0.75,
};

/** A self-launching glider: enormous span, hardly any drag, a small engine to get up. */
const GLIDER: Aircraft = {
  name: 'Motor glider',
  mass: 650, wingArea: 12.5, aspectRatio: 22, oswald: 0.85,
  cd0: 0.013, cdIdle: 0.001, cl0: 0.4, clAlpha: 5.5,
  flapDegrees: [0, 8], flapCl: [0, 0.2], flapCd: [0, 0.008],
  clMax: [1.4, 1.55], clMin: -0.8,
  thrust: v => Math.max(0, 1200 - 0.1 * v * v),
  rollRate: 0.9, elevatorUp: 9, elevatorDown: 8, pitchStiffness: 9, pitchDamping: 3.5,
  trim: 5, maxTouchdown: 40,
  takeoffHint: 'At 90 km/h hold Down arrow briefly. Once high up, stop the engine with S and glide',
  refSpeed: 30, groundPitch: 10, rotateRate: 14, startFlaps: 0, chase: 22, dial: 300,
  assist: { maxG: 3, minG: -1, maxClimb: 8 }, airbrake: 0.05, brakeGrip: 0.3, lapse: 1,
};

/** Twin turboprop regional airliner in the class of the Dash 8. */
const TURBOPROP: Aircraft = {
  name: 'Turboprop (Dash 8 class)',
  mass: 22000, wingArea: 63, aspectRatio: 12, oswald: 0.8,
  cd0: 0.025, cdIdle: 0.02, cl0: 0.3, clAlpha: 5.5,
  flapDegrees: [0, 5, 15, 35], flapCl: [0, 0.3, 0.6, 1.1], flapCd: [0, 0.006, 0.02, 0.09],
  clMax: [1.6, 2, 2.3, 2.8], clMin: -0.8,
  thrust: v => Math.min(80000, (0.8 * 6400000) / Math.max(v, 1)),
  rollRate: 0.8, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 6, pitchDamping: 4,
  trim: 0, maxTouchdown: 75, long: true,
  takeoffHint: 'At 210 km/h hold Down arrow to lift off',
  refSpeed: 55, groundPitch: 8, rotateRate: 5, startFlaps: 1, chase: 48, dial: 800,
  maxBank: 40, fbw: { maxG: 2.2, minG: 0 }, dragRise: { from: 0.6, over: 0.15, amount: 0.03, fade: 0 }, airbrake: 0.06,
  brakeGrip: 0.5, liftDump: 0.8, lapse: 0.8,
};

/** Business jet in the class of the Citation or Learjet. */
const BIZJET: Aircraft = {
  name: 'Business jet',
  mass: 9000, wingArea: 29, aspectRatio: 9, oswald: 0.8,
  cd0: 0.021, cdIdle: 0.008, cl0: 0.2, clAlpha: 5.2,
  flapDegrees: [0, 10, 20, 40], flapCl: [0, 0.3, 0.55, 0.9], flapCd: [0, 0.008, 0.02, 0.08],
  clMax: [1.5, 1.8, 2, 2.3], clMin: -0.8,
  thrust: v => 46000 * Math.max(0.5, 1 - v / 900),
  rollRate: 1.2, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 8, pitchDamping: 5,
  trim: 0, maxTouchdown: 90, long: true,
  takeoffHint: 'At 230 km/h hold Down arrow to lift off',
  refSpeed: 65, groundPitch: 11, rotateRate: 6, startFlaps: 1, chase: 36, dial: 1100,
  fbw: { maxG: 3, minG: -1 }, dragRise: { from: 0.78, over: 0.15, amount: 0.03, fade: 0 }, airbrake: 0.08,
  brakeGrip: 0.5, liftDump: 0.8, lapse: 0.7,
};

/** Delta-winged interceptor in the class of the Eurofighter. */
const INTERCEPTOR: Aircraft = {
  name: 'Interceptor (delta wing)',
  mass: 15000, wingArea: 51, aspectRatio: 2.3, oswald: 0.8,
  cd0: 0.02, cdIdle: 0.01, cl0: 0.03, clAlpha: 3.3,
  flapDegrees: [0, 15], flapCl: [0, 0.25], flapCd: [0, 0.025],
  clMax: [1.6, 1.75], clMin: -1,
  thrust: () => 118000,
  rollRate: 4.5, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 14, pitchDamping: 7,
  trim: 0, maxTouchdown: 110, long: true,
  takeoffHint: 'At 290 km/h hold Down arrow to lift off. B lights the afterburner',
  refSpeed: 75, groundPitch: 13, rotateRate: 10, startFlaps: 1, chase: 28, dial: 3200,
  fbw: { maxG: 9, minG: -3 }, afterburner: 1.5, dragRise: { from: 0.9, over: 0.25, amount: 0.026, fade: 1.2 }, airbrake: 0.1,
  brakeGrip: 0.6, liftDump: 0.7, lapse: 0.7, ram: 0.4,
};

/** Four-engined military transport in the class of the C-130 Hercules. */
const TRANSPORT: Aircraft = {
  name: 'Transport (Hercules class)',
  mass: 55000, wingArea: 162, aspectRatio: 10, oswald: 0.8,
  cd0: 0.03, cdIdle: 0.015, cl0: 0.35, clAlpha: 5.3,
  flapDegrees: [0, 10, 20, 35], flapCl: [0, 0.4, 0.8, 1.3], flapCd: [0, 0.008, 0.025, 0.09],
  clMax: [1.7, 2.1, 2.5, 3], clMin: -0.8,
  thrust: v => Math.min(230000, (0.78 * 13000000) / Math.max(v, 1)),
  rollRate: 0.35, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 4.5, pitchDamping: 4,
  trim: 0, maxTouchdown: 80, long: true,
  takeoffHint: 'At 200 km/h hold Down arrow to lift off',
  refSpeed: 65, groundPitch: 9, rotateRate: 4, startFlaps: 2, chase: 70, dial: 800,
  maxBank: 40, fbw: { maxG: 2.2, minG: 0 }, dragRise: { from: 0.55, over: 0.15, amount: 0.03, fade: 0 }, airbrake: 0.07,
  brakeGrip: 0.5, liftDump: 0.8, lapse: 0.8,
};

/** Light twin rescue helicopter in the class of the H135. The wing figures are not used. */
const HELICOPTER: Aircraft = {
  name: 'Rescue helicopter',
  mass: 2800, wingArea: 16, aspectRatio: 6, oswald: 0.8,
  cd0: 0.1, cdIdle: 0, cl0: 0.5, clAlpha: 5,
  flapDegrees: [0], flapCl: [0], flapCd: [0],
  clMax: [1.5], clMin: -1,
  thrust: () => 0,
  rollRate: 1, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 1, pitchDamping: 1,
  trim: 0, maxTouchdown: 7,
  takeoffHint: 'Hold W to lift off. Up arrow: faster, Down: slow to a hover, A and D: step sideways',
  refSpeed: 25, groundPitch: 0, rotateRate: 0, startFlaps: 0, chase: 24, dial: 300,
  brakeGrip: 1, lapse: 1, rotor: true,
};

/** Supersonic airliner: Concorde. A slender delta with no flaps, so it comes in nose high and fast. */
const CONCORDE: Aircraft = {
  name: 'Concorde',
  mass: 130000, wingArea: 358, aspectRatio: 1.83, oswald: 0.8,
  cd0: 0.0095, cdIdle: 0.008, cl0: 0.02, clAlpha: 3,
  flapDegrees: [0], flapCl: [0], flapCd: [0],
  clMax: [1.4], clMin: -0.8,   // the vortex over a slender wing keeps it flying at steep angles
  thrust: () => 568000,
  rollRate: 0.6, elevatorUp: 0, elevatorDown: 0, pitchStiffness: 5, pitchDamping: 4,
  trim: 0, maxTouchdown: 120, long: true,
  takeoffHint: 'At 340 km/h hold Down arrow to lift off. B lights the afterburners',
  refSpeed: 85, groundPitch: 13, rotateRate: 4, startFlaps: 0, chase: 80, dial: 2600,
  maxBank: 45, fbw: { maxG: 2.5, minG: 0 }, afterburner: 1.19, dragRise: { from: 0.9, over: 0.25, amount: 0.012, fade: 1.2 }, airbrake: 0.06,
  brakeGrip: 0.5, liftDump: 0.6, lapse: 0.7, ram: 0.5,
};

// in the order of the models in src/plane.ts; new ones go at the end, as the choice is remembered by number
export const FLEET = [TRAINER, AEROBATIC, FIGHTER, AIRLINER, GLIDER, TURBOPROP, BIZJET, INTERCEPTOR, TRANSPORT, HELICOPTER, CONCORDE];
export const RHO = 1.225;
export const G = 9.81;

/** The standard atmosphere, closely enough. */
export const airDensity = (height: number) => RHO * Math.exp(-Math.max(0, height) / 9300);
export const speedOfSound = (height: number) => Math.max(295, 340 - 0.0041 * Math.max(0, height));

/** Full-throttle thrust in N at airspeed v and height. */
export function engineThrust(a: Aircraft, v: number, height: number): number {
  const mach = v / speedOfSound(height);
  // air rammed into the intake helps a fighter engine up to about Mach 2.6
  const ram = a.ram ? (1 + a.ram * Math.max(0, Math.min(mach, 2.5) - 0.6)) * Math.max(0, Math.min(1, (2.9 - mach) / 0.4)) : 1;
  return a.thrust(v) * (airDensity(height) / RHO) ** a.lapse * ram;
}
/** What the afterburner multiplies the thrust by: more high up, so that the fast jets get to their speed there
 *  in about a minute of level flight. Low down it is as the aircraft says. */
export function reheat(a: Aircraft, height: number): number {
  return a.afterburner ? a.afterburner * (1 + 0.6 * Math.max(0, Math.min(1, (height - 3000) / 7000))) : 1;
}

export function waveDrag(a: Aircraft, mach: number): number {
  const r = a.dragRise;
  if (!r || mach <= r.from) return 0;
  const peak = r.from + r.over;
  const rise = r.amount * Math.min(r.fade ? 1 : 2, (mach - r.from) / r.over);
  return mach > peak ? rise * (peak / mach) ** r.fade : rise;
}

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
