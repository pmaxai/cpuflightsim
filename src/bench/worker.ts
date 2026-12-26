import { renderBand, type View } from './raster';
import { createScene } from './scene';

interface Job { view: View; W: number; H: number; y0: number; y1: number; buffer: ArrayBuffer }

const scene = createScene();
let depth = new Float32Array(0);
const scope = self as unknown as { onmessage: (e: { data: Job }) => void; postMessage: (m: unknown, t?: Transferable[]) => void };
scope.onmessage = ({ data: { view, W, H, y0, y1, buffer } }) => {
  const length = W * (y1 - y0);
  if (depth.length !== length) depth = new Float32Array(length);
  const triangles = renderBand(scene, view, W, H, y0, y1, new Uint32Array(buffer), depth);
  scope.postMessage({ y0, y1, triangles, buffer }, [buffer]);
};
