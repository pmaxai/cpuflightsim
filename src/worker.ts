import { createRenderer, type View } from './raster';
import { createWorld, type Face } from './world';

export interface Job { view: View; moving: Face[]; W: number; H: number; y0: number; y1: number; buffer: ArrayBuffer }
export interface Done { y0: number; ms: number; buffer: ArrayBuffer }

const render = createRenderer(createWorld()); // same world as the game: it is built from fixed seeds
let depth = new Float32Array(0);
const scope = self as unknown as { onmessage: (e: { data: Job }) => void; postMessage: (m: Done, t: Transferable[]) => void };
scope.onmessage = ({ data: { view, moving, W, H, y0, y1, buffer } }) => {
  const start = performance.now();
  if (depth.length < W * (y1 - y0)) depth = new Float32Array(W * H);
  render(view, moving, W, H, y0, y1, new Uint32Array(buffer), depth);
  scope.postMessage({ y0, ms: performance.now() - start, buffer }, [buffer]);
};
