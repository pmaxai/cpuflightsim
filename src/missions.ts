/*
 * Set tasks: landings to be flown to a mark, and courses of rings against the clock.
 * All of them are in Austria.
 */
import austria from '../places/austria.json';
import { FLEET } from './aircraft';
import { place, runwayHeight } from './airports';
import { createState, setAttitude, type State } from './flight';
import { aimPoint, approachSpeed, rate, type Rating } from './landing';
import type { Conditions } from './weather';
import type { Ring, World } from './world';

const [lat0, lon0] = austria.origin;
const spot = (lat: number, lon: number): [number, number] => [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 111200];

export interface Mission extends Conditions {
  id: string; name: string; about: string;
  plane: number; wind: number;
  at: string;                                  // airport it starts at, or lands at
  final?: number;                              // start this far out on the approach, m
  air?: [number, number, number, number];      // or: latitude, longitude, altitude, heading
  rings?: [number, number, number][];          // latitude, longitude, altitude; flown in this order
  land?: boolean;                              // done only once landed at `at`
}

const day = { time: 0, weather: 0, season: 0, wind: 0 };
const [TRAINER, AEROBATIC, FIGHTER, AIRLINER, GLIDER, TURBOPROP, BIZJET] = [0, 1, 2, 3, 4, 5, 6];

export const MISSIONS: Mission[] = [
  { ...day, id: 'first', name: 'Landing: first steps', about: 'A fine day, the runway ahead. Put the trainer down at Voslau.', plane: TRAINER, at: 'LOAV', final: 2500, land: true },
  { ...day, id: 'vienna', name: 'Sightseeing: Vienna', about: 'Schoenbrunn, the cathedral, the Danube tower and the Kahlenberg, against the clock.', plane: TRAINER, at: 'LOAV',
    air: [48.11, 16.29, 650, 5], rings: [[48.150, 16.305, 600], [48.185, 16.312, 520], [48.2085, 16.373, 520], [48.240, 16.41, 520], [48.272, 16.345, 720]] },
  { ...day, id: 'ring', name: 'Red Bull Ring from above', about: 'One lap of the circuit through the rings, in the aerobatic plane.', plane: AEROBATIC, at: 'LOXZ',
    air: [47.213, 14.735, 830, 70], rings: [[47.2200, 14.7651, 770], [47.2225, 14.7580, 790], [47.2263, 14.7545, 820], [47.2259, 14.7620, 820], [47.2243, 14.7600, 800], [47.2229, 14.7640, 780], [47.2208, 14.7702, 760]] },
  { ...day, id: 'crosswind', name: 'Landing: crosswind at Vienna', about: 'Grey sky and a stiff wind across the runway.', plane: TURBOPROP, at: 'LOWW', final: 4000, land: true, weather: 2, wind: 2 },
  { ...day, id: 'snow', name: 'Landing: snow at Niederoblarn', about: 'A short strip in falling snow. Come in slowly.', plane: TRAINER, at: 'LOIH', final: 2500, land: true, weather: 5, season: 2 },
  { ...day, id: 'innsbruck', name: 'Landing: evening in Innsbruck', about: 'The airliner down the Inn valley, mountains on both sides.', plane: AIRLINER, at: 'LOWI', final: 6000, land: true, time: 1 },
  { ...day, id: 'night', name: 'Landing: night into Graz', about: 'Follow the lights and the hoops.', plane: BIZJET, at: 'LOWG', final: 6000, land: true, time: 2 },
  { ...day, id: 'deadstick', name: 'Glider: home to Zeltweg', about: 'No engine. Turn back, keep the speed near 110 km/h and land at Zeltweg.', plane: GLIDER, at: 'LOXZ',
    air: [47.24, 14.86, 1800, 90], land: true },
  { ...day, id: 'thermals', name: 'Glider: climb on warm air', about: 'The rings are higher than you are. Circle under the small clouds where the beeps quicken, then fly on.', plane: GLIDER, at: 'LOXZ',
    air: [47.215, 14.80, 1350, 270], rings: [[47.222, 14.76, 1650], [47.24, 14.70, 1750]] },
  { ...day, id: 'glockner', name: 'Over the Grossglockner', about: 'From Zell am See up the valley to the highest mountain of Austria.', plane: TURBOPROP, at: 'LOWZ',
    air: [47.33, 12.79, 2100, 195], season: 1, rings: [[47.27, 12.765, 2300], [47.20, 12.735, 3000], [47.12, 12.715, 3800], [47.0742, 12.6947, 4050]] },
  { ...day, id: 'danube', name: 'Low along the Danube', about: 'The Wachau from Melk to Krems, fast and low.', plane: FIGHTER, at: 'LOAV',
    air: [48.205, 15.27, 600, 45], time: 1, season: 1, rings: [[48.235, 15.345, 420], [48.310, 15.405, 420], [48.366, 15.420, 420], [48.398, 15.465, 420], [48.392, 15.530, 420], [48.405, 15.600, 420]] },
];

