/** Time of day, weather and season: everything that changes how the same world looks. */
export type RGB = [number, number, number];
export interface Sky {
  top: RGB; haze: RGB;
  tint: RGB;          // the colour of the light: multiplies everything that does not shine by itself
  sun: number;        // direct sunlight and the light from the sky, as parts of a fine day's
  ambient: number;
  cloud: number;      // lower: more of the sky is covered
  cloudRgb: RGB;
  visibility: number; // metres; how far one can see at most
  night: boolean;
  season: number;     // index into SEASONS
  orb: Orb | null;    // the sun or the moon, if the sky is open enough to show it
  warmth: number;     // for thermals, 0..1
}

/** A disc in the sky: direction, colour, size of the disc and of its glow (radians), strength of the glow. */
export interface Orb { dir: [number, number, number]; rgb: RGB; size: number; glow: number; strength: number }
// south-west as the light falls (see SUN in look.ts); in the evening just above the horizon
const ORBS: Orb[] = [
  { dir: [-0.64, 0.57, -0.52], rgb: [255, 250, 224], size: 0.01, glow: 0.14, strength: 0.75 },
  { dir: [-0.775, 0.075, -0.63], rgb: [255, 196, 110], size: 0.016, glow: 0.32, strength: 0.85 },
  { dir: [0.55, 0.28, 0.79], rgb: [226, 232, 244], size: 0.011, glow: 0.05, strength: 0.35 },
];

export const TIMES = ['day', 'evening', 'night'] as const;
export const WEATHERS = ['fine', 'clear', 'overcast', 'haze', 'rain', 'snowfall'] as const;
export const SEASONS = ['summer', 'autumn', 'winter'] as const;

const LIGHT: { top: RGB; haze: RGB; tint: RGB; cloud: RGB }[] = [
  { top: [96, 156, 224], haze: [186, 214, 236], tint: [1, 1, 1], cloud: [248, 249, 250] },
  { top: [62, 92, 156], haze: [236, 172, 132], tint: [1.04, 0.8, 0.64], cloud: [255, 186, 150] },
  { top: [4, 7, 20], haze: [22, 30, 52], tint: [0.2, 0.24, 0.36], cloud: [40, 46, 66] },
];
// sun, ambient, cloud cover, visibility, how grey the sky turns, brightness
const AIR: [number, number, number, number, number, number][] = [
  [1, 1, 0.52, 1e9, 0, 1],
  [1.05, 1, 0.66, 1e9, 0, 1],
  [0.2, 1.15, 0.18, 30000, 0.85, 0.9],
  [0.6, 1.1, 0.6, 6000, 0.55, 1],
  [0.1, 1.0, 0.1, 7000, 0.95, 0.68],
  [0.2, 1.2, 0.1, 3500, 0.95, 0.9],
];

export interface Conditions { time: number; weather: number; season: number }

export function makeSky({ time, weather, season }: Conditions): Sky {
  const light = LIGHT[time], [sun, ambient, cloud, visibility, grey, bright] = AIR[weather];
  // towards an even grey of the same brightness
  const dull = (c: RGB, k = bright): RGB => {
    const mean = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
    return c.map(v => (v + (mean - v) * grey) * k) as RGB;
  };
  return {
    top: dull(light.top, bright * (grey > 0.8 ? 0.95 : 1)), haze: dull(light.haze), cloudRgb: dull(light.cloud, bright * (1 - grey * 0.2)),
    tint: light.tint.map(v => v * bright) as RGB, sun: time === 2 ? sun * 0.5 : sun, ambient, cloud, visibility, night: time === 2,
    season: weather === 5 ? 2 : season, // it does not snow onto summer meadows
    orb: cloud > 0.4 ? { ...ORBS[time], strength: ORBS[time].strength * (weather === 3 ? 0.6 : 1) } : null,
    warmth: [1, 0.35, 0][time] * [1, 1, 0.25, 0.4, 0, 0][weather] * [1, 0.7, weather === 5 ? 0 : 0.3][season],
  };
}
export const FINE = makeSky({ time: 0, weather: 0, season: 0 });

/** Rain or snow in front of the windscreen, streaming out from where one is flying to. */
export function drawFall(g: CanvasRenderingContext2D, W: number, H: number, time: number, speed: number, weather: number): void {
  if (weather < 4) return;
  const snow = weather === 5, rush = Math.min(3, speed / 60);
  g.strokeStyle = snow ? 'rgba(245,248,255,.75)' : 'rgba(190,205,225,.4)';
  g.lineWidth = snow ? 2.5 : 1;
  g.lineCap = 'round';
  g.beginPath();
  for (let n = 0; n < 220; n++) {
    // direction and timing must not be related, or the drops line up in spirals
    const scatter = (k: number) => { const v = Math.sin(n * k) * 43758.5453; return v - Math.floor(v); };
    const a = scatter(12.9898) * Math.PI * 2, phase = (time * (snow ? 0.25 + rush * 0.35 : 0.9 + rush * 0.6) + scatter(78.233)) % 1;
    const r = phase * phase * W * 0.75 + 20;
    const x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r + phase * H * (snow ? 0.12 : 0.5) / (1 + rush);
    const length = snow ? 0.5 + phase * rush * 6 : 4 + phase * 24;
    const fall = (snow ? 0.1 : 1) / (1 + rush);
    const dx = Math.cos(a) * rush, dy = Math.sin(a) * rush + fall * 2, l = Math.hypot(dx, dy) || 1;
    g.moveTo(x, y);
    g.lineTo(x + (dx / l) * length, y + (dy / l) * length);
  }
  g.stroke();
}
