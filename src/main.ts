import { FLEET } from './aircraft';
import { AIRPORTS } from './airports';
import { autopilot, cycleAutopilot } from './autopilot';
import { createMap } from './map';
import { drawNavigation } from './navhud';
import { createChase, eyeCamera, VIEWS } from './camera';
import { drawCockpit } from './cockpit';
import { createState, step, STEP, WINDS } from './flight';
import { createInput } from './input';
import { createPool } from './renderer';
import { planeFaces, shadowFaces } from './plane';
import { ringFaces } from './scenery';
import { drawHud, type Perf } from './ui';
import { createWorld } from './world';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const g = canvas.getContext('2d', { alpha: false })!;
const resize = () => {
  canvas.width = Math.min(innerWidth, 1280);
  canvas.height = Math.round((canvas.width * innerHeight) / innerWidth);
};
addEventListener('resize', resize);
resize();

const world = createWorld();
let state = createState(world);
let view = 0, stale = false;
const cores = navigator.hardwareConcurrency || 4;
const THREADS = [...new Set([4, 6, 8, 1, 2].filter(n => n <= Math.max(2, cores)))]; // first is the default
const DISTANCES = [12000, 18000, 7000];
let threads = 0, distance = 0, assist = true;
const chase = createChase();
state.assist = assist;
let home = 0, destination = 1, mapSize = 1;
const drawMap = createMap(world);
const restart = (plane: number) => ({ ...createState(world, state.wind, plane, home), assist });
let pool = createPool(THREADS[0]);
const controls = createInput(window, key => {
  if (key === 'KeyR') state = restart(state.plane);
  const field = ['Digit7', 'Digit8', 'Digit9'].indexOf(key);
  if (field >= 0) {
    home = field;
    if (destination === home) destination = (home + 1) % AIRPORTS.length;
    state = restart(state.plane);
  }
  if (key === 'KeyP') destination = (destination + 1) % AIRPORTS.length;
  if (key === 'KeyM') mapSize = (mapSize + 1) % 3;
  if (key === 'KeyZ') {
    cycleAutopilot(state);
    if (state.autopilot) state.assist = assist = true; // the autopilot flies through the flight assist
  }
  if (key === 'KeyG') distance = (distance + 1) % DISTANCES.length;
  if (key === 'KeyT') {
    threads = (threads + 1) % THREADS.length;
    stale = true;
  }
  if (key === 'KeyH') state.assist = assist = !assist;
  if (key === 'KeyO') chase.orbit = chase.tilt = 0;
  if (key === 'KeyC') view = (view + 1) % VIEWS.length;
  const pick = FLEET.findIndex((_, i) => key === `Digit${i + 1}`);
  if (pick >= 0) state = restart(pick);
  if (key === 'KeyB' && FLEET[state.plane].afterburner) state.afterburner = !state.afterburner;
  if (key === 'KeyF') state.flaps = Math.min(FLEET[state.plane].flapDegrees.length - 1, state.flaps + 1);
  if (key === 'KeyV') state.flaps = Math.max(0, state.flaps - 1);
  if (key === 'KeyN') state.wind = (state.wind + 1) % WINDS.length;
});

const perf: Perf = { fps: 0, ms: 0, info: '' };
let last = 0, pending = 0, frames = 0, busy = 0, since = 0;

async function frame(now: number) {
  if (!last) last = since = now;
  const dt = Math.min(0.1, (now - last) / 1000);
  pending += dt;
  last = now;
  const c = controls();
  chase.orbit += c.orbit! * 1.8 * dt;
  chase.tilt = Math.max(-0.5, Math.min(1.2, chase.tilt + c.tilt! * 1.2 * dt));
  for (; pending >= STEP; pending -= STEP) step(state, autopilot(state, c, destination, STEP), world, STEP);

  if (stale) { // the number of threads was changed
    pool.close();
    pool = createPool(THREADS[threads]);
    stale = false;
  }
  const start = performance.now();
  const mode = VIEWS[view], W = canvas.width, H = canvas.height;
  const shown = state; // a restart while the workers draw must not mix two states
  const moving = ringFaces(world, shown);
  const craft = planeFaces(shown, now / 1000);
  moving.push(...shadowFaces(craft, shown, world));
  if (mode === 'chase') moving.push(...craft);
  const eye = mode === 'chase' ? chase.camera(shown, world, dt) : eyeCamera(shown);
  // the higher the aircraft, the farther one can see
  const reach = Math.min(70000, DISTANCES[distance] + Math.max(0, shown.y - 500) * 4);
  await pool.draw(g, W, H, { ...eye, distance: reach }, moving);
  document.getElementById('loading')?.remove();
  if (mode === 'cockpit') drawCockpit(g, W, H, shown);
  perf.info = `threads ${THREADS[threads]}  view ${DISTANCES[distance] / 1000} km`;
  drawHud(g, W, H, shown, perf, mode);
  drawNavigation(g, W, H, shown, destination);
  drawMap(g, W, H, shown, destination, mapSize);

  frames++;
  busy += performance.now() - start;
  if (now - since >= 500) {
    perf.fps = (frames * 1000) / (now - since);
    perf.ms = busy / frames;
    frames = busy = 0;
    since = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