export const RING_RADIUS = 45;
export const missionRings = (m: Mission): Ring[] => (m.rings ?? []).map(([lat, lon, y], n, all) => {
  const [x, z] = spot(lat, lon);
  // each ring faces the way one comes from
  const before = n ? spot(all[n - 1][0], all[n - 1][1]) : spot(m.air![0], m.air![1]);
  return { x, y, z, heading: Math.atan2(x - before[0], z - before[1]) };
});

/** The aircraft as the mission begins: on the approach or in the air. */
export function missionState(world: World, m: Mission, assist: boolean): State {
  const home = world.airports.findIndex(a => a.code === m.at), craft = FLEET[m.plane];
  const s = createState(world, m.wind, m.plane, home);
  let heading: number, speed: number, path = 0;
  if (m.final) {
    const a = world.airports[home], along = aimPoint(a) - m.final, angle = (a.glide * Math.PI) / 180;
    [s.x, s.z] = place(a, along, 0);
    s.y = runwayHeight(a, aimPoint(a)) + m.final * Math.tan(angle) + 2;
    heading = a.heading;
    speed = approachSpeed(m.plane) * 1.15;
    path = -angle;
    s.flaps = Math.max(0, craft.flapDegrees.length - 2);
    s.thr = 0.35;
  } else {
    const [lat, lon, y, degrees] = m.air!;
    [s.x, s.z] = spot(lat, lon);
    s.y = y;
    heading = (degrees * Math.PI) / 180;
    speed = m.plane === FIGHTER ? 150 : m.plane === TURBOPROP ? 110 : m.plane === GLIDER ? 38 : 55;
    s.thr = m.plane === GLIDER ? 0 : 0.6;
    s.flaps = 0;
  }
  setAttitude(s, heading, path + (craft.fbw ? 2 : 3) * Math.PI / 180, 0);
  s.vel = [Math.sin(heading) * Math.cos(path) * speed, Math.sin(path) * speed, Math.cos(heading) * Math.cos(path) * speed];
  s.airspeed = speed;
  s.airborne = true;
  s.flown = 100;
  s.gear = m.final ? 1 : 0;
  s.assist = assist || !!m.final;
  s.msg = m.about;
  return s;
}

export interface Run { mission: Mission; time: number; done?: Done }
export interface Done { stars: number; text: string; rating?: Rating; best: string }

const STORE = 'cpuflightsim.missions';
type Best = Record<string, { stars: number; time?: number; score?: number }>;
function stored(): Best {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Best; } catch { return {}; }
}
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export function bestText(m: Mission): string {
  const b = stored()[m.id];
  if (!b) return 'Not flown yet';
  return `Best: ${'*'.repeat(b.stars) || 'no stars'}${b.time ? `  ${clock(b.time)}` : ''}${b.score !== undefined ? `  ${b.score} points` : ''}`;
}
function keep(id: string, now: { stars: number; time?: number; score?: number }): void {
  try {
    const all = stored(), before = all[id];
    const better = !before || (now.time !== undefined ? !before.time || now.time < before.time : (now.score ?? 0) > (before.score ?? 0));
    if (better) localStorage.setItem(STORE, JSON.stringify({ ...all, [id]: now }));
  } catch { /* private window */ }
}

