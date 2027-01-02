/*
 * Set tasks: landings to be flown to a mark, and courses of rings against the clock.
 * Most are in Austria, one is over Rome.
 */
import { FLEET } from './aircraft';
import { place, runwayHeight } from './airports';
import { createState, setAttitude, type State } from './flight';
import { convergence, project } from './geo';
import { aimPoint, approachSpeed, rate, type Rating } from './landing';
import type { Conditions } from './weather';
import type { Face, Ring, Vec3, World } from './world';

const spot = project;

export interface Mission extends Conditions {
  id: string; name: string; about: string;
  plane: number; wind: number;
  at: string;                                  // airport it starts at, or lands at
  final?: number;                              // start this far out on the approach, m
  air?: [number, number, number, number];      // or: latitude, longitude, altitude, heading
  rings?: [number, number, number][];          // latitude, longitude, altitude; flown in this order
  land?: boolean;                              // done only once landed at `at`
  free?: boolean;                              // no end: aerobatics, scored by src/aerobatics.ts
  from?: [number, number];                     // for a take-off from `at`: its threshold, to face the first ring
  hints?: string[];                            // what to do, before take-off and then after each ring
  pads?: [number, number][];                   // helicopter: latitude, longitude, to be landed on in this order
  onward?: string;                             // what is said after the first of them
}

const day = { time: 0, weather: 0, season: 0, wind: 0 };
const [TRAINER, AEROBATIC, FIGHTER, AIRLINER, GLIDER, TURBOPROP, BIZJET, INTERCEPTOR, , HELI] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const arena = { ...day, at: 'LOXZ', air: [47.212, 14.735, 1350, 66] as [number, number, number, number], free: true };
const aerobatics = 'Start above the ring. Roll, loop, fly low: every figure scores. Leave the ring to count the run; a crash loses it.';

