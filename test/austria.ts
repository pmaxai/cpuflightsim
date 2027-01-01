import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project } from '../src/geo';
import { PLACES } from '../src/places';
import { unpackRoutes } from '../src/roads';
import { decodeBase, decodeTile, type RealWorld } from '../src/realworld';

const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(`data/austria/${name}`)));
export const base = decodeBase(read('base.bin'));
/** The whole map with all its detail. */
export const world = PLACES[0].create(base) as RealWorld;
export const tileFiles = readdirSync('data/austria').filter(f => /^-?\d+_-?\d+\.bin$/.test(f));
for (const f of tileFiles) world.tiles.set(f.slice(0, -4).replace('_', ','), decodeTile(read(f)));

for (const f of readdirSync('data/austria')) if (f.startsWith('f_')) for (const face of JSON.parse(new TextDecoder().decode(read(f)))) world.faces.push(face);
world.mapRoads = unpackRoutes(JSON.parse(new TextDecoder().decode(read('lines.bin'))));

export const at = project;
export const airport = (code: string) => world.airports.findIndex(a => a.code === code);
