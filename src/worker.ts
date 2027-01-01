import { createRenderer, type View } from './raster';
import { placeById } from './places';
import type { Base, RealWorld } from './realworld';
import { unpack, type Packed } from './pack';
import type { Tile } from './world';

/** Sent once, first: which world to draw, and its data if it is a real one. */
export interface Init { init: true; place: string; base: Base | null }
/** Detailed terrain that has arrived, or (without data) is to be forgotten. */
export interface Detail { ti: number; tj: number; tile: Tile | null; extra: Uint8Array | null; faces: Uint8Array | null } // extra: lines and buildings
export interface Job { view: View; moving: Packed; W: number; H: number; y0: number; y1: number; buffer: ArrayBuffer }
export interface Done { y0: number; ms: number; buffer: ArrayBuffer }

let render: ReturnType<typeof createRenderer>;
let world: RealWorld;
let depth = new Float32Array(0);
const scope = self as unknown as { onmessage: (e: { data: Job | Init | Detail }) => void; postMessage: (m: Done, t: Transferable[]) => void };
scope.onmessage = ({ data: message }) => {
  if ('init' in message) { // the same world as the game's: built from the same data or fixed seeds
    world = placeById(message.place).create(message.base) as RealWorld;
    render = createRenderer(world);
    return;
  }
  if ('tile' in message) {
    const { ti, tj, tile, extra, faces } = message;
    if (tile) {
      world.tiles.set(`${ti},${tj}`, tile);
      if (extra) world.detail(ti, tj, extra);
      if (faces) world.stand(ti, tj, faces);
    } else {
      world.detail(ti, tj, null);
      world.stand(ti, tj, null);
      world.tiles.delete(`${ti},${tj}`);
      render.forget(ti, tj);
    }
    return;
  }
  const { view, moving, W, H, y0, y1, buffer } = message;
  const start = performance.now();
  if (depth.length < W * (y1 - y0)) depth = new Float32Array(W * H);
  render(view, unpack(moving), W, H, y0, y1, new Uint32Array(buffer), depth);
  scope.postMessage({ y0, ms: performance.now() - start, buffer }, [buffer]);
};
