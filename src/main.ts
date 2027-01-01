import { FLEET } from './aircraft';
import { bestScore, createArena } from './aerobatics';
import { autopilot, cycleAutopilot } from './autopilot';
import { createMap } from './map';
import { drawLabels, labelsInView } from './labels';
import { drawNavigation } from './navhud';
import { held, WARP } from './warp';
import { guidance } from './nav';
import { createChase, createFlyby, eyeCamera, VIEWS } from './camera';
import type { State } from './flight';
import { drawCockpit, drawFlightPath } from './cockpit';
import { createState, step, STEP, WINDS } from './flight';
import { arm, createRadio, listen, nearestAirfield, stepTroubles } from './events';
import { createInput } from './input';
import { between, createPacer, pose } from './motion';
import { checked, cores, HORIZONS, menuKey, PICTURES, showMenu, SOUNDS, TERRAINS, threadCount, type Choice, type Menu } from './menu';
import { placeById } from './places';
import { decodeBase, type Base, type RealWorld } from './realworld';
import { createSound } from './sound';
import { createStream, unzip } from './stream';
import { createPool, type Drawn } from './renderer';
import { createAhead } from './ahead';
import { bendAt, type View } from './raster';
import { planeFaces, shadowFaces, standOn } from './plane';
import { approach, approachSpeed, drawRating, guideFaces, rate, record, type Rating } from './landing';
import { drawFall, makeSky } from './weather';
import { advance, drawMission, MISSIONS, missionPads, missionRings, missionState, padFaces, type Run } from './missions';
import { cloudCaps } from './air';
import { carFaces } from './cars';
import { trafficOnRoutes, unpackRoutes } from './roads';
import { discover, visitedText } from './explore';
import { lifeFaces } from './life';
import { trafficState } from './traffic';
import { papiFaces, ringFaces } from './scenery';
import type { Touch } from './flight';
import { drawHud, type Perf } from './ui';

declare const FILES: Record<string, Record<string, string>>; // where each place's data is, filled in by build.mjs

const canvas = document.getElementById('c') as HTMLCanvasElement;
const g = canvas.getContext('2d', { alpha: false })!;
const resize = () => {
  canvas.width = Math.min(innerWidth, 1280);
  canvas.height = Math.round((canvas.width * innerHeight) / innerWidth);
};
addEventListener('resize', () => { resize(); redraw = true; });
resize();

const bases = new Map<string, Base>();
/** What is needed of a place before flying there, fetched once. */
async function load(id: string): Promise<Base | null> {
  if (!placeById(id).real) return null;
  if (!bases.has(id)) bases.set(id, decodeBase(await unzip(FILES[id].base)));
  return bases.get(id)!;
}

/** A place ready to fly: its world, and the stream of terrain tiles if it has one. */
async function open(id: string, airport: number) {
  const base = await load(id), world = placeById(id).create(base);
  if (!base) return { id, base, world, stream: null, extras: undefined };
  // (the shapes are only drawn, so the game keeps their files for the threads without reading them)
  const real = world as RealWorld, extras = new Map<string, { extra: Uint8Array | null; faces: Uint8Array | null }>();
  const stream = createStream(world.terrain, real.tiles, FILES[id], (ti, tj, tile, extra, faces) => {
    if (extra || faces) extras.set(`${ti},${tj}`, { extra, faces });
    else extras.delete(`${ti},${tj}`);
    if (extra || !tile) real.detail(ti, tj, extra);
    pool?.detail({ ti, tj, tile, extra, faces });
  }, FILES[`${id}-osm`]);
  const a = world.airports[airport];
  await stream.ensure(a.x, a.z, NEAR);
  // the big map's roads and rivers are not waited for
  if (FILES[id].lines) unzip(FILES[id].lines).then(b => { real.mapRoads = unpackRoutes(JSON.parse(new TextDecoder().decode(b))); }).catch(() => {});
  return { id, base, world, stream, extras };
}
const NEAR = 14000; // metres of detailed terrain kept around the aircraft
let pool: ReturnType<typeof createPool> | undefined;

