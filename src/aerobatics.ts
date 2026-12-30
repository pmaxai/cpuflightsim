/*
 * Aerobatics over the Red Bull Ring: figures are recognised as they are flown and scored.
 * Free flying: there is no programme. Lower and cleaner pays more, the same figure again pays less.
 * A run lasts from the first figure until one leaves the ring or lands, which counts it; a crash loses it.
 */
import { FLEET } from './aircraft';
import { GEAR_HEIGHT, type State } from './flight';
import type { Face, Vec3, World } from './world';

/** Jet fighter, interceptor and the aerobatic plane: places in the fleet. */
export const AEROBATS = [2, 7, 1];
export const RADIUS = 4000, CEILING = 2000; // of the arena, metres
const GRACE = 12; // seconds outside before the run is counted

export interface Figure { name: string; points: number; low: number; clean: number } // low: factor for height, clean: 0..1

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const good = (error: number) => Math.max(0, Math.min(1, 1 - error));
const lowness = (height: number) => (height < 60 ? 3 : height < 150 ? 2 : height < 400 ? 1.5 : 1);

/** Where a figure began, and how low it went since. */
interface From { heading: number; y: number; low: number; time: number }
interface Hold { since: number; low: number; y: number; wander: number }

/** Watches the flight step by step and names what has been flown. */
export function createJudge() {
  let last: { fwd: Vec3; right: Vec3; up: Vec3 } | undefined, time = 0;
  // rolling
  let rolled = 0, pulled = 0, still = 0, roll: From | undefined;
  // the last time the flight was level, and how steep it has been since
  let level: (From & { upright: boolean }) | undefined, highest = 0, lowest = 0, left = false;
  let halfUp: (From & { done: number }) | undefined; // half a loop upwards: an Immelmann, or a loop still to be finished
  let vertical = 0, climbed = false, circled = 0, circle: From | undefined;
  const holds: Record<string, Hold | undefined> = {};

  return function judge(s: State, height: number, dt: number): Figure[] {
    time += dt;
    const found: Figure[] = [];
    const heading = Math.atan2(s.fwd[0], s.fwd[2]), here = (): From => ({ heading, y: s.y, low: height, time });
    const award = (name: string, base: number, low: number, clean: number) =>
      found.push({ name, points: base * lowness(low) * (0.7 + 0.6 * clean), low: lowness(low), clean });

    const p = last ? Math.atan2(dot(s.up, last.right), dot(s.up, last.up)) : 0;   // rolled right
    const q = last ? Math.atan2(dot(s.fwd, last.up), dot(s.fwd, last.fwd)) : 0;   // pulled
    last = { fwd: [...s.fwd], right: [...s.right], up: [...s.up] };

    // full rolls, one after the other; with much pulling on the way it is a barrel roll
    still = Math.abs(p) < 0.35 * dt ? still + dt : 0;
    if (still > 0.3 || (rolled && p * rolled < 0 && Math.abs(p) > 0.35 * dt)) { rolled = pulled = 0; roll = undefined; }
    if (Math.abs(p) >= 0.35 * dt) {
      roll ??= here();
      rolled += p;
      pulled += Math.abs(q);
      roll.low = Math.min(roll.low, height);
      if (Math.abs(rolled) >= 6.0) {
        const clean = good((Math.abs(turn(heading - roll.heading)) / 0.6 + Math.abs(s.y - roll.y) / 150) / 2);
        if (pulled > 1.2) award('Barrel roll', 200, roll.low, clean);
        else award('Roll', 100, roll.low, clean);
        rolled -= Math.sign(rolled) * 2 * Math.PI;
        pulled = 0;
        roll = here();
      }
    }

    // figures in the vertical, told apart by how one gets from one level attitude to the next
    // wings level, either way up; the nose may be well off the horizon, as it is at the end of a brisk half loop
    const flat = Math.abs(s.fwd[1]) < 0.45 && Math.abs(s.up[1]) > 0.8 && Math.abs(s.right[1]) < 0.35;
    highest = Math.max(highest, s.fwd[1]);
    lowest = Math.min(lowest, s.fwd[1]);
    if (level) level.low = Math.min(level.low, height);
    if (halfUp) halfUp.low = Math.min(halfUp.low, height);
    if (!flat) left = true;
    else {
      const upright = s.up[1] > 0;
      if (level && left) {
        const up = highest > 0.85, down = lowest < -0.85, reversed = Math.abs(turn(heading - level.heading));
        if (level.upright && !upright && up && !down && reversed > 2.3) {
          halfUp = { ...level, done: time };
        } else if (!level.upright && upright && down && !up) {
          if (halfUp && time - halfUp.done < 30) award('Loop', 450, halfUp.low, good(Math.abs(turn(heading - halfUp.heading)) / 0.6));
          else if (reversed > 2.3) award('Split-S', 250, level.low, good((Math.PI - reversed) / 0.6));
          halfUp = undefined;
        } else if (!level.upright && upright && !down && !up && halfUp && time - halfUp.done < 8) {
          award('Immelmann', 300, halfUp.low, good((Math.PI - Math.abs(turn(heading - halfUp.heading))) / 0.6));
          halfUp = undefined;
        }
      }
      level = { ...here(), upright };
      highest = lowest = s.fwd[1];
      left = false;
    }

    // straight up
    vertical = s.fwd[1] > 0.96 && Math.abs(q) < 0.08 * dt ? vertical + dt : 0; // not merely passing through in a loop
    if (s.fwd[1] < 0.7) climbed = false;
    if (vertical > 2.5 && !climbed) {
      climbed = true;
      award('Vertical climb', 150, Math.max(0, height - 500), 1);
    }

    // a whole circle, steeply banked
    if (Math.abs(s.right[1]) > 0.85 && s.up[1] > -0.2 && Math.abs(s.fwd[1]) < 0.35) {
      if (!circle) { circle = here(); circled = 0; }
      else {
        circled += turn(heading - circle.heading);
        circle.heading = heading;
        circle.low = Math.min(circle.low, height);
        if (Math.abs(circled) >= 2 * Math.PI) {
          award('Tight circle', 200, circle.low, good(Math.abs(s.y - circle.y) / 200));
          circle = undefined;
        }
      }
    } else circle = undefined;

    // things that are held: they count when they end, the longer the more
    const held = (name: string, on: boolean, least: number, base: number, perSecond: number) => {
      let h = holds[name];
      if (on) {
        h ??= holds[name] = { since: time, low: height, y: s.y, wander: 0 };
        h.low = Math.min(h.low, height);
        h.wander = Math.max(h.wander, Math.abs(s.y - h.y));
      } else if (h) {
        const long = time - h.since;
        if (long >= least) award(name, base + perSecond * Math.min(10, long), h.low, good(h.wander / 80));
        holds[name] = undefined;
      }
    };
    const even = Math.abs(s.fwd[1]) < 0.22, fast = s.airspeed > (FLEET[s.plane].fbw ? 150 : 55);
    const low = height < 60 && even && fast;
    held('Knife edge', even && Math.abs(s.right[1]) > 0.94, 1.5, 80, 40);
    held('Inverted flight', even && s.up[1] < -0.9 && !low, 2, 80, 30);
    held('Low pass', low && s.up[1] > -0.7, 1, 120, 60);
    held('Inverted low pass', low && s.up[1] <= -0.7, 0.8, 350, 120);
    return found;
  };
}

