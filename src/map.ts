import { approachFrom } from './nav';
import { place } from './airports';
import { visited, visitedText } from './explore';
import { LABELS } from './labels';
import type { State } from './flight';
import { CELL, type World } from './world';

const PIXELS = 512;
const AROUND = 30000; // metres shown by the corner map
const PICTURE_AFTER = 2000; // metres flown before the corner map's ground is painted anew

/** A picture of a square of the world from above. */
function picture(world: World, cx: number, cz: number, width: number, pixels: number, tall = width) {
  const rows = Math.round((pixels * tall) / width);
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = rows;
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(pixels, rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < pixels; i++) {
      const x = cx + ((i + 0.5) / pixels - 0.5) * width, z = cz + (0.5 - (j + 0.5) / rows) * tall;
      const h = world.heightAt(x, z), cover = world.cover(x, z);
      const c = world.isWater(x, z) ? [52, 110, 168] : cover === 'house' ? [160, 145, 135] : h > world.peaks.snow ? [235, 238, 242] : h > world.peaks.rock ? [128, 116, 100]
        : cover === 'tree' ? [52, 96, 52] : [70 + h / 8, 122 + h / 20, 62];
      image.data.set([c[0], c[1], c[2], 255], (j * pixels + i) * 4);
    }
  g.putImageData(image, 0, 0);
  return { canvas, cx, cz, width, tall };
}

