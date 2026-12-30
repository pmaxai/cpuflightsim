/*
 * What can go wrong on the way, if asked for (an engine fails, the fuel runs low), and what the
 * tower says. Only in free flight: a set task decides its own conditions.
 */
import { local, type Airport } from './airports';
import { FLEET } from './aircraft';
import { windVector, WINDS, type State } from './flight';
import { approach } from './landing';
import type { World } from './world';
import { compass } from './geo';

export const TROUBLES = ['none', 'engine failure', 'limited fuel', 'engine failure and fuel'] as const;
export const TANK = 600;                 // seconds of full throttle
const ENGINES = [1, 1, 1, 2, 0, 2, 2, 2, 4, 1, 4]; // as FLEET; the glider has none to speak of

/** Loads the tank and picks the moment of the failure. `chance` is a number from 0 to 1. */
export function arm(s: State, troubles: number, chance: number): void {
  s.power = 1;
  s.failIn = troubles & 1 && ENGINES[s.plane] ? 45 + chance * 195 : undefined;
  s.fuel = troubles & 2 ? 1 : undefined;
}

const stopped = (s: State, world: World) => !s.airborne && Math.hypot(s.vel[0], s.vel[2]) < 1 && world.airports.some(a => {
  const p = local(a, s.x, s.z);
  return p.along > -200 && p.along < a.length + 200 && Math.abs(p.across) < 400;
});

/** The nearest airfield that will do for this aircraft. */
export function nearestAirfield(s: State, world: World, short: (n: number) => boolean): number {
  let best = 0, away = Infinity;
  for (const [n, a] of world.airports.entries()) {
    const d = Math.hypot(a.x - s.x, a.z - s.z);
    if (d < away && !(FLEET[s.plane].long && short(n))) { away = d; best = n; }
  }
  return best;
}

/** One step of time. Returns 'trouble' when an airfield is wanted now, so that it can be pointed to. */
export function stepTroubles(s: State, world: World, dt: number): 'trouble' | undefined {
  if (s.crashed || s.power === undefined) return;
  let wanted: 'trouble' | undefined;
  if (s.failIn !== undefined && s.airborne && s.y - Math.max(0, world.heightAt(s.x, s.z)) > 120 && (s.failIn -= dt) <= 0) {
    const engines = ENGINES[s.plane];
    s.failIn = undefined;
    s.power = (engines - 1) / engines;
    s.afterburner = false;
    s.msg = engines > 1 ? `One of ${engines} engines has failed! Land at the nearest airfield (it is now your destination)`
      : FLEET[s.plane].rotor ? 'Engine failure! Let it sink and hold W just before the ground. Level ground will do'
        : 'Engine failure! Keep your speed and glide to the nearest airfield (now your destination)';
    wanted = 'trouble';
  }
  if (s.fuel !== undefined) {
    const before = s.fuel;
    if (stopped(s, world)) {
      s.fuel = Math.min(1, s.fuel + dt / 10);
      if (before < 1 && s.fuel === 1) s.msg = 'Refuelled';
    } else if (s.airborne || s.thr > 0.2) s.fuel = Math.max(0, s.fuel - (Math.max(0.15, s.thr) * (s.afterburner ? 2.5 : 1) * dt) / TANK);
    if (before > 0.25 && s.fuel <= 0.25) { s.msg = 'Fuel is low: a quarter left. Nearest airfield is now your destination'; wanted = 'trouble'; }
    if (before > 0.1 && s.fuel <= 0.1) s.msg = 'Fuel very low! Land now';
    if (before > 0 && s.fuel === 0) { s.msg = FLEET[s.plane].rotor ? 'Out of fuel! Let it sink and hold W just before the ground' : 'Out of fuel! Glide to a runway'; wanted = 'trouble'; }
  }
  // the ground crew puts a failed engine right once the aircraft stands on an airfield
  if (s.power < 1 && s.failIn === undefined && s.fuel !== 0 && stopped(s, world)) {
    s.power = 1;
    s.msg = 'Engine repaired';
  }
  return wanted;
}

/** The share of the engines' work that is to be had now. */
export const powerOf = (s: State) => (s.fuel === 0 ? 0 : s.power ?? 1);

// ---------------------------------------------------------------- the radio
export interface Radio { said: Set<string>; text: string; until: number; time: number }
export const createRadio = (): Radio => ({ said: new Set(), text: '', until: 0, time: 0 });

const runwayName = (a: Airport) => String(Math.round(compass(a.heading, a.x, a.z) / 10) % 36 || 36).padStart(2, '0');
const windSaid = (s: State) => {
  const w = WINDS[s.wind], [x, , z] = windVector(s.wind);
  return Math.hypot(x, z) ? `wind ${w.from} degrees, ${Math.round(w.speed * 1.944)} knots` : 'wind calm';
};

/** Says what a tower would, each thing once. */
export function listen(radio: Radio, s: State, world: World, dt: number): void {
  if (!radio.time && s.airborne) radio.said.add('flown').add('away'); // a task that begins in the air
  radio.time += dt;
  if (s.crashed) { radio.text = ''; return; }
  const say = (key: string, text: string) => {
    if (radio.said.has(key)) return false;
    radio.said.add(key);
    radio.text = text;
    radio.until = radio.time + 9;
    return true;
  };
  const home = world.airports[s.home], clear = s.y - Math.max(0, world.heightAt(s.x, s.z));
  const at = (a: Airport) => { const p = local(a, s.x, s.z); return p.along > -100 && p.along < a.length + 100 && Math.abs(p.across) < 120; };
  if (!s.airborne && !radio.said.has('flown') && at(home) && radio.time > 1) say('start', `${home.name} Tower: runway ${runwayName(home)}, ${windSaid(s)}, cleared for take-off`);
  if (s.airborne && clear > 150) {
    radio.said.add('flown');
    say('away', `${home.name} Tower: airborne. Have a good flight`);
    if (s.power !== undefined && powerOf(s) < 1) say('mayday', 'Tower: we copy your emergency. The nearest runway is yours, fire crews are standing by');
    else if (s.fuel !== undefined && s.fuel <= 0.25) say('fuel', 'Tower: copy, low fuel. You are number one to land');
    for (const a of world.airports) {
      const end = !FLEET[s.plane].rotor && approach(s, a);
      if (end && s.vel[1] < 0 && radio.time > 30) say(`land ${a.code}`, `${a.name} Tower: runway ${runwayName(end)}, ${windSaid(s)}, cleared to land`);
    }
  }
  if (!s.airborne && radio.said.has('flown') && Math.hypot(s.vel[0], s.vel[2]) < 15) {
    const a = world.airports.find(at);
    if (a) say(`welcome ${a.code}`, `${a.name} Tower: welcome to ${a.name}`);
  }
}