/** A picture that has been asked for, and what was so at that moment, for drawing over it. */
interface Shot {
  job: Promise<Drawn>; shown: State; eye: ReturnType<typeof eyeCamera>; waiting: boolean; mode: (typeof VIEWS)[number]; reach: number; others: State[];
  W: number; H: number; w: number; h: number;
}
const STORE = 'cpuflightsim.choice';
function remembered(): Choice {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    // the textures were once switched off by key X alone, and remembered on their own
    const off = localStorage.getItem('cpuflightsim.realistic') === 'off' && stored?.terrain === undefined;
    return checked(off ? { ...stored, terrain: 1 } : stored);
  } catch { return checked(null); }
}

const first = remembered();
let conditions = first, sky = makeSky(first);
let chosen = first; // what was last asked for in the menu; a task does not change the choices for free flight
let volume = first.sound, muted = false;
const sound = createSound(() => (muted ? 0 : SOUNDS[volume][1]));
for (const event of ['keydown', 'pointerdown']) addEventListener(event, () => sound.wake());
let here = await open(first.place, first.airport).catch(error => {
  document.getElementById('loading')!.textContent = 'Could not download the landscape. Reload the page to try again.';
  throw error;
});
let world = here.world;
let home = first.airport, destination = first.destination, mapSize = 1;
let view = 0, stale = false, redraw = true;
// textured ground and sky, or plain colours: the menu's "Terrain", also key X
let realistic = first.terrain === 0;
const DISTANCES = [12000, 18000, 7000];
let distance = 0, assist = true;
const GUIDE = 'cpuflightsim.guide';
let guide = true; // key 0: the hoops along the glide path; remembered
try { guide = localStorage.getItem(GUIDE) !== 'off'; } catch { /* private window */ }
let seen: Touch | undefined, rating: { r: Rating; best: number; until: number; plane: number } | undefined;
const GLIDER = 4; // place of the glider in the fleet
// the scenery can be drawn smaller than the screen and stretched; the instruments stay sharp
const scene = document.createElement('canvas'), sg = scene.getContext('2d', { alpha: false })!;
const WIDTHS = [1280, 1024, 854, 640];
let names = first.names === 0;
let picture = first.picture, level = 0, slow = 0, quick = 0;
/** In automatic mode: a smaller picture if drawing takes too long for a while, a larger one again if there is time. */
function adapt(ms: number): void {
  slow = ms > 34 ? slow + 1 : 0;
  const larger = level > 0 ? (WIDTHS[level - 1] / WIDTHS[level]) ** 2 : 0;
  quick = larger && ms * larger < 24 ? quick + 1 : 0;
  if (slow >= 6 && level < WIDTHS.length - 1) { level++; slow = quick = 0; }
  if (quick >= 16) { level--; slow = quick = 0; }
}
const chase = createChase(), flyby = createFlyby();
// the last minute of flight, thirty pictures a second, for watching again
const tape: State[] = [];
const RATE = 30, LENGTH = 60 * RATE;
let replay: { at: number; view: number; tape: State[] } | undefined, sinceTaped = 0;
const arena = createArena();
const SMOKE = 'cpuflightsim.smoke';
try { arena.smoke = localStorage.getItem(SMOKE) !== 'off'; } catch { /* private window */ }
let airTime = 0; // for the other aircraft
let state = { ...createState(world, first.wind, first.plane, home), assist };
let drawMap = createMap(world);
let run: Run | undefined;
let freeRings = world.rings;
let radio = createRadio(), speaking = true;
const restart = (plane: number) => {
  if (run) return fly(run.mission);
  const a = world.airports[home];
  here.stream?.ensure(a.x, a.z, NEAR).catch(() => {});
  const fresh = { ...createState(world, state.wind, plane, home), assist };
  arm(fresh, chosen.troubles, Math.random());
  radio = createRadio();
  return fresh;
};
/** Sets up a task from its beginning: its rings, weather and aircraft. */
function fly(mission: Run['mission']) {
  run = { mission, time: 0, pad: 0 };
  const rings = missionRings(mission);
  world.rings = rings;
  world.ordered = true;
  sky = makeSky(mission);
  conditions = { ...conditions, time: mission.time, weather: mission.weather, season: mission.season };
  tape.length = 0;
  home = destination = world.airports.findIndex(a => a.code === mission.at);
  rating = seen = undefined;
  return missionState(world, mission, assist);
}
const drawing = createAhead<Shot>();
// as many workers as the hungrier terrain wants, so that changing over (key X) needs no new ones
const workersFor = (c: Choice) => Math.max(threadCount({ ...c, terrain: 0 }, cores), threadCount({ ...c, terrain: 1 }, cores));
function startPool(count: number) {
  drawing.clear();
  pool?.close();
  pool = createPool(count, here.id, here.base);
  if (here.stream)
    for (const [id, tile] of (world as RealWorld).tiles) {
      const [ti, tj] = id.split(',').map(Number);
      pool.detail({ ti, tj, tile, extra: null, faces: null, ...here.extras?.get(id) });
    }
}
startPool(workersFor(first));

