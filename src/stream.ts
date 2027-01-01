import { decodeTile } from './realworld';
import { CELL, TILE, type Terrain, type Tile } from './world';

const SIDE = TILE * CELL;   // metres
const AT_ONCE = 4;          // downloads

export async function unzip(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return new Uint8Array(await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Fetches the terrain tiles around the places asked for and drops those left far behind. */
export function createStream(terrain: Terrain, tiles: Map<string, Tile>, files: Record<string, string>,
  changed: (ti: number, tj: number, tile: Tile | null, extra: Uint8Array | null, faces: Uint8Array | null) => void,
  extras: Record<string, string> = {}) { // files with lines and buildings, fetched with their tile
  const pending = new Map<string, Promise<void>>(), failed = new Map<string, number>();
  const distance = (ti: number, tj: number, x: number, z: number) =>
    Math.hypot(Math.max(0, ti * SIDE - x, x - (ti + 1) * SIDE), Math.max(0, tj * SIDE - z, z - (tj + 1) * SIDE));

  function fetchTile(ti: number, tj: number): Promise<void> {
    const id = `${ti},${tj}`;
    let job = pending.get(id);
    if (!job) {
      const more = extras[`${ti}_${tj}`], shapes = files[`f_${ti}_${tj}`];
      job = Promise.all([unzip(files[`${ti}_${tj}`]), more ? unzip(more) : null, shapes ? unzip(shapes) : null]).then(([bytes, extra, faces]) => {
        const tile = decodeTile(bytes);
        tiles.set(id, tile);
        changed(ti, tj, tile, extra, faces);
      }, () => { failed.set(id, Date.now() + 3000); }).finally(() => pending.delete(id));
      pending.set(id, job);
    }
    return job;
  }

  /** Tiles within `radius` of any of the points, the nearest to the first point first. */
  function wanted(points: [number, number][], radius: number): [number, number][] {
    const found = new Map<string, [number, number]>();
    for (const [x, z] of points)
      for (let tj = Math.floor((z - radius) / SIDE); tj <= Math.floor((z + radius) / SIDE); tj++)
        for (let ti = Math.floor((x - radius) / SIDE); ti <= Math.floor((x + radius) / SIDE); ti++)
          if (`${ti}_${tj}` in files && distance(ti, tj, x, z) <= radius) found.set(`${ti},${tj}`, [ti, tj]);
    const [x, z] = points[0];
    return [...found.values()].sort((a, b) => distance(...a, x, z) - distance(...b, x, z));
  }

  return {
    /** Call often: starts what is missing, forgets what is far from every point. */
    update(points: [number, number][], radius: number) {
      for (const [ti, tj] of wanted(points, radius)) {
        const id = `${ti},${tj}`;
        if (pending.size >= AT_ONCE) break;
        if (!tiles.has(id) && !((failed.get(id) ?? 0) > Date.now())) void fetchTile(ti, tj);
      }
      for (const id of tiles.keys()) {
        const [ti, tj] = id.split(',').map(Number);
        if (points.every(([x, z]) => distance(ti, tj, x, z) > radius * 2)) {
          tiles.delete(id);
          changed(ti, tj, null, null, null);
        }
      }
    },
    /** Is the detail for this spot here (or is there none to be had)? */
    ready(x: number, z: number) {
      const ti = Math.floor(x / SIDE), tj = Math.floor(z / SIDE);
      return !(`${ti}_${tj}` in files) || tiles.has(`${ti},${tj}`);
    },
    /** Waits for everything within `radius` of a point; throws if something cannot be had. */
    async ensure(x: number, z: number, radius: number, progress?: (done: number, of: number) => void) {
      const list = wanted([[x, z]], radius);
      let done = 0;
      await Promise.all(list.map(async ([ti, tj]) => {
        if (!tiles.has(`${ti},${tj}`)) await fetchTile(ti, tj);
        progress?.(++done, list.length);
      }));
      if (list.some(([ti, tj]) => !tiles.has(`${ti},${tj}`))) throw new Error('terrain missing');
    },
  };
}
