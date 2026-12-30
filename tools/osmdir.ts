/* The folder of the branch "osm-regions": one folder per extract, or the files of one directly in it. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/** The named file of every region, unzipped. */
export function* parts(dir: string, name: string): Generator<Buffer> {
  const at = existsSync(`${dir}/${name}`) ? [dir] : readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => `${dir}/${d.name}`).sort();
  if (!at.length) throw new Error(`no ${name} under ${dir}`);
  for (const d of at) yield gunzipSync(readFileSync(`${d}/${name}`));
}