const root = document.getElementById('menu')!;
const firstVisit = (() => { try { return localStorage.getItem(STORE) === null; } catch { return false; } })();
let menu: Menu | null = { choice: first, row: 'start', flying: false, help: firstVisit };
let loading = false;
const show = (note = '') => showMenu(root, menu, (row, code) => {
  if (!menu || loading) return;
  menu = { ...menu, row };
  pressMenu(code);
}, note);

const setSky = (choice: Choice) => { conditions = choice; sky = makeSky(choice); };

async function start(choice: Choice) {
  const task = MISSIONS[choice.mission - 1];
  chosen = choice;
  volume = choice.sound;
  picture = choice.picture;
  realistic = choice.terrain === 0;
  names = choice.names === 0;
  muted = false;
  try { localStorage.setItem(STORE, JSON.stringify(choice)); } catch { /* private window */ }
  if (task) choice = { ...choice, place: 'austria', airport: 0 };
  const changed = choice.place !== here.id;
  loading = true;
  if (changed) show('Downloading and building the world...');
  await new Promise(done => setTimeout(done, 30)); // let that appear first
  try {
    if (changed) {
      pool?.close();
      pool = undefined;
      here = await open(choice.place, choice.airport);
      world = here.world;
      freeRings = world.rings;
      drawMap = createMap(world);
      stale = true;
    } else {
      const a = world.airports[choice.airport];
      await here.stream?.ensure(a.x, a.z, NEAR, (done, of) => done < of && show(`Downloading terrain ${done}/${of}...`));
    }
  } catch {
    loading = false;
    stale = true;
    show('Could not download the terrain. Check the connection and try again.');
    return;
  }
  run = undefined;
  tape.length = 0;
  replay = undefined;
  if (task) {
    state = fly(task);
    try { await here.stream?.ensure(state.x, state.z, NEAR); } catch { /* the flight waits for it */ }
  } else {
    setSky(choice);
    world.rings = freeRings;
    world.ordered = false;
    home = choice.airport;
    destination = choice.destination;
    state = { ...createState(world, choice.wind, choice.plane, home), assist };
    arm(state, choice.troubles, Math.random());
  }
  radio = createRadio();
  speaking = choice.radio === 0;
  loading = false;
  menu = null;
  redraw = true;
  show();
}

function pressMenu(code: string) {
  const result = menuKey(menu!, code);
  menu = result.menu;
  if (result.action === 'start') void start(menu.choice);
  else {
    if (result.action === 'continue') {
      volume = menu.choice.sound;
      picture = menu.choice.picture;
      chosen = {
        ...chosen, terrain: menu.choice.terrain, motion: menu.choice.motion, ahead: menu.choice.ahead,
        threads: menu.choice.threads, threadsSimple: menu.choice.threadsSimple,
      };
      realistic = chosen.terrain === 0;
      try { localStorage.setItem(STORE, JSON.stringify(chosen)); } catch { /* private window */ }
      names = menu.choice.names === 0;
      speaking = menu.choice.radio === 0;
      if (!run) setSky(menu.choice);
      redraw = true;
      menu = null;
    }
    show();
  }
}