export function createMap(world: World) {
  const { i0, j0, cols, rows } = world.terrain;
  const width = cols * CELL, tall = rows * CELL, mx = (i0 + cols / 2) * CELL, mz = (j0 + rows / 2) * CELL;
  let whole: ReturnType<typeof picture> | undefined, local: ReturnType<typeof picture> | undefined, age = 0;
  let layers: { under: HTMLCanvasElement; over: HTMLCanvasElement; shown: object; key: string } | undefined;

  type At = (x: number, z: number) => [number, number];

  /** The ground, the motorways and railways and, on the whole map, the sights. */
  function drawUnder(ctx: CanvasRenderingContext2D, at: At, shown: ReturnType<typeof picture>, k: number, size: number) {
    ctx.fillStyle = world.outside.kind ? '#555a52' : '#346ea8';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const [x0, y0] = at(shown.cx - shown.width / 2, shown.cz + shown.tall / 2);
    ctx.drawImage(shown.canvas, x0, y0, shown.width * k, shown.tall * k);

    // motorways and railways, as landmarks to find the way by
    for (const r of world.mapRoads ?? world.roads ?? []) {
      if (r.kind === 2 || r.kind === 3) continue; // too small for the map
      ctx.strokeStyle = r.kind > 3 ? '#3f7fc4' : r.kind ? '#2a2a2a' : '#d9a441';
      ctx.lineWidth = r.kind === 1 ? 1 : 1.5;
      ctx.beginPath();
      for (let n = 0; n < r.p.length; n += 3) (n ? ctx.lineTo(...at(r.p[n], r.p[n + 2])) : ctx.moveTo(...at(r.p[n], r.p[n + 2])));
      ctx.stroke();
    }

    // on the whole map: what there is to visit, and what has been
    if (size === 2)
      for (const l of LABELS) {
        const [x, y] = at(l.x, l.z);
        ctx.fillStyle = visited.has(l.name) ? '#ffe600' : '#8fe3ff';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, visited.has(l.name) ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
  }

  /** The circuit, the names of places and the airports. */
  function drawOver(ctx: CanvasRenderingContext2D, at: At, destination: number) {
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
    // a name is left out where it would run into an airport's code or another name
    const taken = world.airports.map(a => at(...place(a, a.length / 2, 0))).map(([x, y]) => [x - 20, y - 20, x + 20, y - 4]);
    for (const p of world.places) {
      const [x, y] = at(p.x, p.z), half = ctx.measureText(p.name).width / 2, box = [x - half, y - 10, x + half, y + 2];
      if (taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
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
  }

  /** size 1: corner map of the surroundings; size 2: the whole world. */
  return function drawMap(ctx: CanvasRenderingContext2D, W: number, H: number, s: State, destination: number, size: number, others: { x: number; z: number }[] = []): void {
    if (!size) return;
    // the whole map has the shape of the land
    const side = size === 1 ? Math.min(230, H * 0.4) : Math.min(W - 20, ((H - 140) * width) / tall);
    const high = size === 1 ? side : (side * tall) / width;
    const left = size === 1 ? W - side - 10 : (W - side) / 2, top = size === 1 ? 84 : 46;
    const range = size === 1 ? AROUND : width; // metres shown
    const cx = size === 1 ? s.x : mx, cz = size === 1 ? s.z : mz;
    // the corner map is repainted after 2 km, and now and then as more detail arrives
    if (size === 1 && (!local || Math.hypot(s.x - local.cx, s.z - local.cz) > PICTURE_AFTER || ++age > 600)) {
      local = picture(world, s.x, s.z, AROUND + 6000, 180);
      age = 0;
    }
    const shown = size === 1 ? local! : (whole ??= picture(world, mx, mz, width, PIXELS * 1.5, tall));
    const k = side / range;
    const at = (x: number, z: number): [number, number] => [left + side / 2 + (x - cx) * k, top + high / 2 - (z - cz) * k];

    // What stands still is drawn onto two layers, one under and one over what moves, and only again
    // when it changes: going through every road for each picture costs more than all the rest.
    const lx = size === 1 ? shown.cx : mx, lz = size === 1 ? shown.cz : mz;
    const spare = size === 1 ? Math.ceil(PICTURE_AFTER * k) + 2 : 0; // the corner map slides until the next picture
    const wide = Math.ceil(side / 2 + spare) * 2, tallPx = Math.ceil(high / 2 + spare) * 2;
    const key = `${size} ${wide} ${tallPx} ${destination} ${visited.size} ${world.mapRoads?.length}`;
    if (!layers || layers.shown !== shown || layers.key !== key) {
      const under = layers?.under ?? document.createElement('canvas'), over = layers?.over ?? document.createElement('canvas');
      under.width = over.width = wide; // this also clears them
      under.height = over.height = tallPx;
      const there = (x: number, z: number): [number, number] => [wide / 2 + (x - lx) * k, tallPx / 2 - (z - lz) * k];
      drawUnder(under.getContext('2d')!, there, shown, k, size);
      drawOver(over.getContext('2d')!, there, destination);
      layers = { under, over, shown, key };
    }
    // moved by whole pixels, so that the names stay sharp
    const dx = Math.round(left + side / 2 + (lx - cx) * k - wide / 2), dy = Math.round(top + high / 2 - (lz - cz) * k - tallPx / 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, side, high);
    ctx.clip();
    ctx.drawImage(layers.under, dx, dy);

    const [px, py] = at(s.x, s.z);
    const goal = world.airports[destination];
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(...at(...place(approachFrom(goal), -12000, 0)));
    ctx.lineTo(...at(goal.x, goal.z));
    ctx.stroke();

    ctx.fillStyle = '#5ce1ff';
    for (const o of others) {
      const [ox, oz] = at(o.x, o.z);
      ctx.beginPath();
      ctx.arc(ox, oz, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    world.rings.forEach((r, n) => {
      if (s.passed[n]) return;
      ctx.fillStyle = n === s.passed.indexOf(false) || !world.ordered ? '#ff8c00' : '#c8b090';
      const [rx, ry] = at(r.x, r.z);
      ctx.fillRect(rx - 2, ry - 2, 5, 5);
    });
    ctx.drawImage(layers.over, dx, dy);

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
    if (size === 2) {
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(left, top + high - 20, side, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '12px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`dots: sights to fly to (yellow: done). ${visitedText()}`, left + 8, top + high - 6);
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, side, high);
  };
}