export const MISSIONS: Mission[] = [
  { ...arena, id: 'aero-interceptor', name: 'Aerobatics: interceptor at the Ring', about: aerobatics, plane: INTERCEPTOR },
  { ...arena, id: 'aero-fighter', name: 'Aerobatics: jet fighter at the Ring', about: aerobatics, plane: FIGHTER },
  { ...day, id: 'school', name: 'Flight school: once round', about: 'Take off, fly round the airfield through the rings and land again. Each step is explained.', plane: TRAINER, at: 'LOAV',
    from: [47.9672, 16.2563], land: true, rings: [[47.9524, 16.2827, 362], [47.9546, 16.3079, 492], [47.9783, 16.2781, 532], [47.9924, 16.2383, 482], [47.9788, 16.2355, 355]],
    hints: [
      'Hold W for full power. At 100 km/h hold the Down arrow for a second, then let go.',
      'You are flying. Let go of the arrows: the plane holds its climb. Steer with Left and Right.',
      'Turn left to the next ring. Down climbs, Up descends; let go to hold.',
      'Now back past the airfield. Nothing to do but keep the nose on the ring.',
      'Time to slow down: hold S until the throttle is about 35%, and press F twice for flaps.',
      'Follow the green hoops down. Just above the runway hold Down gently. Space brakes.',
    ] },
  { ...day, id: 'first', name: 'Landing: first steps', about: 'A fine day, the runway ahead. Put the trainer down at Vöslau.', plane: TRAINER, at: 'LOAV', final: 2500, land: true },
  { ...day, id: 'vienna', name: 'Sightseeing: Vienna', about: 'Schönbrunn, the cathedral, the Danube tower and the Kahlenberg, against the clock.', plane: TRAINER, at: 'LOAV',
    air: [48.11, 16.29, 650, 5], rings: [[48.150, 16.305, 600], [48.185, 16.312, 520], [48.2085, 16.373, 520], [48.240, 16.41, 520], [48.272, 16.345, 720]] },
  { ...day, id: 'ring', name: 'Red Bull Ring from above', about: 'One lap of the circuit through the rings, in the aerobatic plane.', plane: AEROBATIC, at: 'LOXZ',
    air: [47.213, 14.735, 830, 70], rings: [[47.2200, 14.7651, 770], [47.2225, 14.7580, 790], [47.2263, 14.7545, 820], [47.2259, 14.7620, 820], [47.2243, 14.7600, 800], [47.2229, 14.7640, 780], [47.2208, 14.7702, 760]] },
  { ...day, id: 'crosswind', name: 'Landing: crosswind at Vienna', about: 'Grey sky and a stiff wind across the runway.', plane: TURBOPROP, at: 'LOWW', final: 4000, land: true, weather: 2, wind: 2 },
  { ...day, id: 'snow', name: 'Landing: snow at Hohenems', about: 'A short strip in falling snow. Come in slowly.', plane: TRAINER, at: 'LOIH', final: 2500, land: true, weather: 5, season: 2 },
  { ...day, id: 'innsbruck', name: 'Landing: evening in Innsbruck', about: 'The airliner down the Inn valley, mountains on both sides.', plane: AIRLINER, at: 'LOWI', final: 6000, land: true, time: 1 },
  { ...day, id: 'night', name: 'Landing: night into Graz', about: 'Follow the lights and the hoops.', plane: BIZJET, at: 'LOWG', final: 6000, land: true, time: 2 },
  { ...day, id: 'deadstick', name: 'Glider: home to Zeltweg', about: 'No engine. Turn back, keep the speed near 110 km/h and land at Zeltweg.', plane: GLIDER, at: 'LOXZ',
    air: [47.24, 14.86, 1800, 90], land: true },
  { ...day, id: 'shuttle', name: 'Race weekend: shuttle to the Ring', about: 'Fly the helicopter from Zeltweg to the Red Bull Ring, set down behind the pits, and fly back.', plane: HELI, at: 'LOXZ',
    pads: [[47.22103, 14.76471], [47.20275, 14.7443]], onward: 'Your driver is on board. Back to Zeltweg' },
  { ...day, id: 'ring-tv', name: 'Race weekend: the TV helicopter', about: 'Fly the whole lap low over the cars, as the camera helicopter does.', plane: HELI, at: 'LOXZ',
    air: [47.213, 14.735, 830, 70], rings: [[47.2200, 14.7651, 745], [47.2225, 14.7580, 765], [47.2263, 14.7545, 795], [47.2259, 14.7620, 795], [47.2243, 14.7600, 775], [47.2229, 14.7640, 755], [47.2208, 14.7702, 735]] },
  { ...day, id: 'ring-medic', name: 'Race weekend: medical flight', about: 'A marshal is hurt. Pick him up behind the pits and take him to hospital in Judenburg.', plane: HELI, at: 'LOXZ',
    pads: [[47.2209, 14.76471], [47.1716, 14.6616]], onward: 'He is on board. To the hospital in Judenburg' },
  { ...day, id: 'thermals', name: 'Glider: climb on warm air', about: 'The rings are higher than you are. Circle under the small clouds where the beeps quicken, then fly on.', plane: GLIDER, at: 'LOXZ',
    air: [47.215, 14.80, 1350, 270], rings: [[47.222, 14.76, 1650], [47.24, 14.70, 1750]] },
  { ...day, id: 'glockner', name: 'Over the Grossglockner', about: 'From Zell am See up the valley to the highest mountain of Austria.', plane: TURBOPROP, at: 'LOWZ',
    air: [47.33, 12.79, 2100, 195], season: 1, rings: [[47.27, 12.765, 2300], [47.20, 12.735, 3000], [47.12, 12.715, 3800], [47.0742, 12.6947, 4050]] },
  { ...day, id: 'danube', name: 'Low along the Danube', about: 'The Wachau from Melk to Krems, fast and low.', plane: FIGHTER, at: 'LOAV',
    air: [48.205, 15.27, 600, 45], time: 1, season: 1, rings: [[48.235, 15.345, 420], [48.310, 15.405, 420], [48.366, 15.420, 420], [48.398, 15.465, 420], [48.392, 15.530, 420], [48.405, 15.600, 420]] },
  { ...day, id: 'rescue-zell', name: 'Rescue: above Kaprun', about: 'A climber is waiting high on the mountain. Set down by the marker, then take him to hospital in Zell am See.', plane: HELI, at: 'LOWZ',
    pads: [[47.20458, 12.69322], [47.32012, 12.79554]] },
  { ...day, id: 'rescue-innsbruck', name: 'Rescue: Patscherkofel', about: 'Fetch a skier from the summit of the Patscherkofel and fly him to the clinic in Innsbruck.', plane: HELI, at: 'LOWI',
    pads: [[47.20839, 11.46073], [47.26, 11.385]], season: 2 },
  { ...day, id: 'rescue-rax', name: 'Rescue: night on the Rax', about: 'A hiker is lost on the plateau of the Rax. Bring her down to Wiener Neustadt. It is dark.', plane: HELI, at: 'LOAV',
    air: [47.74, 15.83, 1800, 230], pads: [[47.71764, 15.774], [47.8135, 16.235]], time: 2 },
  { ...day, id: 'rome', name: 'Sightseeing: Rome', about: 'St Peter\'s, the Tiber, the Vittoriano and the Colosseum, against the clock.', plane: TRAINER, at: 'LIRU',
    air: [41.938, 12.470, 450, 195], rings: [[41.912, 12.459, 350], [41.9022, 12.4600, 300], [41.897, 12.472, 280], [41.8935, 12.4845, 260], [41.8885, 12.4945, 250]] },
  { ...day, id: 'barcelona', name: 'Sightseeing: Barcelona', about: 'The beach, the Sagrada Familia, the old town and Montjuic, against the clock.', plane: TRAINER, at: 'LEBL',
    air: [41.352, 2.215, 400, 335], rings: [[41.374, 2.197, 250], [41.398, 2.192, 260], [41.4036, 2.1680, 280], [41.384, 2.170, 240], [41.366, 2.162, 320]] },
  { ...day, id: 'berlin', name: 'Sightseeing: Berlin', about: 'The television tower, the cathedral, the Brandenburg Gate and the victory column, against the clock.', plane: TRAINER, at: 'EDDB',
    air: [52.507, 13.47, 350, 280], rings: [[52.515, 13.43, 280], [52.5175, 13.402, 240], [52.516, 13.3777, 160], [52.5145, 13.3501, 170], [52.514, 13.30, 250]] },
];