const controls = createInput(window, key => {
  if (menu) {
    if (!loading) pressMenu(key);
    return;
  }
  if (replay) {
    if (key === 'Enter' || key === 'NumpadEnter' || key === 'Escape') replay = undefined;
    else if (key === 'KeyC') replay.view = (replay.view + 1) % VIEWS.length;
    return;
  }
  if ((key === 'Enter' || key === 'NumpadEnter') && tape.length > RATE) {
    replay = { at: Math.max(0, tape.length - 30 * RATE), view: VIEWS.indexOf('flyby'), tape };
    return;
  }
  if (key === 'Escape') { // pause and choose
    // in free flight the menu shows what is being flown now; during a task, what was chosen before it
    const now: Partial<Choice> = run ? {} : { place: here.id, airport: home, destination, plane: state.plane, wind: state.wind };
    menu = { choice: { ...chosen, ...now, mission: run ? MISSIONS.indexOf(run.mission) + 1 : 0, sound: volume }, row: 'continue', flying: true };
    show();
    return;
  }
  if (key === 'KeyY') muted = !muted;
  if (key === 'Digit0') {
    guide = !guide;
    try { localStorage.setItem(GUIDE, guide ? 'on' : 'off'); } catch { /* private window */ }
  }
  if (key === 'KeyR') state = restart(state.plane);
  // a task fixes the aircraft, the airfield and the wind
  if (run && /^(Digit[1-9]|Key[UPN])$/.test(key)) return;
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
  if (key === 'KeyH') state.assist = assist = !assist;
  if (key === 'KeyO') chase.orbit = chase.tilt = 0;
  if (key === 'Period') {
    const why = run ? 'No time-lapse during a task' : held(state, world.airports[destination]);
    warp = warp > 1 || why ? 1 : WARP;
    state.msg = why ?? (warp > 1 ? `Time runs ${WARP} times as fast. Press . again to stop` : 'Time as usual');
  }
  if (key === 'Comma') {
    arena.smoke = !arena.smoke;
    state.msg = `Smoke ${arena.smoke ? 'on' : 'off'}`;
    try { localStorage.setItem(SMOKE, arena.smoke ? 'on' : 'off'); } catch { /* private window */ }
  }
  if (key === 'KeyT') {
    if (arena.bestRun) replay = { at: 0, view: VIEWS.indexOf('flyby'), tape: arena.bestRun };
    else state.msg = 'No best run yet on this visit: fly one over the Red Bull Ring';
  }
  if (key === 'KeyX') {
    chosen = { ...chosen, terrain: 1 - chosen.terrain };
    realistic = chosen.terrain === 0;
    try { localStorage.setItem(STORE, JSON.stringify(chosen)); } catch { /* private window */ }
  }
  if (key === 'KeyC') view = (view + 1) % VIEWS.length;
  // 1 to 6 pick an aircraft (7 to 9 are airports), U steps through all of them
  const pick = key === 'KeyU' ? (state.plane + 1) % FLEET.length : ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(key);
  if (pick >= 0) state = restart(pick);
  if (key === 'KeyB' && FLEET[state.plane].afterburner) state.afterburner = !state.afterburner;
  if (key === 'KeyF') state.flaps = Math.min(FLEET[state.plane].flapDegrees.length - 1, state.flaps + 1);
  if (key === 'KeyV') state.flaps = Math.max(0, state.flaps - 1);
  if (key === 'KeyN') state.wind = (state.wind + 1) % WINDS.length;
});

const perf: Perf = { fps: 0, ms: 0, info: '' };

