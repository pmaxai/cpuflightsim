/*
 * Names in the view: the best known summits and sights, so that one can tell what one is
 * flying over. Only what is near enough, inside the picture and not behind a hill.
 */
import styria from '../places/styria.json';
import vienna from '../places/vienna.json';
import southtyrol from '../places/southtyrol.json';
import west from '../places/west.json';
import italy from '../places/italy.json';
import rome from '../places/rome.json';
import barcelona from '../places/barcelona.json';
import berlin from '../places/berlin.json';
import { project as projected } from './geo';
import type { World } from './world';

/** Name, latitude, longitude, height of the summit. */
const PEAKS: [string, number, number, number][] = [
  ['Brocken', 51.7992, 10.6156, 1141], ['Sněžka', 50.736, 15.7399, 1603], ['Großer Arber', 49.1125, 13.1358, 1456],
  ['Mont Blanc', 45.8326, 6.8652, 4806], ['Matterhorn', 45.9763, 7.6586, 4478], ['Jungfrau', 46.5368, 7.9626, 4158],
  ['Monte Viso', 44.6675, 7.0907, 3841], ['Mont Ventoux', 44.174, 5.2788, 1909], ['Canigó', 42.5189, 2.4566, 2784],
  ['Großglockner', 47.0745, 12.6941, 3798], ['Wildspitze', 46.8853, 10.8672, 3768], ['Großvenediger', 47.1092, 12.3464, 3657],
  ['Olperer', 47.0531, 11.6578, 3476], ['Piz Buin', 46.8442, 10.1189, 3312], ['Ankogel', 47.0517, 13.25, 3252],
  ['Dachstein', 47.4756, 13.6061, 2995], ['Zugspitze', 47.4211, 10.9853, 2962], ['Hochkönig', 47.4203, 13.0628, 2941],
  ['Großer Priel', 47.7172, 14.0631, 2515], ['Zirbitzkogel', 47.0633, 14.5675, 2396], ['Hochtor', 47.5617, 14.6328, 2369],
  ['Grimming', 47.5211, 14.0175, 2351], ['Hafelekar', 47.3128, 11.3844, 2334], ['Hochschwab', 47.6183, 15.1422, 2277],
  ['Patscherkofel', 47.2086, 11.4611, 2246], ['Dobratsch', 46.6033, 13.6706, 2166], ['Koralpe', 46.7878, 14.9717, 2140],
  ['Schneeberg', 47.7672, 15.8044, 2076], ['Rax', 47.705, 15.718, 2007], ['Kitzbüheler Horn', 47.4747, 12.4303, 1996],
  ['Untersberg', 47.7222, 13.0083, 1973], ['Gerlitzen', 46.6964, 13.9139, 1909], ['Ötscher', 47.8617, 15.2033, 1893],
  ['Schafberg', 47.7767, 13.4339, 1782], ['Traunstein', 47.8722, 13.8367, 1691], ['Schöckl', 47.1989, 15.4664, 1445],
  ['Gaisberg', 47.8036, 13.1117, 1287], ['Pfänder', 47.5081, 9.7797, 1064],
  ['Ortler', 46.509, 10.545, 3905], ['Drei Zinnen', 46.6187, 12.3022, 2999], ['Langkofel', 46.525, 11.7333, 3181],
  ['Schlern', 46.5061, 11.5697, 2563],
  ['Gran Sasso', 42.4692, 13.5656, 2912], ['Monte Vettore', 42.8236, 13.2756, 2476], ['Monte Cimone', 44.1937, 10.7009, 2165], ['Monte Amiata', 42.8881, 11.6236, 1738], ['Marmolada', 46.4347, 11.8517, 3343],
];

export interface Label { name: string; x: number; z: number; summit?: number; height?: number; range: number }
const at = (lat: number, lon: number) => {
  const [x, z] = projected(lat, lon);
  return { x, z };
};

