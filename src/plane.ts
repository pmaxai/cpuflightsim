import type { State } from './flight';
import type { Face, Vec3 } from './world';

type Body = [number, number, number]; // metres right, up, forward of the centre
interface Part { c: string; p: Body[] }

const mirror = (c: string, p: Body[]): Part[] => [{ c, p }, { c, p: p.map(([r, u, f]) => [-r, u, f] as Body) }];

// A small high-wing single-engine aircraft. Long surfaces are split so that depth sorting works.
const TRAINER: Part[] = [
  ...mirror('#d9dee3', [[0.6, 0.5, 1.6], [0.6, -0.6, 1.6], [0.6, -0.6, -0.8], [0.6, 0.6, -0.8]]), // cabin sides
  ...mirror('#d9dee3', [[0.6, 0.6, -0.8], [0.6, -0.6, -0.8], [0.12, -0.1, -4.6], [0.12, 0.35, -4.6]]), // tail cone sides
  ...mirror('#c0392b', [[0.6, 0.5, 1.6], [0.6, -0.6, 1.6], [0.25, -0.4, 2.8], [0.25, 0.15, 2.8]]), // nose
  { c: '#eef1f4', p: [[-0.6, 0.6, -0.8], [0.6, 0.6, -0.8], [0.12, 0.35, -4.6], [-0.12, 0.35, -4.6]] },
  { c: '#33475b', p: [[-0.6, 0.6, -0.8], [0.6, 0.6, -0.8], [0.6, 0.9, 0.1], [-0.6, 0.9, 0.1]] }, // rear window
  { c: '#e8ecef', p: [[-0.6, 0.9, 0.1], [0.6, 0.9, 0.1], [0.6, 0.9, 1.2], [-0.6, 0.9, 1.2]] },
  { c: '#c0392b', p: [[-0.25, 0.15, 2.8], [0.25, 0.15, 2.8], [0.25, -0.4, 2.8], [-0.25, -0.4, 2.8]] },
  ...mirror('#f4f6f8', [[0, 0.95, 1.3], [3, 1, 1.3], [3, 1, -0.3], [0, 0.95, -0.3]]), // inner wing
  ...mirror('#f4f6f8', [[3, 1, 1.3], [5.5, 1.1, 1], [5.5, 1.1, -0.1], [3, 1, -0.3]]), // outer wing
  ...mirror('#c0392b', [[4.8, 1.08, 1.1], [5.5, 1.1, 1], [5.5, 1.1, -0.1], [4.8, 1.08, -0.15]]), // tips
  ...mirror('#e8ecef', [[0, 0.25, -3.7], [1.8, 0.25, -4.1], [1.8, 0.25, -4.8], [0, 0.25, -4.7]]), // tailplane
  { c: '#c0392b', p: [[0, 0.3, -3.4], [0, 1.9, -4.5], [0, 1.9, -5], [0, 0.3, -4.7]] }, // fin
  ...mirror('#555c63', [[0.5, -0.5, 0.6], [1.2, -1.5, 0.5], [1.2, -1.5, 0.2], [0.5, -0.5, 0.2]]), // gear legs
  ...mirror('#1c1c1c', [[1.2, -1.3, 0.65], [1.2, -2, 0.65], [1.2, -2, 0.05], [1.2, -1.3, 0.05]]), // wheels
  { c: '#1c1c1c', p: [[0, -1.3, 2.35], [0, -2, 2.35], [0, -2, 1.85], [0, -1.3, 1.85]] }, // nose wheel
];

// The aerobatic plane: same fuselage, short low wing, red and yellow.
const PAINT: Record<string, string> = { '#d9dee3': '#d62d20', '#eef1f4': '#e0a800', '#e8ecef': '#f2c200', '#f4f6f8': '#f2c200', '#c0392b': '#8f1d14' };
const AEROBATIC: Part[] = TRAINER
  .filter(part => part.c !== '#555c63') // gear legs are added after repainting
  .map(part => {
    const wing = part.p.every(([, u]) => u >= 0.95 && u <= 1.1);
    return {
      c: PAINT[part.c] ?? part.c,
      p: part.p.map(([r, u, f]): Body => (wing ? [r * 0.75, u - 1.35, f] : [r, u, f])),
    };
  })
  .concat(mirror('#555c63', [[0.5, -0.5, 0.6], [1.2, -1.5, 0.5], [1.2, -1.5, 0.2], [0.5, -0.5, 0.2]]));
