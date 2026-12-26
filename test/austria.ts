import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import austria from '../places/austria.json';
import { PLACES } from '../src/places';
import { decodeBase, decodeTile, type RealWorld } from '../src/realworld';

const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(`data/austria/${name}`)));
export const base = decodeBase(read('base.bin'));
/** The whole map with all its detail. */
export const world = PLACES[0].create(base) as RealWorld;
export const tileFiles = readdirSync('data/austria').filter(f => f !== 'base.bin');
for (const f of tileFiles) world.tiles.set(f.slice(0, -4).replace('_', ','), decodeTile(read(f)));

const [lat0, lon0] = austria.origin;
export const at = (lat: number, lon: number): [number, number] =>
  [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 111200];
export const airport = (code: string) => world.airports.findIndex(a => a.code === code);