/** Shows a finished picture and draws over it what belongs to that moment. */
function present(shot: Shot, made: Drawn, now: number): void {
  const { shown, eye, waiting, mode, reach, others, W, H, w, h } = shot;
  const inside = mode === 'front' || mode === 'cockpit';
  if (w === W) made.put(g);
  else {
    if (scene.width !== w || scene.height !== h) { scene.width = w; scene.height = h; }
    made.put(sg);
    g.drawImage(scene, 0, 0, W, H);
  }
  if (document.getElementById('loading')) {
    document.getElementById('loading')!.remove();
    show();
  }
  drawFall(g, W, H, now / 1000, shown.airspeed, conditions.weather);
  if (names && here.id === 'austria') drawLabels(g, labelsInView(world, eye, W, H, reach, 5, bendAt(HORIZONS[chosen.horizon][1], eye.pos[1])));
  if (inside) drawFlightPath(g, W, H, shown, eye);
  if (mode === 'cockpit') {
    const pad = run && missionPads(run.mission)[run.pad];
    const next = pad ? { x: pad[0], z: pad[1] } : run && world.rings[shown.passed.indexOf(false)], goal = world.airports[destination];
    const to = guidance(shown, goal);
    drawCockpit(g, W, H, shown, world.heightAt(shown.x, shown.z), next
      ? { code: pad ? 'marker' : 'ring', distance: Math.hypot(next.x - shown.x, next.z - shown.z), bearing: (Math.atan2(next.x - shown.x, next.z - shown.z) * 180) / Math.PI }
      : { code: goal.code, distance: to.distance, bearing: to.bearing });
  }
  perf.info = `threads ${threadCount(chosen, cores)}  view ${Math.round(reach / 1000)} km  terrain ${TERRAINS[realistic ? 0 : 1]}${chosen.motion ? '' : '  steady'}${w < W ? `  picture ${w}` : ''}`;
  drawHud(g, W, H, shown, perf, mode, world.heightAt(shown.x, shown.z));
  // on an approach the needles follow the runway that lies ahead, whichever it is
  let ahead = null;
  for (const a of world.airports) if (shown.airborne && !FLEET[shown.plane].rotor && (ahead = approach(shown, a))) break;
  drawNavigation(g, W, H, shown, ahead ?? world.airports[destination]);
  if (ahead) {
    g.fillStyle = '#9fffc0';
    g.font = '14px monospace';
    g.textAlign = 'center';
    g.fillText(`APPROACH ${ahead.code}  fly about ${Math.round(approachSpeed(shown.plane) * 3.6 / 5) * 5} km/h${guide ? '  through the hoops' : ''}`, W / 2, H - 100);
    g.textAlign = 'left';
  }
  if (!replay && shown.touch !== seen) {
    seen = shown.touch;
    const r = seen && rate(seen, shown.plane, world.airports);
    if (r) rating = { r, best: record(r, shown.plane), until: now + 9000, plane: shown.plane };
  }
  if (rating && (now > rating.until || (shown.airborne && (shown.flown ?? 0) > 5))) rating = undefined;
  if (speaking && !replay && radio.time < radio.until && radio.text) {
    g.font = '14px monospace';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(10,18,30,.6)';
    const wide = g.measureText(radio.text).width + 20;
    g.fillRect((W - wide) / 2, run ? 152 : 60, wide, 22);
    g.fillStyle = '#ffd9a0';
    g.fillText(radio.text, W / 2, run ? 168 : 76, W - 30);
    g.textAlign = 'left';
  }
  if (run) drawMission(g, W, H, run, shown, world.rings);
  if (!replay && here.id === 'austria') arena.draw(g, W, shown.plane);
  if (rating && !replay) drawRating(g, W, H, rating.r, rating.best);
  if (replay) {
    g.fillStyle = '#ff6a5a';
    g.font = 'bold 20px monospace';
    g.textAlign = 'center';
    g.fillText(`${replay.tape === tape ? 'REPLAY' : 'BEST RUN'}  -${Math.ceil((replay.tape.length - replay.at) / RATE)} s    C camera, Enter flies on`, W / 2, H - 120);
  }
  drawMap(g, W, H, shown, destination, mapSize, others);
  if (waiting) {
    g.fillStyle = '#fff';
    g.font = 'bold 18px monospace';
    g.textAlign = 'center';
    g.fillText('Loading terrain...', W / 2, H / 3);
  }
}

let warp = 1; // time-lapse
let last = 0, pending = 0, frames = 0, busy = 0, since = 0;