export const RING_RADIUS = 45;
export const missionRings = (m: Mission): Ring[] => (m.rings ?? []).map(([lat, lon, y], n, all) => {
  const [x, z] = spot(lat, lon);
  // each ring faces the way one comes from
  const before = n ? spot(all[n - 1][0], all[n - 1][1]) : m.air ? spot(m.air[0], m.air[1]) : spot(...m.from!);
  return { x, y, z, heading: Math.atan2(x - before[0], z - before[1]) };
});

/** The aircraft as the mission begins: on the approach or in the air. */
export function missionState(world: World, m: Mission, assist: boolean): State {
  const home = world.airports.findIndex(a => a.code === m.at), craft = FLEET[m.plane];
  const s = createState(world, m.wind, m.plane, home);
  let heading: number, speed: number, path = 0;
  if (m.from) { // on the runway, ready to go
    s.msg = m.about;
    s.assist = true;
    return s;
  }
  if (m.pads && !m.air) { // a helicopter waits at the airfield, turned towards the job
    const [px, pz] = spot(...m.pads[0]);
    setAttitude(s, Math.atan2(px - s.x, pz - s.z), 0, 0);
    s.msg = m.about;
    s.assist = true;
    return s;
  }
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
    heading = (degrees * Math.PI) / 180 - convergence(s.x, s.z);
    speed = m.free ? 220 : m.plane === FIGHTER ? 150 : m.plane === TURBOPROP ? 110 : m.plane === GLIDER ? 38 : 55;
    s.thr = m.plane === GLIDER ? 0 : 0.6;
    s.flaps = 0;
  }
  setAttitude(s, heading, path + (craft.fbw ? 2 : 3) * Math.PI / 180, 0);
  s.vel = [Math.sin(heading) * Math.cos(path) * speed, Math.sin(path) * speed, Math.cos(heading) * Math.cos(path) * speed];
  s.airspeed = speed;
  if (craft.rotor) {
    s.heli = { forward: speed, side: 0, turn: 0 };
    s.vel = [Math.sin(heading) * speed, 0, Math.cos(heading) * speed];
  }
  s.airborne = true;
  s.flown = 100;
  s.gear = m.final ? 1 : 0;
  s.assist = assist || !!m.final;
  s.msg = m.about;
  return s;
}

export interface Run { mission: Mission; time: number; pad: number; done?: Done }

const PAD = 14; // metres from the middle that still count
export const missionPads = (m: Mission): [number, number][] => (m.pads ?? []).map(p => spot(...p));

