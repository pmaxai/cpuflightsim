import { FLEET } from './aircraft';
import { camera, VIEWS } from './camera';
import { drawCockpit } from './cockpit';
import { createState, step, STEP, WINDS } from './flight';
import { createInput } from './input';
import { render } from './render';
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
let view = 0;
const controls = createInput(window, key => {
  if (key === 'KeyR') state = createState(world, state.wind, state.plane);
  if (key === 'KeyC') view = (view + 1) % VIEWS.length;
  const pick = FLEET.findIndex((_, i) => key === `Digit${i + 1}`);
  if (pick >= 0) state = createState(world, state.wind, pick);
  if (key === 'KeyF') state.flaps = Math.min(FLEET[state.plane].flapDegrees.length - 1, state.flaps + 1);
  if (key === 'KeyV') state.flaps = Math.max(0, state.flaps - 1);
  if (key === 'KeyN') state.wind = (state.wind + 1) % WINDS.length;
});

const perf: Perf = { fps: 0, ms: 0 };
let last = 0, pending = 0, frames = 0, busy = 0, since = 0;

function frame(now: number) {
  const start = performance.now();
  if (!last) last = since = now;
  pending += Math.min(0.1, (now - last) / 1000);
  last = now;
  const c = controls();
  for (; pending >= STEP; pending -= STEP) step(state, c, world, STEP);
  const mode = VIEWS[view];
  render(g, canvas.width, canvas.height, world, state, camera(mode, state), mode === 'chase');
  if (mode === 'cockpit') drawCockpit(g, canvas.width, canvas.height, state);
  drawHud(g, canvas.width, canvas.height, state, perf, mode);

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