/** Moves the clock on by one step and sees whether the task is finished. */
export function advance(run: Run, s: State, world: World, dt: number): void {
  if (run.done || s.crashed) return;
  const m = run.mission;
  run.time += dt;
  if (s.passed.some(p => !p)) return;
  if (!m.land) {
    // three stars for the pace of a brisk, clean run
    const rings = missionRings(m), from = spot(m.air![0], m.air![1]);
    let length = Math.hypot(rings[0].x - from[0], rings[0].z - from[1]);
    for (let n = 1; n < rings.length; n++) length += Math.hypot(rings[n].x - rings[n - 1].x, rings[n].z - rings[n - 1].z);
    // a glider must also find the height it needs, at about a metre a second
    const par = m.plane === GLIDER ? length / 33 + Math.max(0, rings[rings.length - 1].y - m.air![2])
      : length / (m.plane === FIGHTER ? 150 : m.plane === TURBOPROP ? 115 : m.plane === AEROBATIC ? 70 : 55);
    const stars = run.time < par * 1.1 ? 3 : run.time < par * 1.4 ? 2 : 1;
    const best = bestText(m);
    keep(m.id, { stars, time: run.time });
    run.done = { stars, text: `Course flown in ${clock(run.time)}`, best };
    return;
  }
  // a landing counts once the aircraft has come to taxiing speed
  if (s.airborne || !s.touch || Math.hypot(s.vel[0], s.vel[2]) > 8) return;
  const rating = rate(s.touch, s.plane, world.airports);
  if (!rating || rating.code !== m.at) return;
  const stars = rating.score >= 90 ? 3 : rating.score >= 75 ? 2 : rating.score >= 50 ? 1 : 0;
  const best = bestText(m);
  keep(m.id, { stars, score: rating.score });
  run.done = { stars, text: `Landed at ${rating.code}: ${rating.score} points`, rating, best };
}

/** The clock, the next ring and, at the end, the result. */
export function drawMission(g: CanvasRenderingContext2D, W: number, H: number, run: Run, s: State, rings: Ring[]): void {
  g.textAlign = 'center';
  g.font = 'bold 18px monospace';
  if (!run.done) {
    g.fillStyle = '#ffe070';
    const n = s.passed.indexOf(false), next = rings[n];
    let line = `${run.mission.name}  ${clock(run.time)}`;
    if (next) {
      const turn = Math.atan2(next.x - s.x, next.z - s.z) - s.yaw, off = Math.round((Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI);
      const up = Math.round((next.y - s.y) / 10) * 10;
      line += `   ring ${n + 1}/${rings.length}: ${(Math.hypot(next.x - s.x, next.z - s.z) / 1000).toFixed(1)} km, ${Math.abs(off) < 5 ? 'ahead' : `${Math.abs(off)} deg ${off > 0 ? 'right' : 'left'}`}${Math.abs(up) > 30 ? `, ${Math.abs(up)} m ${up > 0 ? 'higher' : 'lower'}` : ''}`;
    }
    g.fillText(line, W / 2, 112);
    return;
  }
  const w = 440, h = 118, x = (W - w) / 2, y = H - 260;
  g.fillStyle = 'rgba(10,18,30,.85)';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#7dff9b';
  g.fillText(run.done.text, W / 2, y + 30);
  for (let i = 0; i < 3; i++) star(g, W / 2 + (i - 1) * 46, y + 62, 18, i < run.done.stars);
  g.fillStyle = '#9bd';
  g.font = '13px monospace';
  g.fillText(`Before: ${run.done.best.replace('Best: ', '')}.  R flies it again, Esc chooses`, W / 2, y + h - 12);
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, full: boolean): void {
  g.beginPath();
  for (let n = 0; n < 10; n++) {
    const a = (n / 10) * Math.PI * 2 - Math.PI / 2, d = n % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fillStyle = full ? '#ffd23f' : '#3a4658';
  g.fill();
}

