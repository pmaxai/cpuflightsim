import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const bundle = async (entry, define = {}) =>
  (await build({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2022', write: false, define })).outputFiles[0].text;

function page(template, js, name) {
  const html = readFileSync(template, 'utf8').replace('/*SCRIPT*/', () => js);
  writeFileSync(`dist/${name}`, html);
  console.log(`dist/${name} ${(html.length / 1024).toFixed(1)} KiB`);
}

mkdirSync('dist', { recursive: true });
const worker = await bundle('src/worker.ts');
const main = await bundle('src/main.ts', { WORKER_SOURCE: JSON.stringify(worker) });
// let the loading message appear before the world is built
page('src/index.html', `requestAnimationFrame(() => setTimeout(() => {\n${main}}));\n`, 'flight-sim.html');
