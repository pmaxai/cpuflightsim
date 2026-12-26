import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

const bundle = async (entry, define = {}, format = 'iife') =>
  (await build({ entryPoints: [entry], bundle: true, minify: true, format, target: 'es2022', write: false, define })).outputFiles[0].text;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/data', { recursive: true });

// each place's data is a folder; a file's name changes with its content, so it can be cached for good
const files = {};
for (const id of readdirSync('data')) {
  mkdirSync(`dist/data/${id}`);
  files[id] = {};
  for (const f of readdirSync(`data/${id}`)) {
    const bytes = readFileSync(`data/${id}/${f}`), name = f.slice(0, -4);
    files[id][name] = `data/${id}/${name}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.bin`;
    writeFileSync(`dist/${files[id][name]}`, bytes);
  }
}

const worker = await bundle('src/worker.ts');
const main = await bundle('src/main.ts', { WORKER_SOURCE: JSON.stringify(worker), FILES: JSON.stringify(files) }, 'esm');
// let the loading message appear before the world is built
const html = readFileSync('src/index.html', 'utf8').replace('/*SCRIPT*/', () => `requestAnimationFrame(() => setTimeout(async () => {\n${main}}));\n`);
writeFileSync('dist/index.html', html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(1)} KiB, ${Object.entries(files).map(([id, f]) => `${id}: ${Object.keys(f).length} files`).join(', ')}`);