/** The landing places still to go: a ring of paint with an H, and a column of light or smoke to find it by. */
export function padFaces(world: World, run: Run): Face[] {
  return missionPads(run.mission).flatMap(([x, z], n): Face[] => {
    if (n < run.pad) return [];
    const at = (dx: number, dz: number, up = 0.15): Vec3 => [x + dx, world.heightAt(x + dx, z + dz) + up, z + dz];
    const faces: Face[] = [], round = (r: number, k: number, up: number) => at(Math.cos((k / 16) * Math.PI * 2) * r, Math.sin((k / 16) * Math.PI * 2) * r, up);
    for (let k = 0; k < 16; k++) {
      faces.push({ c: '#63666a', bias: 0.004, p: [at(0, 0), round(PAD, k, 0.15), round(PAD, k + 1, 0.15)] });
      faces.push({ c: '#f2c200', bias: 0.006, p: [round(PAD - 2, k, 0.2), round(PAD, k, 0.2), round(PAD, k + 1, 0.2), round(PAD - 2, k + 1, 0.2)] });
    }
    for (const [x0, x1, z0, z1] of [[-5, -3, -6, 6], [3, 5, -6, 6], [-3, 3, -1, 1]])
      faces.push({ c: '#ffffff', bias: 0.008, p: [at(x0, z0, 0.25), at(x1, z0, 0.25), at(x1, z1, 0.25), at(x0, z1, 0.25)] });
    if (n === run.pad) // the one to go to: seen from far away
      for (const [dx, dz] of [[1.2, 0], [0, 1.2]])
        faces.push({ c: '#ff5a1f', unlit: true, glow: true, p: [at(-dx - PAD, -dz, 0), at(dx - PAD, dz, 0), at(dx * 2.5 - PAD, dz * 2.5, 70), at(-dx * 2.5 - PAD, -dz * 2.5, 70)] });
    return faces;
  });
}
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
  const m = run.mission;
  if (run.done || s.crashed || m.free) return;
  run.time += dt;
  if (m.pads) {
    const pads = missionPads(m), [x, z] = pads[run.pad];
    if (s.airborne || Math.hypot(s.x - x, s.z - z) > PAD) return;
    if (++run.pad < pads.length) {
      s.msg = run.mission.onward ?? 'On board. Now to the hospital';
      return;
    }
    // stars for time: an unhurried but direct flight earns three
    let length = 0, from = m.air ? spot(m.air[0], m.air[1]) : [world.airports.find(a => a.code === m.at)!.x, world.airports.find(a => a.code === m.at)!.z];
    for (const p of pads) { length += Math.hypot(p[0] - from[0], p[1] - from[1]); from = p; }
    const par = length / 50 + pads.length * 45;
    const stars = run.time < par ? 3 : run.time < par * 1.4 ? 2 : 1;
    const best = bestText(m);
    keep(m.id, { stars, time: run.time });
    run.done = { stars, text: `Patient delivered in ${clock(run.time)}`, best };
    return;
  }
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

/** Which step of the flight school one is at: on the ground, then in the air after each ring. */
export function hintNumber(s: State): number {
  const passed = s.passed.filter(Boolean).length;
  // the first two steps come before the first ring; rolling out after the last one keeps the last step
  return !s.airborne && !passed ? 0 : Math.min(passed + 1, 5);
}

/** The clock, the next ring and, at the end, the result. */
export function drawMission(g: CanvasRenderingContext2D, W: number, H: number, run: Run, s: State, rings: Ring[]): void {
  g.textAlign = 'center';
  g.font = 'bold 18px monospace';
  if (run.mission.free) return; // the arena shows its own
  if (!run.done) {
    g.fillStyle = '#ffe070';
    const pads = missionPads(run.mission), n = pads.length ? run.pad : s.passed.indexOf(false);
    const next = pads.length ? { x: pads[n][0], z: pads[n][1], y: s.y } : rings[n];
    let line = `${run.mission.name}  ${clock(run.time)}`;
    if (next) {
      const turn = Math.atan2(next.x - s.x, next.z - s.z) - s.yaw, off = Math.round((Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI);
      const up = Math.round((next.y - s.y) / 10) * 10;
      line += `   ${pads.length ? 'marker' : 'ring'} ${n + 1}/${pads.length || rings.length}: ${(Math.hypot(next.x - s.x, next.z - s.z) / 1000).toFixed(1)} km, ${Math.abs(off) < 5 ? 'ahead' : `${Math.abs(off)} deg ${off > 0 ? 'right' : 'left'}`}${Math.abs(up) > 30 ? `, ${Math.abs(up)} m ${up > 0 ? 'higher' : 'lower'}` : ''}`;
    }
    // on a dark strip, so that it reads against a bright sky
    const hint = run.mission.hints?.[hintNumber(s)], wide = Math.min(W - 20, Math.max(g.measureText(line).width, hint ? hint.length * 9.1 : 0) + 24);
    g.fillStyle = 'rgba(10,18,30,.55)';
    g.fillRect((W - wide) / 2, 92, wide, hint ? 54 : 28);
    g.fillStyle = '#ffe070';
    g.fillText(line, W / 2, 112);
    if (hint) {
      g.font = '15px monospace';
      g.fillStyle = '#fff';
      g.fillText(hint, W / 2, 137, W - 30);
    }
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

