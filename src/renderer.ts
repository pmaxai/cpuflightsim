import type { View } from './raster';
import type { Face } from './world';
import type { Detail, Done, Init, Job } from './worker';
import type { Base } from './realworld';
import { pack } from './pack';

declare const WORKER_SOURCE: string; // filled in by build.mjs

/** A pool of workers that each draw one horizontal band. Band heights follow the workload. */
export function createPool(threads: number, place: string, base: Base | null) {
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  const workers = Array.from({ length: threads }, () => new Worker(url));
  URL.revokeObjectURL(url);
  const init: Init = { init: true, place, base };
  workers.forEach(w => w.postMessage(init)); // copies the data
  // answers come in the order of the jobs, also when the next job is sent before the last is done
  const waitingFor = workers.map(() => [] as ((d: Done) => void)[]);
  workers.forEach((w, n) => w.onmessage = ({ data }: { data: Done }) => waitingFor[n].shift()!(data));
  let share = workers.map(() => 1 / threads);

  return {
    close: () => workers.forEach(w => w.terminate()),
    detail: (d: Detail) => workers.forEach(w => w.postMessage(d)),
    start(W: number, H: number, view: View, moving: Face[]): Promise<(g: CanvasRenderingContext2D) => void> {
      let y = 0, sum = 0;
      const bands = share.map((s, n) => {
        sum += s;
        const y0 = y, y1 = n === threads - 1 ? H : Math.round(sum * H);
        y = y1;
        return { y0, y1 };
      });
      const results: (Done | undefined)[] = [], packed = pack(moving);
      let waiting = threads;
      return new Promise((resolve, reject) => {
        workers.forEach((worker, n) => {
          const { y0, y1 } = bands[n];
          worker.onerror = e => reject(new Error(e.message));
          waitingFor[n].push((data: Done) => {
            results[n] = data;
            if (--waiting) return;
            // give slow bands fewer rows next time
            const speed = results.map((r, i) => (bands[i].y1 - bands[i].y0 + 1) / (r!.ms + 0.5));
            const total = speed.reduce((a, b) => a + b, 0);
            share = share.map((s, i) => s * 0.7 + (speed[i] / total) * 0.3);
            resolve(g => results.forEach((r, i) => {
              const rows = bands[i].y1 - bands[i].y0;
              if (rows > 0) g.putImageData(new ImageData(new Uint8ClampedArray(r!.buffer), W, rows), 0, r!.y0);
            }));
          });
          const job: Job = { view, moving: packed, W, H, y0, y1, buffer: new ArrayBuffer(W * Math.max(0, y1 - y0) * 4) };
          worker.postMessage(job, [job.buffer]);
        });
      });
    },
  };
}
