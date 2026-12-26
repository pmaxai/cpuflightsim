import { createRenderer, type View } from './raster';
import { placeById } from './places';
import type { RealData } from './realworld';
import type { Face } from './world';

/** Sent once, first: which world to draw, and its data if it is a real one. */
export interface Init { init: true; place: string; data: RealData | null }
export interface Job { view: View; moving: Face[]; W: number; H: number; y0: number; y1: number; buffer: ArrayBuffer }
export interface Done { y0: number; ms: number; buffer: ArrayBuffer }

let render: ReturnType<typeof createRenderer>;
let depth = new Float32Array(0);
const scope = self as unknown as { onmessage: (e: { data: Job | Init }) => void; postMessage: (m: Done, t: Transferable[]) => void };
scope.onmessage = ({ data: message }) => {
  if ('init' in message) { // the same world as the game's: built from the same data or fixed seeds
    render = createRenderer(placeById(message.place).create(message.data));
    return;
  }
  const { view, moving, W, H, y0, y1, buffer } = message;
  const start = performance.now();
  if (depth.length < W * (y1 - y0)) depth = new Float32Array(W * H);
  render(view, moving, W, H, y0, y1, new Uint32Array(buffer), depth);
  scope.postMessage({ y0, ms: performance.now() - start, buffer }, [buffer]);
};