export const LABELS: Label[] = [
  ...PEAKS.map(([name, lat, lon, summit]) => ({ name, ...at(lat, lon), summit, range: 45000 })),
  ...[vienna, styria, west, southtyrol, italy, rome, barcelona, berlin].flatMap(r => r.landmarks as (string | number)[][])
    .map(([name, lat, lon, , height]) => ({ name: String(name), ...at(+lat, +lon), height: +height, range: 8000 })),
];

export interface Eye { pos: [number, number, number]; yaw: number; pitch: number; roll: number }
export interface Placed { text: string; x: number; y: number }

/** Where a point lands on a W x H picture, or null if it is behind. */
export function project(eye: Eye, W: number, H: number, x: number, y: number, z: number): [number, number] | null {
  const dx = x - eye.pos[0], dy = y - eye.pos[1], dz = z - eye.pos[2];
  const cy = Math.cos(eye.yaw), sy = Math.sin(eye.yaw), cp = Math.cos(eye.pitch), sp = Math.sin(eye.pitch),
    cr = Math.cos(eye.roll), sr = Math.sin(eye.roll);
  const a = dx * cy - dz * sy, b = dx * sy + dz * cy, c = dy * cp - b * sp, d = dy * sp + b * cp;
  if (d < 1) return null;
  const F = W * 0.7; // as in the renderer
  return [W / 2 + (F * (a * cr - c * sr)) / d, H / 2 - (F * (a * sr + c * cr)) / d];
}

/** No hill between the eye and the point? The last stretch is left out: that is the hill it stands on. */
function inSight(world: World, eye: Eye, x: number, y: number, z: number, bend: number): boolean {
  const [px, py, pz] = eye.pos, far = Math.hypot(x - px, z - pz), steps = Math.min(90, Math.ceil(far / 300));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if ((1 - t) * far < 700) break;
    if (world.heightAt(px + (x - px) * t, pz + (z - pz) * t) - bend * (t * far) ** 2 > py + (y - py) * t) return false;
  }
  return true;
}

/** The labels to show: those closest to the middle of the view first, never one over another. */
export function labelsInView(world: World, eye: Eye, W: number, H: number, visibility: number, most = 5, bend = 0): Placed[] {
  const found: (Placed & { off: number })[] = [];
  for (const l of LABELS) {
    const far = Math.hypot(l.x - eye.pos[0], l.z - eye.pos[2]);
    if (far > Math.min(l.range, visibility) || far < 250) continue;
    // on the round earth the far point lies lower, as the renderer draws it
    const y = (l.summit ?? Math.max(0, world.heightAt(l.x, l.z)) + l.height!) - bend * far * far;
    const p = project(eye, W, H, l.x, y, l.z);
    // clear of the instruments at the top and bottom
    if (!p || p[0] < 40 || p[0] > W - 40 || p[1] < 130 || p[1] > H - 130 || !inSight(world, eye, l.x, y, l.z, bend)) continue;
    const text = `${l.name}${l.summit ? ` ${l.summit} m` : ''}  ${far < 9500 ? (far / 1000).toFixed(1) : Math.round(far / 1000)} km`;
    found.push({ text, x: p[0], y: p[1], off: Math.hypot(p[0] - W / 2, p[1] - H / 2) });
  }
  const placed: Placed[] = [];
  for (const f of found.sort((a, b) => a.off - b.off)) {
    if (placed.length >= most) break;
    if (placed.every(o => Math.abs(o.x - f.x) > 190 || Math.abs(o.y - f.y) > 34)) placed.push({ text: f.text, x: f.x, y: f.y });
  }
  return placed;
}

export function drawLabels(g: CanvasRenderingContext2D, labels: Placed[]): void {
  g.font = '13px monospace';
  g.textAlign = 'center';
  g.strokeStyle = 'rgba(255,255,255,.7)';
  g.lineWidth = 1;
  for (const l of labels) {
    g.beginPath();
    g.moveTo(l.x, l.y - 3);
    g.lineTo(l.x, l.y - 18);
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.fillText(l.text, l.x + 1, l.y - 21);
    g.fillStyle = '#fff';
    g.fillText(l.text, l.x, l.y - 22);
  }
  g.textAlign = 'left';
}