// the aircraft as drawn: between the last two steps of the flight, or between two moments of a replay
const pacer = createPacer();
let before = pose(state), flown = state, drawn = { ...state };
const taped = { ...state };
let asked = 0; // when the screen last called without a picture being made

async function frame(now: number) {
  if (asked) pacer.idle(now - asked);
  asked = 0;
  if (!last) last = since = now;
  if (!menu && chosen.motion === 0 && pacer.wait(now - last)) { // not yet: the pictures are evenly spaced
    asked = now;
    requestAnimationFrame(frame);
    return;
  }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (menu && !redraw && !stale) { // paused: the last picture stays behind the menu
    sound.update(state, false, true, 0);
    pending = 0;
    requestAnimationFrame(frame);
    return;
  }
  redraw = false;
  if (menu) sound.update(state, false, true, 0);
  if (warp > 1) {
    const why = run ? 'No time-lapse during a task' : held(state, world.airports[destination]);
    if (why) { warp = 1; state.msg = why; }
  }
  if (!menu) pending += dt * warp;
  const c = controls();
  chase.orbit += c.orbit! * 1.8 * dt;
  chase.tilt = Math.max(-0.5, Math.min(1.2, chase.tilt + c.tilt! * 1.2 * dt));
  // ask for the terrain here and where the aircraft will be soon
  const lead = 20 * Math.min(4, warp); // seconds of flight
  here.stream?.update([[state.x, state.z], [state.x + Math.sin(state.yaw) * state.airspeed * lead, state.z + Math.cos(state.yaw) * state.airspeed * lead]], NEAR);
  const waiting = here.stream ? !here.stream.ready(state.x, state.z) : false;
  if (waiting || replay) pending = 0; // the flight holds until the ground has arrived
  state.warmth = sky.warmth;
  if (!menu && !waiting) airTime += dt;
  if (flown !== state) { // another flight
    flown = state;
    warp = 1;
    before = pose(state);
    drawn = { ...state };
  }
  for (; pending >= STEP; pending -= STEP) {
    before = pose(state);
    step(state, autopilot(state, c, world.airports[destination], STEP, world), world, STEP);
    if (!run && stepTroubles(state, world, STEP)) {
      state.autopilot = null;
      destination = nearestAirfield(state, world, n => !!placeById(here.id).airports[n].short);
    }
    listen(radio, state, world, STEP);
    if (here.id === 'austria') arena.update(state, world, STEP);
    if (run) advance(run, state, world, STEP);
    if ((sinceTaped += STEP) >= 1 / RATE && !state.crashed) {
      sinceTaped -= 1 / RATE;
      if (tape.length && tape[tape.length - 1].home !== state.home) tape.length = 0;
      tape.push({ ...state });
      if (tape.length > LENGTH) tape.shift();
    }
  }
  // flying close by a summit or a sight collects it
  if (!menu && !replay && !state.crashed && state.airborne) {
    const found = discover(world, state.x, state.y, state.z);
    if (found) state.msg = `${found.name}: visited. ${visitedText()}`;
  }
  if (replay && !menu) replay.at = replay.at + dt * RATE >= replay.tape.length ? Math.max(0, replay.tape === tape ? tape.length - 30 * RATE : 0) : replay.at + dt * RATE;

  if (!loading && pool && pool.size !== workersFor(chosen)) stale = true;
  if (stale && !loading) { // the number of threads or the world was changed
    startPool(workersFor(chosen));
    stale = false;
  }
  if (!pool) { // between two worlds
    requestAnimationFrame(frame);
    return;
  }
  const start = performance.now();
  const mode = VIEWS[replay ? replay.view : view], W = canvas.width, H = canvas.height;
  // a restart while the workers draw must not mix two states
  const at = replay ? Math.floor(replay.at) : 0;
  const shown = replay ? between(pose(replay.tape[at]), replay.tape[Math.min(replay.tape.length - 1, at + 1)], replay.at - at, taped)
    : between(before, state, Math.min(1, pending / STEP), drawn);
  const inside = mode === 'front' || mode === 'cockpit';
  sound.update(shown, inside, !!menu || waiting || document.hidden, shown.y - 2 - Math.max(0, world.heightAt(shown.x, shown.z)));
  const moving = ringFaces(world, shown);
  if (guide && !replay) moving.push(...guideFaces(shown, world.airports));
  moving.push(...papiFaces(world, shown));
  moving.push(...carFaces(world, airTime, shown.x, shown.z));
  moving.push(...trafficOnRoutes(world.roads, airTime, shown.x, shown.y, shown.z, sky.night));
  moving.push(...lifeFaces(world, airTime, sky, shown.x, shown.z));
  if (run) moving.push(...padFaces(world, run));
  const smoke = here.id === 'austria' && !replay;
  if (shown.plane === GLIDER) moving.push(...cloudCaps(world, shown.x, shown.z, sky.warmth));
  const others: State[] = [];
  for (const a of world.airports) {
    const other = trafficState(world, shown, a, airTime);
    // not through the player's own aircraft
    if (other && Math.hypot(other.x - shown.x, other.z - shown.z) < 6000 && Math.hypot(other.x - shown.x, other.y - shown.y, other.z - shown.z) > 80) others.push(other);
  }
  const eye = mode === 'chase' ? chase.camera(shown, world, dt) : mode === 'flyby' ? flyby(shown, world) : eyeCamera(shown);
  if (smoke) moving.push(...arena.smokeFaces(eye.pos));
  for (const other of others.slice(0, 2)) // further off than this, one that small needs no fine work
    moving.push(...planeFaces(other, now / 1000, eye.pos, Math.hypot(other.x - eye.pos[0], other.y - eye.pos[1], other.z - eye.pos[2]) < 250 ? 'full' : 'far'));
  // seen from inside, one's own aircraft only matters for the shadow it casts
  const craft = planeFaces(shown, now / 1000, eye.pos, inside ? 'shape' : 'full');
  moving.push(...shadowFaces(craft, shown, world));
  if (!inside) moving.push(...standOn(craft, shown, world));
  // the higher the aircraft, the farther one can see
  const height = shown.y - Math.max(0, world.heightAt(shown.x, shown.z));
  // and from very high far beyond the usual, where the land costs little to draw
  const reach = Math.min(250000, DISTANCES[distance] + Math.max(0, shown.y - 500) * 4 + Math.max(0, shown.y - 5000) * 25, sky.visibility + Math.max(0, height - 600) * 8);
  const widest = PICTURES[picture][1] || WIDTHS[level], w = Math.min(W, widest), h = Math.round((H * w) / W);
  const view3d = { ...eye, distance: reach, realistic, sky, curve: HORIZONS[chosen.horizon][1] };
  // copies, because the flight goes on while the picture is drawn
  const mine: Shot = { job: pool.draw(w, h, view3d, moving, threadCount(chosen, cores)), shown: { ...shown }, eye: { ...eye, pos: [...eye.pos] as typeof eye.pos }, waiting, mode, reach, others, W, H, w, h };
  const drawAhead = chosen.ahead === 0 && !menu;
  if (!drawAhead) drawing.clear();
  const shot = drawAhead ? drawing.swap(mine, replay ? taped : state, W, H) : mine;
  if (!shot) { // the first after a break: it is shown when the next one has been begun
    requestAnimationFrame(frame);
    return;
  }
  const picture3d = await shot.job;
  present(shot, picture3d, now);

  frames++;
  // drawn ahead, the two sides work at once, and the slower of them sets the pace
  const spent = performance.now() - start, work = drawAhead ? Math.max(spent, picture3d.ms) : spent;
  busy += work;
  if (!menu) pacer.made(work);
  if (now - since >= 500) {
    perf.fps = (frames * 1000) / (now - since);
    perf.ms = busy / frames;
    frames = busy = 0;
    since = now;
    if (!menu && !document.hidden && !PICTURES[picture][1]) adapt(perf.ms);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// a hidden tab is silent
document.addEventListener('visibilitychange', () => { if (document.hidden) sound.update(state, false, true, 0); });