const FIGHTER: Part[] = [
  ...mirror('#8a949e', [[0.7, 0.5, 3], [0.7, -0.6, 3], [0.7, -0.6, -1], [0.7, 0.5, -1]]),
  ...mirror('#8a949e', [[0.7, 0.5, -1], [0.7, -0.6, -1], [0.55, -0.4, -6], [0.55, 0.4, -6]]),
  ...mirror('#9aa4ae', [[0.7, 0.5, 3], [0.7, -0.6, 3], [0, 0, 8]]), // nose
  { c: '#a7b0b9', p: [[-0.7, 0.5, 3], [0.7, 0.5, 3], [0, 0, 8]] },
  { c: '#a7b0b9', p: [[-0.7, 0.5, -1], [0.7, 0.5, -1], [0.55, 0.4, -6], [-0.55, 0.4, -6]] },
  { c: '#a7b0b9', p: [[-0.7, 0.5, -1], [0.7, 0.5, -1], [0.7, 0.5, 1], [-0.7, 0.5, 1]] },
  ...mirror('#2b4a66', [[0.5, 0.5, 3.4], [0.2, 1.1, 2.6], [0.2, 1.1, 1.6], [0.5, 0.5, 1]]), // canopy
  { c: '#3d6488', p: [[-0.2, 1.1, 2.6], [0.2, 1.1, 2.6], [0.2, 1.1, 1.6], [-0.2, 1.1, 1.6]] },
  { c: '#30343a', p: [[-0.5, -0.4, -6], [0.5, -0.4, -6], [0.5, 0.4, -6], [-0.5, 0.4, -6]] }, // nozzle
  ...mirror('#77828d', [[0.7, 0.05, 2], [4.8, 0.05, -2.2], [4.8, 0.05, -3.4], [0.7, 0.05, -3]]), // wings
  ...mirror('#77828d', [[0.55, 0, -4.2], [2.8, 0, -6], [2.8, 0, -6.8], [0.55, 0, -5.8]]),
  { c: '#69737e', p: [[0, 0.5, -2.5], [0, 3.2, -5.6], [0, 3.2, -6.6], [0, 0.4, -6]] },
  ...mirror('#1c1c1c', [[1, -1.3, -1], [1, -2, -1], [1, -2, -1.7], [1, -1.3, -1.7]]),
  { c: '#1c1c1c', p: [[0, -0.8, 3.8], [0, -2, 3.8], [0, -2, 3.2], [0, -0.8, 3.2]] },
];

// Airliner: a six-sided tube for the fuselage, split along its length for depth and haze.
const ring = (f: number, radius: number, lift = 0): Body[] =>
  Array.from({ length: 6 }, (_, i): Body => [Math.cos((i * Math.PI) / 3) * radius, 0.3 + lift + Math.sin((i * Math.PI) / 3) * radius, f]);
const tube = (c: string, from: Body[], to: Body[]): Part[] =>
  from.map((p, i) => ({ c, p: [p, from[(i + 1) % 6], to[(i + 1) % 6], to[i]] }));
const AIRLINER: Part[] = [
  ...tube('#dfe4ea', ring(17, 0.3, -0.4), ring(13, 1.7)),
  ...tube('#f2f4f7', ring(13, 1.7), ring(2, 1.7)),
  ...tube('#f2f4f7', ring(2, 1.7), ring(-9, 1.7)),
  ...tube('#dfe4ea', ring(-9, 1.7), ring(-17, 0.25, 0.9)),
  { c: '#22384f', p: [[-0.9, 1.4, 14.2], [0.9, 1.4, 14.2], [0.6, 1.1, 15.4], [-0.6, 1.1, 15.4]] }, // windscreen
  ...mirror('#b9c0c8', [[1.5, -0.4, 4], [9, 0, -0.5], [9, 0, -3], [1.5, -0.4, -2.5]]), // wings, swept
  ...mirror('#b9c0c8', [[9, 0, -0.5], [17, 0.6, -5.2], [17, 0.6, -6.6], [9, 0, -3]]),
  ...mirror('#1f5fa8', [[17, 0.6, -5.2], [17.4, 2.4, -6.4], [17.4, 2.4, -7], [17, 0.6, -6.6]]), // winglets
  ...mirror('#b9c0c8', [[0.9, 0.7, -12.5], [7, 1.2, -16], [7, 1.2, -17.2], [0.9, 0.7, -15.5]]),
  { c: '#1f5fa8', p: [[0, 1.5, -10.5], [0, 7.5, -16], [0, 7.5, -18], [0, 1.2, -16.5]] }, // fin
  ...[-5.5, 5.5].flatMap(x => [ // engines
    { c: '#8d96a0', p: [[x - 0.9, -0.2, 3], [x + 0.9, -0.2, 3], [x + 0.8, -0.2, 0], [x - 0.8, -0.2, 0]] as Body[] },
    { c: '#1f5fa8', p: [[x - 0.9, -0.2, 3], [x - 0.9, -1.5, 3], [x - 0.8, -1.3, 0], [x - 0.8, -0.2, 0]] as Body[] },
    { c: '#1f5fa8', p: [[x + 0.9, -0.2, 3], [x + 0.9, -1.5, 3], [x + 0.8, -1.3, 0], [x + 0.8, -0.2, 0]] as Body[] },
    { c: '#30343a', p: [[x - 0.9, -0.2, 3], [x + 0.9, -0.2, 3], [x + 0.9, -1.5, 3], [x - 0.9, -1.5, 3]] as Body[] },
  ]),
  ...mirror('#1c1c1c', [[2.8, -1.1, -1], [2.8, -2, -1], [2.8, -2, -2], [2.8, -1.1, -2]]),
  { c: '#1c1c1c', p: [[0, -1.2, 12.5], [0, -2, 12.5], [0, -2, 11.7], [0, -1.2, 11.7]] },
];
const SHAPES = [TRAINER, AEROBATIC, FIGHTER, AIRLINER];

/** The aircraft's faces in world coordinates. */
export function planeFaces(s: State): Face[] {
  const world = ([r, u, f]: Body): Vec3 => [
    s.x + s.right[0] * r + s.up[0] * u + s.fwd[0] * f,
    s.y + s.right[1] * r + s.up[1] * u + s.fwd[1] * f,
    s.z + s.right[2] * r + s.up[2] * u + s.fwd[2] * f,
  ];
  return SHAPES[s.plane].map(part => ({ c: part.c, p: part.p.map(world) }));
}