export interface Scored { name: string; points: number; note: string; at: number }

const STORE = 'cpuflightsim.aerobatics';
function stored(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, number>; } catch { return {}; }
}
export const bestScore = (plane: number) => stored()[FLEET[plane].name] ?? 0;
function keepBest(plane: number, score: number): void {
  try { localStorage.setItem(STORE, JSON.stringify({ ...stored(), [FLEET[plane].name]: score })); } catch { /* private window */ }
}

const RATE = 30, LONGEST = 5 * 60 * RATE, SMOKE_LASTS = 14, PUFF = 0.07;

/** The runs, their score, the smoke behind the aircraft and the best run to watch again. */
export function createArena() {
  let judge = createJudge(), flight: State | undefined, clock = 0;
  let score = 0, outside = 0, figures: Scored[] = [], tape: State[] = [], since = 0;
  const flown = new Map<string, number>();
  const trail: { p: Vec3; at: number; gap: boolean }[] = [];
  let puff = 0, broken = true;

  const arena = {
    smoke: true,
    inside: false,
    /** The best run of this visit, thirty pictures a second. */
    bestRun: undefined as State[] | undefined,
    get score() { return Math.round(score); },
    get figures() { return figures; },
    get clock() { return clock; },

    centre(world: World): [number, number] | undefined {
      const line = world.track?.line;
      if (!line?.length) return undefined;
      return [line.reduce((sum, p) => sum + p[0], 0) / line.length, line.reduce((sum, p) => sum + p[1], 0) / line.length];
    },

    /** One step of the flight. */
    update(s: State, world: World, dt: number): void {
      clock += dt;
      if (flight !== s) { // another flight: whatever was running is gone
        flight = s;
        arena.end();
        trail.length = 0;
      }
      const centre = arena.centre(world), able = AEROBATS.includes(s.plane) && !!centre;
      const height = s.y - GEAR_HEIGHT - Math.max(0, world.heightAt(s.x, s.z));
      arena.inside = able && s.airborne && !s.crashed && Math.hypot(s.x - centre![0], s.z - centre![1]) < RADIUS && height < CEILING;
      if (s.crashed) {
        if (score) s.msg = `Crashed: the run of ${arena.score} points is lost. R starts again`;
        arena.end();
        return;
      }
      if (!able) return;

      // smoke, wherever one of these flies near the ring
      if (arena.smoke && arena.inside && (puff += dt) >= PUFF) {
        puff = 0;
        trail.push({ p: [s.x - s.fwd[0] * 9, s.y - s.fwd[1] * 9, s.z - s.fwd[2] * 9], at: clock, gap: broken });
        broken = false;
      }
      if (!arena.smoke || !arena.inside) broken = true;
      while (trail.length && clock - trail[0].at > SMOKE_LASTS) trail.shift();

      for (const f of judge(s, height, dt)) {
        if (!arena.inside) continue;
        const before = flown.get(f.name) ?? 0;
        flown.set(f.name, before + 1);
        const points = Math.round((f.points * Math.max(0.2, 0.7 ** before)) / 10) * 10;
        score += points;
        const note = [f.low > 1 ? `low x${f.low}` : '', f.clean > 0.8 ? 'clean' : f.clean < 0.3 ? 'ragged' : '', before ? 'again' : ''].filter(Boolean).join(', ');
        figures = [{ name: f.name, points, note, at: clock }, ...figures].slice(0, 5);
      }

      // the run is kept for watching: from shortly before its first figure
      if ((since += dt) >= 1 / RATE) {
        since -= 1 / RATE;
        if (arena.inside || score) tape.push({ ...s });
        if (!score && tape.length > 12 * RATE) tape.shift();
        if (tape.length > LONGEST) tape.shift();
      }

      outside = arena.inside ? 0 : outside + dt;
      if (score && (outside > GRACE || !s.airborne)) {
        const final = arena.score, before = bestScore(s.plane);
        if (final > before) {
          keepBest(s.plane, final);
          arena.bestRun = tape.slice();
          s.msg = `Run counted: ${final} points, a new best. T watches it`;
        } else s.msg = `Run counted: ${final} points (best ${before})`;
        arena.end();
      } else if (!score && outside > GRACE) tape.length = 0;
    },

    /** Forgets the run in progress. */
    end(): void {
      score = outside = 0;
      figures = [];
      flown.clear();
      tape = [];
      judge = createJudge();
    },

    /** The smoke as ribbons turned to the eye, thinning and widening with age. */
    smokeFaces(eye: Vec3): Face[] {
      const faces: Face[] = [];
      let before: Vec3[] | undefined;
      for (let n = 1; n < trail.length; n++) {
        const a = trail[n - 1], b = trail[n];
        if (b.gap) { before = undefined; continue; }
        const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2];
        const ex = eye[0] - b.p[0], ey = eye[1] - b.p[1], ez = eye[2] - b.p[2];
        let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex;
        const age = (clock - b.at) / SMOKE_LASTS, k = (0.35 + 2.2 * age) / (Math.hypot(sx, sy, sz) || 1);
        sx *= k; sy *= k; sz *= k;
        const far: Vec3[] = [[b.p[0] + sx, b.p[1] + sy, b.p[2] + sz], [b.p[0] - sx, b.p[1] - sy, b.p[2] - sz]];
        const near: Vec3[] = before ?? [[a.p[0] + sx, a.p[1] + sy, a.p[2] + sz], [a.p[0] - sx, a.p[1] - sy, a.p[2] - sz]];
        before = far;
        // fading out towards the eye, so that none of it is a wall in one's face
        const clear = Math.min(1, (Math.hypot(ex, ey, ez) - 30) / 120);
        if (clear <= 0) continue;
        faces.push({ c: '#f2f4f6', unlit: true, mist: 0.7 * (1 - age) * clear, p: [near[0], far[0], far[1], near[1]] });
      }
      return faces;
    },

    draw(g: CanvasRenderingContext2D, W: number, plane: number): void {
      if (!arena.inside && !score) return;
      const rows = figures.length, fresh = figures[0] && clock - figures[0].at < 2.5 ? figures[0] : undefined;
      g.textAlign = 'left';
      g.fillStyle = 'rgba(10,18,30,.55)';
      g.fillRect(10, 100, 300, 30 + (rows ? rows * 18 : 18));
      g.font = 'bold 16px monospace';
      g.fillStyle = '#ffe070';
      g.fillText(`AEROBATICS ${arena.score}   best ${bestScore(plane)}`, 18, 120);
      g.font = '13px monospace';
      g.fillStyle = '#fff';
      if (!rows) g.fillText(arena.inside ? 'Fly figures to score' : '', 18, 139);
      figures.forEach((f, n) => g.fillText(`${f.name} +${f.points}${f.note ? `  (${f.note})` : ''}`, 18, 139 + n * 18, 286));
      if (score && !arena.inside) {
        g.fillStyle = '#ffd9a0';
        g.fillText(`Outside the arena: counted in ${Math.max(0, Math.ceil(GRACE - outside))} s`, 18, 145 + rows * 18);
      }
      if (fresh) {
        g.textAlign = 'center';
        g.font = 'bold 26px monospace';
        g.fillStyle = 'rgba(10,18,30,.7)';
        g.fillText(`${fresh.name}  +${fresh.points}`, W / 2 + 2, 112);
        g.fillStyle = '#ffe070';
        g.fillText(`${fresh.name}  +${fresh.points}`, W / 2, 110);
        g.textAlign = 'left';
      }
    },
  };
  return arena;
}
