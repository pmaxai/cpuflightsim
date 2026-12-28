import type { View } from './raster';
import type { Face } from './world';
import type { Detail, Done, Init, Job } from './worker';
import type { Base } from './realworld';
import { pack } from './pack';

declare const WORKER_SOURCE: string; // filled in by build.mjs

/** A picture the workers have drawn: `ms` is what the slowest of them needed, `put` shows it. */
export interface Drawn { ms: number; put(g: CanvasRenderingContext2D): void }

/** A pool of workers that each draw one horizontal band. Band heights follow the workload. */
export function createPool(threads: number, place: string, base: Base | null) {
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  const workers = Array.from({ length: threads }, () => new Worker(url));
  URL.revokeObjectURL(url);
  const init: Init = { init: true, place, base };
  workers.forEach(w => w.postMessage(init)); // copies the data
  // band heights, kept for each number of workers in use
  const shares = new Map<number, number[]>();
  // a picture may be asked for before the one before it is done: a worker answers in the order asked
  const asked = workers.map(() => [] as { done(d: Done): void; fail(e: Error): void }[]);
  const jobs = new Set<(d: Drawn) => void>();
  workers.forEach((worker, n) => {
    worker.onmessage = ({ data }: { data: Done }) => asked[n].shift()?.done(data);
    worker.onerror = e => asked[n].splice(0).forEach(a => a.fail(new Error(e.message)));
  });

  return {
    size: threads,
    close() {
      workers.forEach(w => w.terminate());
      jobs.forEach(resolve => resolve({ ms: 0, put: () => {} })); // nobody is left waiting
      jobs.clear();
    },
    detail: (d: Detail) => workers.forEach(w => w.postMessage(d)),
    /** Draws with the first `used` workers. */
    draw(W: number, H: number, view: View, moving: Face[], used = threads): Promise<Drawn> {
      const count = Math.max(1, Math.min(threads, used));
      let share = shares.get(count) ?? Array.from({ length: count }, () => 1 / count);
      let y = 0, sum = 0;
      const bands = share.map((s, n) => {
        sum += s;
        const y0 = y, y1 = n === count - 1 ? H : Math.round(sum * H);
        y = y1;
        return { y0, y1 };
      });
      const results: (Done | undefined)[] = [], packed = pack(moving);
      let waiting = count;
      return new Promise((resolve, reject) => {
        jobs.add(resolve);
        workers.slice(0, count).forEach((worker, n) => {
          const { y0, y1 } = bands[n];
          asked[n].push({
            fail: reject,
            done(data) {
              results[n] = data;
              if (--waiting) return;
              // give slow bands fewer rows next time
              const speed = results.map((r, i) => (bands[i].y1 - bands[i].y0 + 1) / (r!.ms + 0.5));
              const total = speed.reduce((a, b) => a + b, 0);
              shares.set(count, share.map((s, i) => s * 0.7 + (speed[i] / total) * 0.3));
              jobs.delete(resolve);
              resolve({
                ms: Math.max(...results.map(r => r!.ms)),
                put: g => results.forEach((r, i) => {
                  const rows = bands[i].y1 - bands[i].y0;
                  if (rows > 0) g.putImageData(new ImageData(new Uint8ClampedArray(r!.buffer), W, rows), 0, r!.y0);
                }),
              });
            },
          });
          const job: Job = { view, moving: packed, W, H, y0, y1, buffer: new ArrayBuffer(W * Math.max(0, y1 - y0) * 4) };
          worker.postMessage(job, [job.buffer]);
        });
      });
    },
  };
}
