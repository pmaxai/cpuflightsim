import { place } from './airports';
import type { State } from './flight';
import { CELL, type World } from './world';

const PIXELS = 512;
const AROUND = 30000; // metres shown by the corner map

/** A picture of a square of the world from above. */
function picture(world: World, cx: number, cz: number, width: number, pixels: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(pixels, pixels);
  for (let j = 0; j < pixels; j++)
    for (let i = 0; i < pixels; i++) {
      const x = cx + ((i + 0.5) / pixels - 0.5) * width, z = cz + (0.5 - (j + 0.5) / pixels) * width;
      const h = world.heightAt(x, z), cover = world.cover(x, z);
      const c = world.isWater(x, z) ? [52, 110, 168] : cover === 'house' ? [160, 145, 135] : h > world.peaks.snow ? [235, 238, 242] : h > world.peaks.rock ? [128, 116, 100]
        : cover === 'tree' ? [52, 96, 52] : [70 + h / 8, 122 + h / 20, 62];
      image.data.set([c[0], c[1], c[2], 255], (j * pixels + i) * 4);
    }
  g.putImageData(image, 0, 0);
  return { canvas, cx, cz, width };
}

export function createMap(world: World) {
  const { i0, j0, cols, rows } = world.terrain;
  const width = Math.max(cols, rows) * CELL, mx = (i0 + cols / 2) * CELL, mz = (j0 + rows / 2) * CELL;
  let whole: ReturnType<typeof picture> | undefined, local: ReturnType<typeof picture> | undefined, age = 0;

  /** size 1: corner map of the surroundings; size 2: the whole world. */
  return function drawMap(ctx: CanvasRenderingContext2D, W: number, H: number, s: State, destination: number, size: number): void {
    if (!size) return;
    const side = size === 1 ? Math.min(230, H * 0.4) : Math.min(W, H) - 140;
    const left = size === 1 ? W - side - 10 : (W - side) / 2, top = size === 1 ? 84 : 46;
    const range = size === 1 ? AROUND : width; // metres shown
    const cx = size === 1 ? s.x : mx, cz = size === 1 ? s.z : mz;
    // the corner map is redrawn after 2 km, and now and then as more detail arrives
    if (size === 1 && (!local || Math.hypot(s.x - local.cx, s.z - local.cz) > 2000 || ++age > 600)) {
      local = picture(world, s.x, s.z, AROUND + 6000, 180);
      age = 0;
    }
    const shown = size === 1 ? local! : (whole ??= picture(world, mx, mz, width, PIXELS));
    const k = side / range;
    const at = (x: number, z: number): [number, number] => [left + side / 2 + (x - cx) * k, top + side / 2 - (z - cz) * k];

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, side, side);
    ctx.clip();
    ctx.fillStyle = world.outside.kind ? '#555a52' : '#346ea8';
    ctx.fillRect(left, top, side, side);
    const [x0, y0] = at(shown.cx - shown.width / 2, shown.cz + shown.width / 2);
    ctx.drawImage(shown.canvas, x0, y0, shown.width * k, shown.width * k);

    const [px, py] = at(s.x, s.z);
    const goal = world.airports[destination];
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(...at(...place(goal, -12000, 0)));
    ctx.lineTo(...at(goal.x, goal.z));
    ctx.stroke();

    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    if (world.track) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      world.track.line.forEach(([x, z], n) => (n ? ctx.lineTo(...at(x, z)) : ctx.moveTo(...at(x, z))));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.font = '11px monospace';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#ffd';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    for (const p of world.places) {
      const [x, y] = at(p.x, p.z);
      ctx.strokeText(p.name, x, y);
      ctx.fillText(p.name, x, y);
    }
    ctx.font = 'bold 13px monospace';
    world.airports.forEach((a, n) => {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(...at(a.x, a.z));
      ctx.lineTo(...at(...place(a, a.length, 0)));
      ctx.stroke();
      const [ax, ay] = at(...place(a, a.length / 2, 0));
      ctx.fillStyle = n === destination ? '#ff4fd8' : '#fff';
      ctx.strokeText(a.code, ax, ay - 8);
      ctx.fillText(a.code, ax, ay - 8);
    });

    // the aircraft
    ctx.translate(px, py);
    ctx.rotate(s.yaw);
    ctx.fillStyle = '#ffe600';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, side, side);
    if (world.credit) { // the licence of the terrain data asks for it
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#000';
      ctx.fillText(world.credit, left + side - 4, top + side - 4);
    }
  };
}
