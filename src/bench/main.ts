import type { View } from './raster';

declare const WORKER_SOURCE: string; // filled in by build.mjs

const canvas = document.getElementById('c') as HTMLCanvasElement;
const g = canvas.getContext('2d', { alpha: false })!;
const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
const cores = navigator.hardwareConcurrency || 4;
const threadChoices = [...new Set([1, 2, 4, 8, 12].filter(n => n <= Math.max(2, cores)))];
const distances = [4000, 9000];
const SECONDS = 5;

const runs = distances.flatMap(distance => threadChoices.map(threads => ({ distance, threads })));
const results: string[] = [];
let workers: Worker[] = [];

function viewAt(t: number, distance: number): View {
  return { x: 3000 + t * 60, y: 620 + Math.sin(t * 0.4) * 150, z: 2000 + t * 200, yaw: Math.sin(t * 0.3) * 0.7, pitch: -0.12, roll: Math.sin(t * 0.9) * 1.2, distance };
}

/** One frame: every worker draws its own horizontal band. */
function frame(view: View, W: number, H: number): Promise<number> {
  return new Promise(resolve => {
    let waiting = workers.length, triangles = 0;
    workers.forEach((worker, n) => {
      const y0 = Math.floor((H * n) / workers.length), y1 = Math.floor((H * (n + 1)) / workers.length);
      worker.onmessage = ({ data }) => {
        g.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), W, data.y1 - data.y0), 0, data.y0);
        triangles = Math.max(triangles, data.triangles);
        if (--waiting === 0) resolve(triangles);
      };
      const buffer = new ArrayBuffer(W * (y1 - y0) * 4);
      worker.postMessage({ view, W, H, y0, y1, buffer }, [buffer]);
    });
  });
}

const nextPaint = () => new Promise<number>(requestAnimationFrame);

async function main() {
  const W = Math.min(innerWidth, 1280), H = Math.round((W * innerHeight) / innerWidth);
  canvas.width = W;
  canvas.height = H;
  for (let r = 0; r < runs.length; r++) {
    const { threads, distance } = runs[r];
    workers.forEach(w => w.terminate());
    workers = Array.from({ length: threads }, () => new Worker(url));
    await frame(viewAt(0, distance), W, H); // builds the scene in each worker
    const times: number[] = [];
    const start = await nextPaint();
    let now = start, frames = 0;
    while (now - start < SECONDS * 1000) {
      const before = performance.now();
      await frame(viewAt((now - start) / 1000, distance), W, H);
      times.push(performance.now() - before);
      frames++;
      g.fillStyle = 'rgba(0,0,0,.65)';
      g.fillRect(0, 0, W, 30);
      g.fillStyle = '#fff';
      g.font = '16px monospace';
      g.fillText(`Test ${r + 1}/${runs.length}: ${threads} thread(s), view ${distance / 1000} km, ${times[times.length - 1].toFixed(1)} ms`, 12, 20);
      now = await nextPaint();
    }
    times.sort((a, b) => a - b);
    const at = (q: number) => times[Math.floor(q * (times.length - 1))].toFixed(1);
    results.push(`${String(distance / 1000).padStart(4)} km  ${String(threads).padStart(2)} threads  ${((frames * 1000) / (now - start)).toFixed(0).padStart(3)} FPS  ${at(0.5).padStart(6)} ms  (slowest 5%: ${at(0.95)} ms)`);
  }
  workers.forEach(w => w.terminate());
  const report = [`CPU renderer test  ${W}x${H}  ${cores} cores reported`, ...results].join('\n');
  const box = document.getElementById('report') as HTMLTextAreaElement;
  box.value = report;
  box.hidden = false;
}
main();
