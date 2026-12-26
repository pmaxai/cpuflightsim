import { FLEET } from './aircraft';
import { autopilot, cycleAutopilot } from './autopilot';
import { createMap } from './map';
import { drawNavigation } from './navhud';
import { createChase, eyeCamera, VIEWS } from './camera';
import { drawCockpit } from './cockpit';
import { createState, step, STEP, WINDS } from './flight';
import { createInput } from './input';
import { checked, menuKey, showMenu, type Choice, type Menu } from './menu';
import { placeById } from './places';
import { decodeTerrain, type RealData } from './realworld';
import { createPool } from './renderer';
import { planeFaces, shadowFaces } from './plane';
import { ringFaces } from './scenery';
import { drawHud, type Perf } from './ui';

declare const FILES: Record<string, string>; // where each place's data is, filled in by build.mjs

const canvas = document.getElementById('c') as HTMLCanvasElement;
const g = canvas.getContext('2d', { alpha: false })!;
const resize = () => {
  canvas.width = Math.min(innerWidth, 1280);
  canvas.height = Math.round((canvas.width * innerHeight) / innerWidth);
};
addEventListener('resize', () => { resize(); redraw = true; });
resize();

const loaded = new Map<string, RealData>();
/** A place's data, unpacked the first time it is flown. */
async function load(id: string): Promise<RealData | null> {
  if (!placeById(id).real) return null;
  if (!loaded.has(id)) {
    const response = await fetch(FILES[id]);
    if (!response.ok) throw new Error(`${FILES[id]}: ${response.status}`);
    const stream = response.body!.pipeThrough(new DecompressionStream('gzip'));
    loaded.set(id, decodeTerrain(new Uint8Array(await new Response(stream).arrayBuffer())));
  }
  return loaded.get(id)!;
}
// each world changes its data (levelling the airports), so it gets a copy
const build = (id: string, data: RealData | null) => placeById(id).create(data && { height: data.height.slice(), cover: data.cover.slice() });

const STORE = 'cpuflightsim.choice';
function remembered(): Choice {
  try { return checked(JSON.parse(localStorage.getItem(STORE) ?? 'null')); } catch { return checked(null); }
}

const first = remembered();
let placeId = first.place;
let data = await load(placeId).catch(error => {
  document.getElementById('loading')!.textContent = 'Could not download the landscape. Reload the page to try again.';
  throw error;
});
let world = build(placeId, data);
let home = first.airport, destination = first.destination, mapSize = 1;
let view = 0, stale = false, redraw = true;
const cores = navigator.hardwareConcurrency || 4;
const THREADS = [...new Set([4, 6, 8, 1, 2].filter(n => n <= Math.max(2, cores)))]; // first is the default
const DISTANCES = [12000, 18000, 7000];
let threads = 0, distance = 0, assist = true;
const chase = createChase();
let state = { ...createState(world, first.wind, first.plane, home), assist };
let drawMap = createMap(world);
const restart = (plane: number) => ({ ...createState(world, state.wind, plane, home), assist });
let pool = createPool(THREADS[0], placeId, data);

const root = document.getElementById('menu')!;
let menu: Menu | null = { choice: first, row: 'start', flying: false };
let loading = false;
const show = (note = '') => showMenu(root, menu, (row, code) => {
  if (!menu || loading) return;
  menu = { ...menu, row };
  pressMenu(code);
}, note);

async function start(choice: Choice) {
  try { localStorage.setItem(STORE, JSON.stringify(choice)); } catch { /* private window */ }
  if (choice.place !== placeId) {
    loading = true;
    show('Downloading and building the world...');
    await new Promise(done => setTimeout(done, 30)); // let that appear first
    try {
      data = await load(choice.place);
    } catch {
      loading = false;
      show('Could not download this place. Check the connection and try again.');
      return;
    }
    world = build(choice.place, data);
    placeId = choice.place;
    drawMap = createMap(world);
    stale = true;
    loading = false;
  }
  home = choice.airport;
  destination = choice.destination;
  state = { ...createState(world, choice.wind, choice.plane, home), assist };
  menu = null;
  redraw = true;
  show();
}

function pressMenu(code: string) {
  const result = menuKey(menu!, code);
  menu = result.menu;
  if (result.action === 'start') void start(menu.choice);
  else {
    if (result.action === 'continue') menu = null;
    show();
  }
}

const controls = createInput(window, key => {
  if (menu) {
    if (!loading) pressMenu(key);
    return;
  }
  if (key === 'Escape') { // pause and choose
    menu = { choice: { place: placeId, airport: home, destination, plane: state.plane, wind: state.wind }, row: 'continue', flying: true };
    show();
    return;
  }
  if (key === 'KeyR') state = restart(state.plane);
  const field = ['Digit7', 'Digit8', 'Digit9'].indexOf(key);
  if (field >= 0) {
    home = field;
    if (destination === home) destination = (home + 1) % world.airports.length;
    state = restart(state.plane);
  }
  if (key === 'KeyP') destination = (destination + 1) % world.airports.length;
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
  last = now;
  if (menu && !redraw && !stale) { // paused: the last picture stays behind the menu
    pending = 0;
    requestAnimationFrame(frame);
    return;
  }
  redraw = false;
  if (!menu) pending += dt;
  const c = controls();
  chase.orbit += c.orbit! * 1.8 * dt;
  chase.tilt = Math.max(-0.5, Math.min(1.2, chase.tilt + c.tilt! * 1.2 * dt));
  for (; pending >= STEP; pending -= STEP) step(state, autopilot(state, c, world.airports[destination], STEP, world), world, STEP);

  if (stale) { // the number of threads or the world was changed
    pool.close();
    pool = createPool(THREADS[threads], placeId, data);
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
  if (document.getElementById('loading')) {
    document.getElementById('loading')!.remove();
    show();
  }
  if (mode === 'cockpit') drawCockpit(g, W, H, shown);
  perf.info = `threads ${THREADS[threads]}  view ${DISTANCES[distance] / 1000} km`;
  drawHud(g, W, H, shown, perf, mode);
  drawNavigation(g, W, H, shown, world.airports[destination]);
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
